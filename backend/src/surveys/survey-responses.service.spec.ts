import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { asPrisma, createPrismaMock, oid, PrismaMock } from "../../test/helpers/prisma-mock";
import { maxPairs, pickRandomPairs, SurveyResponseService } from "./survey-responses.service";

describe("maxPairs", () => {
  it.each([
    [0, 0],
    [1, 0],
    [2, 1],
    [5, 10],
    [44, 946],
  ])("%i tasks form %i pairs", (n, expected) => {
    expect(maxPairs(n)).toBe(expected);
  });
});

describe("pickRandomPairs", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `t${String(i).padStart(4, "0")}`);
  const check = (pairs: [string, string][]) => {
    const keys = pairs.map(([a, b]) => `${a}|${b}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const [a, b] of pairs) expect(a < b).toBe(true);
  };

  it("returns distinct ordered pairs when sampling a few from many (sparse path)", () => {
    const pairs = pickRandomPairs(ids(1000), 20);
    expect(pairs).toHaveLength(20);
    check(pairs);
  });

  it("returns distinct ordered pairs when asking for most of them (full path)", () => {
    const pairs = pickRandomPairs(ids(6), 12);
    expect(pairs).toHaveLength(12);
    check(pairs);
  });

  it("caps the count at all possible pairs", () => {
    const pairs = pickRandomPairs(ids(4), 100);
    expect(pairs).toHaveLength(6);
    check(pairs);
  });

  it("returns nothing for fewer than two ids", () => {
    expect(pickRandomPairs(ids(1), 5)).toEqual([]);
    expect(pickRandomPairs([], 5)).toEqual([]);
  });
});

describe("SurveyResponseService", () => {
  let prisma: PrismaMock;
  let service: SurveyResponseService;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new SurveyResponseService(asPrisma(prisma));
  });

  describe("ensurePairs", () => {
    const taskIds = [oid(3), oid(1), oid(2), oid(1)];

    it("creates the pairs once, smaller id first", async () => {
      prisma.surveyResponses.count.mockResolvedValue(0);
      await service.ensurePairs(oid(9), taskIds, 3);
      const data = prisma.surveyResponses.createMany.mock.calls[0][0].data;
      expect(data).toHaveLength(3);
      for (const row of data) {
        expect(row.surveyParticipation_id).toBe(oid(9));
        expect(row.task_1_id < row.task_2_id).toBe(true);
      }
    });

    it("does nothing when pairs already exist", async () => {
      prisma.surveyResponses.count.mockResolvedValue(3);
      await service.ensurePairs(oid(9), taskIds, 3);
      expect(prisma.surveyResponses.createMany).not.toHaveBeenCalled();
    });

    it("needs at least two different tasks", async () => {
      prisma.surveyResponses.count.mockResolvedValue(0);
      await expect(service.ensurePairs(oid(9), [oid(1), oid(1)], 3)).rejects.toThrow(ConflictException);
    });

    it("runs only once for simultaneous calls of the same participant", async () => {
      let release: () => void;
      prisma.surveyResponses.count.mockReturnValue(new Promise((r) => (release = () => r(0))));
      const first = service.ensurePairs(oid(9), taskIds, 2);
      const second = service.ensurePairs(oid(9), taskIds, 2);
      release();
      await Promise.all([first, second]);
      expect(prisma.surveyResponses.count).toHaveBeenCalledTimes(1);
      expect(prisma.surveyResponses.createMany).toHaveBeenCalledTimes(1);
    });

    it("can run again after a failure", async () => {
      prisma.surveyResponses.count.mockRejectedValueOnce(new Error("db down")).mockResolvedValue(0);
      await expect(service.ensurePairs(oid(9), taskIds, 2)).rejects.toThrow("db down");
      await service.ensurePairs(oid(9), taskIds, 2);
      expect(prisma.surveyResponses.createMany).toHaveBeenCalledTimes(1);
    });
  });

  describe("updateDifficulty", () => {
    const pair = { id: oid(50), surveyParticipation_id: oid(9), task_1_id: oid(1), task_2_id: oid(2) };
    const dto = { accessCode: "code-1", pairId: oid(50), difficultTaskId: oid(2) };

    beforeEach(() => {
      prisma.surveyResponses.findUnique.mockResolvedValue(pair);
      prisma.surveyParticipations.findUnique.mockResolvedValue({ id: oid(9), survey_access_code: "code-1" });
      prisma.surveyResponses.update.mockResolvedValue({ id: oid(50), difficult_task_id: oid(2) });
      prisma.surveyResponses.count.mockResolvedValue(4);
    });

    it("stores the answer and raises the progress count only upwards", async () => {
      expect(await service.updateDifficulty(dto)).toEqual({ id: oid(50), difficult_task_id: oid(2), answered: 4 });
      expect(prisma.surveyResponses.update).toHaveBeenCalledWith({
        where: { id: oid(50) },
        data: { difficult_task_id: oid(2) },
      });
      expect(prisma.surveyResponses.count).toHaveBeenCalledWith({
        where: { surveyParticipation_id: oid(9), difficult_task_id: { not: null } },
      });
      expect(prisma.surveyParticipations.updateMany).toHaveBeenCalledWith({
        where: { id: oid(9), status: { lt: 4 } },
        data: { status: 4 },
      });
    });

    it("returns 404 for an unknown pair", async () => {
      prisma.surveyResponses.findUnique.mockResolvedValue(null);
      await expect(service.updateDifficulty(dto)).rejects.toThrow(NotFoundException);
    });

    it("refuses a pair from another participant's survey", async () => {
      await expect(service.updateDifficulty({ ...dto, accessCode: "someone-else" })).rejects.toThrow(
        ForbiddenException,
      );
      prisma.surveyParticipations.findUnique.mockResolvedValue(null);
      await expect(service.updateDifficulty(dto)).rejects.toThrow(ForbiddenException);
      expect(prisma.surveyResponses.update).not.toHaveBeenCalled();
    });

    it("refuses a task that is not in the pair", async () => {
      await expect(service.updateDifficulty({ ...dto, difficultTaskId: oid(3) })).rejects.toThrow(ConflictException);
      expect(prisma.surveyResponses.update).not.toHaveBeenCalled();
    });
  });
});
