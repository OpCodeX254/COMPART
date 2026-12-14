import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { asPrisma, createPrismaMock, oid, PrismaMock } from "../../test/helpers/prisma-mock";
import { ParticipantsService } from "./participants.service";

describe("ParticipantsService", () => {
  let prisma: PrismaMock;
  let service: ParticipantsService;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new ParticipantsService(asPrisma(prisma));
  });

  it("findByEmail lower-cases the email", async () => {
    await service.findByEmail("Ann@Example.COM");
    expect(prisma.participants.findUnique).toHaveBeenCalledWith({ where: { email: "ann@example.com" } });
  });

  describe("create", () => {
    it("stores a cleaned participant", async () => {
      prisma.participants.findUnique.mockResolvedValue(null);
      await service.create({ email: "Ann@Example.com", name: " Ann ", designation: " Student ", location: undefined });
      expect(prisma.participants.create).toHaveBeenCalledWith({
        data: { email: "ann@example.com", name: "Ann", designation: "Student", location: "", institution: "" },
      });
    });

    it("refuses a duplicate email", async () => {
      prisma.participants.findUnique.mockResolvedValue({ id: oid(1) });
      await expect(service.create({ email: "ann@example.com", name: "Ann" })).rejects.toThrow(ConflictException);
      expect(prisma.participants.create).not.toHaveBeenCalled();
    });
  });

  describe("bulkCreate", () => {
    beforeEach(() => {
      prisma.participants.findMany.mockResolvedValue([]);
      prisma.participants.createMany.mockImplementation(async ({ data }) => ({ count: data.length }));
    });

    it("imports valid rows with cleaned fields", async () => {
      const result = await service.bulkCreate([
        { email: " Ann@Example.com ", name: " Ann ", designation: "Student", location: " Dhaka ", institution: "U" },
      ]);
      expect(result).toEqual({ created: 1, skipped: [] });
      expect(prisma.participants.createMany.mock.calls[0][0].data).toEqual([
        { email: "ann@example.com", name: "Ann", designation: "Student", location: "Dhaka", institution: "U" },
      ]);
    });

    it("skips bad, duplicate and existing rows and reports them in order", async () => {
      prisma.participants.findMany.mockResolvedValue([{ email: "old@example.com" }]);
      const result = await service.bulkCreate([
        { email: "old@example.com", name: "Old" },
        { email: "not-an-email", name: "X" },
        { email: "new@example.com", name: "" },
        { email: "new@example.com", name: "New" },
        { email: "NEW@example.com", name: "New again" },
      ]);
      expect(result.created).toBe(1);
      expect(result.skipped).toEqual([
        { row: 2, reason: "participant already exists" },
        { row: 3, reason: "invalid email" },
        { row: 4, reason: "name is required" },
        { row: 6, reason: "duplicate email in file" },
      ]);
    });

    it("looks up existing emails in chunks of 5000 and inserts in batches of 1000", async () => {
      const rows = Array.from({ length: 12000 }, (_, i) => ({ email: `p${i}@example.com`, name: `P${i}` }));
      const result = await service.bulkCreate(rows);
      expect(result.created).toBe(12000);
      expect(prisma.participants.findMany.mock.calls.map((c) => c[0].where.email.in.length)).toEqual([
        5000, 5000, 2000,
      ]);
      expect(prisma.participants.createMany).toHaveBeenCalledTimes(12);
    });

    it("creates nothing for an empty file", async () => {
      expect(await service.bulkCreate([])).toEqual({ created: 0, skipped: [] });
      expect(prisma.participants.createMany).not.toHaveBeenCalled();
    });
  });

  it("findAll lists participants oldest first", async () => {
    await service.findAll();
    expect(prisma.participants.findMany).toHaveBeenCalledWith({ orderBy: { createdAt: "asc" } });
  });

  describe("findOneById", () => {
    it("returns the participant", async () => {
      prisma.participants.findUnique.mockResolvedValue({ id: oid(1) });
      expect(await service.findOneById(oid(1))).toEqual({ id: oid(1) });
    });

    it("returns 404 or 400", async () => {
      prisma.participants.findUnique.mockResolvedValue(null);
      await expect(service.findOneById(oid(1))).rejects.toThrow(NotFoundException);
      await expect(service.findOneById("x")).rejects.toThrow(BadRequestException);
    });
  });

  describe("remove", () => {
    beforeEach(() => prisma.participants.findUnique.mockResolvedValue({ id: oid(1) }));

    it("deletes a participant who is in no survey", async () => {
      prisma.surveyParticipations.findMany.mockResolvedValue([]);
      prisma.surveys.count.mockResolvedValue(0);
      await service.remove(oid(1));
      expect(prisma.surveyResponses.deleteMany).not.toHaveBeenCalled();
      expect(prisma.participants.delete).toHaveBeenCalledWith({ where: { id: oid(1) } });
    });

    it("refuses while a survey still includes the participant", async () => {
      prisma.surveyParticipations.findMany.mockResolvedValue([{ id: oid(20), survey_id: oid(30) }]);
      prisma.surveys.count.mockResolvedValue(1);
      await expect(service.remove(oid(1))).rejects.toThrow(ConflictException);
      expect(prisma.surveys.count).toHaveBeenCalledWith({ where: { id: { in: [oid(30)] } } });
      expect(prisma.participants.delete).not.toHaveBeenCalled();
    });

    it("clears records left by a deleted survey, then deletes", async () => {
      prisma.surveyParticipations.findMany.mockResolvedValue([
        { id: oid(20), survey_id: oid(30) },
        { id: oid(21), survey_id: oid(30) },
      ]);
      prisma.surveys.count.mockResolvedValue(0);
      await service.remove(oid(1));
      expect(prisma.surveyResponses.deleteMany).toHaveBeenCalledWith({
        where: { surveyParticipation_id: { in: [oid(20), oid(21)] } },
      });
      expect(prisma.surveyParticipations.deleteMany).toHaveBeenCalledWith({ where: { id: { in: [oid(20), oid(21)] } } });
      expect(prisma.participants.delete).toHaveBeenCalled();
    });

    it("returns 404 for an unknown participant", async () => {
      prisma.participants.findUnique.mockResolvedValue(null);
      await expect(service.remove(oid(1))).rejects.toThrow(NotFoundException);
    });
  });
});
