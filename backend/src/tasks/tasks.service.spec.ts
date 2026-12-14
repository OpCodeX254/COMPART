import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";
import { asPrisma, createPrismaMock, oid, PrismaMock } from "../../test/helpers/prisma-mock";
import { TaskRankerService } from "./tasks-ranker.service";
import { TasksService } from "./tasks.service";

describe("TasksService", () => {
  let prisma: PrismaMock;
  let ranker: { rankTasks: jest.Mock; getAvailableAlgorithms: jest.Mock };
  let service: TasksService;
  const setId = oid(100);
  const userId = oid(1);

  beforeEach(() => {
    delete process.env.DEFAULT_CLASSES;
    delete process.env.DEFAULT_RANKING_ALGORITHM;
    prisma = createPrismaMock();
    ranker = { rankTasks: jest.fn(), getAvailableAlgorithms: jest.fn(() => ["a.py"]) };
    service = new TasksService(asPrisma(prisma), ranker as unknown as TaskRankerService);
  });

  describe("create", () => {
    const dto = { description: "  Add numbers ", solution: "  print(1)\n", initial_score: 1 };

    it("creates a task without a set, trimming only the description", async () => {
      await service.create(dto, userId);
      expect(prisma.tasks.create).toHaveBeenCalledWith({
        data: {
          taskSet_id: null,
          description: "Add numbers",
          solution: "  print(1)\n",
          initial_score: 1,
          ranked_score: null,
          uploader_user_id: userId,
        },
      });
    });

    it("checks that the task set exists", async () => {
      prisma.taskSets.findUnique.mockResolvedValue(null);
      await expect(service.create({ ...dto, taskSet_id: setId }, userId)).rejects.toThrow(NotFoundException);
      expect(prisma.tasks.create).not.toHaveBeenCalled();
    });

    it("rejects an invalid task set id", async () => {
      await expect(service.create({ ...dto, taskSet_id: "bad" }, userId)).rejects.toThrow(BadRequestException);
    });

    it("adds the task to an existing set", async () => {
      prisma.taskSets.findUnique.mockResolvedValue({ id: setId });
      await service.create({ ...dto, taskSet_id: setId }, userId);
      expect(prisma.tasks.create.mock.calls[0][0].data.taskSet_id).toBe(setId);
    });
  });

  it("createTasksSet trims the name and records the uploader", async () => {
    await service.createTasksSet({ name: "  Set A " }, userId);
    expect(prisma.taskSets.create).toHaveBeenCalledWith({ data: { name: "Set A", uploader_user_id: userId } });
  });

  describe("bulkUploadToTaskSet", () => {
    beforeEach(() => {
      prisma.taskSets.findUnique.mockResolvedValue({ id: setId });
      prisma.tasks.createMany.mockImplementation(async ({ data }) => ({ count: data.length }));
    });

    it("imports valid rows, accepting numbers and words as scores", async () => {
      const rows = [
        { description: "d0", solution: "s0", initial_score: "0" },
        { description: "d1", solution: "s1", initial_score: " Medium " },
        { description: "d2", solution: "s2", initial_score: "HARD" },
        { description: "d3", solution: "s3", initial_score: "easy" },
      ];
      const result = await service.bulkUploadToTaskSet(rows, setId, userId);
      expect(result).toEqual({ created: 4, skipped: [] });
      const data = prisma.tasks.createMany.mock.calls[0][0].data;
      expect(data.map((t) => t.initial_score)).toEqual([0, 1, 2, 0]);
      expect(data[0]).toEqual({
        description: "d0",
        solution: "s0",
        initial_score: 0,
        ranked_score: null,
        taskSet_id: setId,
        uploader_user_id: userId,
      });
    });

    it("keeps the solution exactly as written (indentation and backslashes)", async () => {
      const solution = "def f():\n    return '\\n'\n";
      await service.bulkUploadToTaskSet([{ description: "d", solution, initial_score: "1" }], setId, userId);
      expect(prisma.tasks.createMany.mock.calls[0][0].data[0].solution).toBe(solution);
    });

    it("skips invalid rows and reports them with CSV line numbers", async () => {
      const rows = [
        { description: "ok", solution: "s", initial_score: "1" },
        { description: " ", solution: "s", initial_score: "1" },
        { description: "d", solution: "   ", initial_score: "1" },
        { description: "d", solution: "s", initial_score: "3" },
        { description: "d", solution: "s", initial_score: "" },
      ];
      const result = await service.bulkUploadToTaskSet(rows, setId, userId);
      expect(result.created).toBe(1);
      expect(result.skipped).toEqual([
        { row: 3, reason: "description and solution are required" },
        { row: 4, reason: "description and solution are required" },
        { row: 5, reason: expect.stringContaining("initial_score") },
        { row: 6, reason: expect.stringContaining("initial_score") },
      ]);
    });

    it("fails with 400 when no row is valid", async () => {
      await expect(
        service.bulkUploadToTaskSet([{ description: "", solution: "", initial_score: "x" }], setId, userId),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.tasks.createMany).not.toHaveBeenCalled();
    });

    it("inserts in batches of 1000", async () => {
      const rows = Array.from({ length: 2500 }, (_, i) => ({ description: `d${i}`, solution: "s", initial_score: "1" }));
      const result = await service.bulkUploadToTaskSet(rows, setId, userId);
      expect(result.created).toBe(2500);
      expect(prisma.tasks.createMany.mock.calls.map((c) => c[0].data.length)).toEqual([1000, 1000, 500]);
    });

    it("returns 404 for an unknown task set", async () => {
      prisma.taskSets.findUnique.mockResolvedValue(null);
      await expect(service.bulkUploadToTaskSet([], setId, userId)).rejects.toThrow(NotFoundException);
    });
  });

  describe("findAll", () => {
    it("lists all tasks oldest first", async () => {
      await service.findAll();
      expect(prisma.tasks.findMany).toHaveBeenCalledWith({ where: undefined, orderBy: { createdAt: "asc" } });
    });

    it("filters by task set", async () => {
      await service.findAll(setId);
      expect(prisma.tasks.findMany).toHaveBeenCalledWith({ where: { taskSet_id: setId }, orderBy: { createdAt: "asc" } });
    });

    it("rejects an invalid task set id", () => {
      expect(() => service.findAll("bad")).toThrow(BadRequestException);
    });
  });

  it("findAllTaskSets lists sets oldest first", async () => {
    await service.findAllTaskSets();
    expect(prisma.taskSets.findMany).toHaveBeenCalledWith({ orderBy: { createdAt: "asc" } });
  });

  describe("findOne", () => {
    it("returns the task", async () => {
      prisma.tasks.findUnique.mockResolvedValue({ id: oid(5) });
      expect(await service.findOne(oid(5))).toEqual({ id: oid(5) });
    });

    it("returns 404 or 400", async () => {
      prisma.tasks.findUnique.mockResolvedValue(null);
      await expect(service.findOne(oid(5))).rejects.toThrow(NotFoundException);
      await expect(service.findOne("bad")).rejects.toThrow(BadRequestException);
    });
  });

  it("findOneTaskSet adds the task count", async () => {
    prisma.taskSets.findUnique.mockResolvedValue({ id: setId, name: "A" });
    prisma.tasks.count.mockResolvedValue(7);
    expect(await service.findOneTaskSet(setId)).toEqual({ id: setId, name: "A", taskCount: 7 });
  });

  it("findTaskSetNames looks up names in batches", async () => {
    prisma.taskSets.findMany.mockResolvedValue([{ id: setId, name: "A" }]);
    expect(await service.findTaskSetNames([setId, setId])).toEqual([{ id: setId, name: "A" }]);
    expect(prisma.taskSets.findMany).toHaveBeenCalledWith({
      where: { id: { in: [setId] } },
      select: { id: true, name: true },
    });
  });

  describe("updateTaskRank", () => {
    const comparisons = [
      { task_1_id: oid(1), task_2_id: oid(2), difficult_task_id: oid(2) },
      { task_1_id: oid(2), task_2_id: oid(3), difficult_task_id: oid(3) },
    ];

    it("ranks all answered pairs with the defaults", async () => {
      prisma.surveyResponses.findMany.mockResolvedValue(comparisons);
      ranker.rankTasks.mockResolvedValue([
        { id: oid(1), score: 0.1, difficulty: 0 },
        { id: oid(2), score: 0.5, difficulty: 1 },
        { id: oid(3), score: 0.9, difficulty: 2 },
      ]);
      prisma.tasks.updateMany.mockImplementation(async ({ where }) => ({ count: where.id.in.length }));

      const result = await service.updateTaskRank({});
      expect(ranker.rankTasks).toHaveBeenCalledWith(comparisons, "bradley_terry_ranking.py", 3);
      expect(prisma.surveyResponses.findMany).toHaveBeenCalledWith({
        where: { difficult_task_id: { not: null } },
        select: { task_1_id: true, task_2_id: true, difficult_task_id: true },
      });
      expect(result).toEqual({
        success: true,
        message: "Task ranking completed successfully",
        algorithm: "bradley_terry_ranking.py",
        classes: 3,
        comparisons: 2,
        rankedTasks: 3,
      });
    });

    it("writes one update per difficulty class", async () => {
      prisma.surveyResponses.findMany.mockResolvedValue(comparisons);
      ranker.rankTasks.mockResolvedValue([
        { id: oid(1), score: 0, difficulty: 0 },
        { id: oid(2), score: 0, difficulty: 0 },
        { id: oid(3), score: 1, difficulty: 1 },
      ]);
      prisma.tasks.updateMany.mockResolvedValue({ count: 0 });
      await service.updateTaskRank({ algorithm: "elo_ratings.py" });
      expect(prisma.tasks.updateMany.mock.calls.map((c) => c[0])).toEqual([
        { where: { id: { in: [oid(1), oid(2)] } }, data: { ranked_score: 0 } },
        { where: { id: { in: [oid(3)] } }, data: { ranked_score: 1 } },
      ]);
      expect(ranker.rankTasks.mock.calls[0][1]).toBe("elo_ratings.py");
    });

    it("uses only one survey's answers and its class count", async () => {
      const surveyId = oid(50);
      prisma.surveys.findUnique.mockResolvedValue({ id: surveyId, classes: 5 });
      prisma.surveyParticipations.findMany.mockResolvedValue([{ id: oid(60) }, { id: oid(61) }]);
      prisma.surveyResponses.findMany.mockResolvedValue(comparisons);
      ranker.rankTasks.mockResolvedValue([]);
      const result = await service.updateTaskRank({ surveyId: surveyId.toUpperCase() });
      expect(prisma.surveys.findUnique).toHaveBeenCalledWith({ where: { id: surveyId } });
      expect(prisma.surveyResponses.findMany.mock.calls[0][0].where).toEqual({
        difficult_task_id: { not: null },
        surveyParticipation_id: { in: [oid(60), oid(61)] },
      });
      expect(ranker.rankTasks.mock.calls[0][2]).toBe(5);
      expect(result.classes).toBe(5);
    });

    it("returns 404 for an unknown survey", async () => {
      prisma.surveys.findUnique.mockResolvedValue(null);
      await expect(service.updateTaskRank({ surveyId: oid(50) })).rejects.toThrow(NotFoundException);
    });

    it("returns 400 when nothing has been answered", async () => {
      prisma.surveyResponses.findMany.mockResolvedValue([]);
      await expect(service.updateTaskRank({})).rejects.toThrow(BadRequestException);
      expect(ranker.rankTasks).not.toHaveBeenCalled();
    });

    it("returns 500 when the ranking script fails", async () => {
      prisma.surveyResponses.findMany.mockResolvedValue(comparisons);
      ranker.rankTasks.mockResolvedValue(null);
      await expect(service.updateTaskRank({})).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe("remove", () => {
    const task = { id: oid(7), taskSet_id: setId };

    it("deletes a task that no survey uses", async () => {
      prisma.tasks.findUnique.mockResolvedValue(task);
      prisma.surveys.count.mockResolvedValue(0);
      prisma.surveyResponses.count.mockResolvedValue(0);
      prisma.tasks.delete.mockResolvedValue(task);
      expect(await service.remove(oid(7))).toBe(task);
      expect(prisma.surveys.count).toHaveBeenCalledWith({ where: { taskSet_ids: { has: setId } } });
    });

    it("refuses when a survey uses the task's set", async () => {
      prisma.tasks.findUnique.mockResolvedValue(task);
      prisma.surveys.count.mockResolvedValue(1);
      await expect(service.remove(oid(7))).rejects.toThrow(ConflictException);
      expect(prisma.tasks.delete).not.toHaveBeenCalled();
    });

    it("refuses when the task appears in an answer", async () => {
      prisma.tasks.findUnique.mockResolvedValue({ id: oid(7), taskSet_id: null });
      prisma.surveyResponses.count.mockResolvedValue(2);
      await expect(service.remove(oid(7))).rejects.toThrow(ConflictException);
      expect(prisma.surveys.count).not.toHaveBeenCalled();
      expect(prisma.surveyResponses.count).toHaveBeenCalledWith({
        where: { OR: [{ task_1_id: oid(7) }, { task_2_id: oid(7) }] },
      });
    });
  });

  it("getRankingAlgorithms lists the available scripts", () => {
    expect(service.getRankingAlgorithms()).toEqual(["a.py"]);
  });
});
