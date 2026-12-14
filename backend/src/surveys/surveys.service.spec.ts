import { BadRequestException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { asPrisma, createPrismaMock, oid, PrismaMock } from "../../test/helpers/prisma-mock";
import { TasksService } from "src/tasks/tasks.service";
import { MailService } from "./mail.service";
import { SurveyResponseService } from "./survey-responses.service";
import { SurveysService } from "./surveys.service";

const flush = () => new Promise((r) => setImmediate(r));

describe("SurveysService", () => {
  let prisma: PrismaMock;
  let mail: { isConfigured: boolean; canConnect: jest.Mock; sendInvitation: jest.Mock };
  let responses: { ensurePairs: jest.Mock };
  let tasks: { findTaskSetNames: jest.Mock };
  let service: SurveysService;

  const setA = oid(100);
  const setB = oid(101);
  const surveyId = oid(500);
  const survey = { id: surveyId, name: "Spring", taskSet_ids: [setA], classes: 3, pairsPerSurvey: 4 };

  beforeEach(() => {
    delete process.env.NUMBER_OF_PAIRS;
    delete process.env.DEFAULT_CLASSES;
    prisma = createPrismaMock();
    mail = { isConfigured: false, canConnect: jest.fn(), sendInvitation: jest.fn() };
    responses = { ensurePairs: jest.fn() };
    tasks = { findTaskSetNames: jest.fn() };
    service = new SurveysService(
      asPrisma(prisma),
      mail as unknown as MailService,
      responses as unknown as SurveyResponseService,
      tasks as unknown as TasksService,
    );
  });

  describe("create", () => {
    const dto = { name: "  Spring ", taskSet_ids: [setA, setA.toUpperCase(), setB] };

    beforeEach(() => {
      prisma.taskSets.count.mockResolvedValue(2);
      prisma.tasks.count.mockResolvedValue(10);
      prisma.participants.findMany.mockResolvedValue([
        { id: oid(1), email: "a@example.com" },
        { id: oid(2), email: "b@example.com" },
      ]);
      prisma.surveys.create.mockImplementation(async ({ data }) => ({ id: surveyId, ...data }));
    });

    it("creates the survey with defaults and gives every participant a code", async () => {
      const result = await service.create(dto, oid(9));
      expect(prisma.taskSets.count).toHaveBeenCalledWith({ where: { id: { in: [setA, setB] } } });
      expect(prisma.surveys.create).toHaveBeenCalledWith({
        data: { name: "Spring", taskSet_ids: [setA, setB], classes: 3, pairsPerSurvey: 20, created_by: oid(9) },
      });
      const rows = prisma.surveyParticipations.createMany.mock.calls[0][0].data;
      expect(rows).toHaveLength(2);
      expect(rows[0]).toEqual({ survey_id: surveyId, participant_id: oid(1), survey_access_code: expect.any(String) });
      expect(rows[0]).not.toHaveProperty("email");
      expect(new Set(rows.map((r) => r.survey_access_code)).size).toBe(2);
      expect(result).toMatchObject({ id: surveyId, invitedParticipants: 2, emailsSent: false });
      expect(mail.sendInvitation).not.toHaveBeenCalled();
    });

    it("uses the given classes and pairs", async () => {
      await service.create({ ...dto, classes: 5, pairPerSurvey: 7 }, oid(9));
      expect(prisma.surveys.create.mock.calls[0][0].data).toMatchObject({ classes: 5, pairsPerSurvey: 7 });
    });

    it("emails invitations in the background when email is configured", async () => {
      mail.isConfigured = true;
      mail.sendInvitation.mockResolvedValue(true);
      const result = await service.create(dto, oid(9));
      await flush();
      expect(result.emailsSent).toBe(true);
      expect(mail.sendInvitation).toHaveBeenCalledTimes(2);
      expect(mail.sendInvitation.mock.calls[0][0]).toEqual({
        to: "a@example.com",
        surveyName: "Spring",
        surveyAccessCode: expect.any(String),
      });
    });

    it("does not fail the request when sending throws", async () => {
      mail.isConfigured = true;
      mail.sendInvitation.mockRejectedValue(new Error("smtp down"));
      await expect(service.create(dto, oid(9))).resolves.toMatchObject({ invitedParticipants: 2 });
      await flush();
    });

    it("works with no participants yet", async () => {
      prisma.participants.findMany.mockResolvedValue([]);
      const result = await service.create(dto, oid(9));
      expect(prisma.surveyParticipations.createMany).not.toHaveBeenCalled();
      expect(result.invitedParticipants).toBe(0);
    });

    it("returns 404 when a task set does not exist", async () => {
      prisma.taskSets.count.mockResolvedValue(1);
      await expect(service.create(dto, oid(9))).rejects.toThrow(NotFoundException);
      expect(prisma.surveys.create).not.toHaveBeenCalled();
    });

    it("needs at least two tasks", async () => {
      prisma.tasks.count.mockResolvedValue(1);
      await expect(service.create(dto, oid(9))).rejects.toThrow(/at least 2 tasks/);
    });

    it("refuses more pairs than the tasks can form", async () => {
      prisma.tasks.count.mockResolvedValue(4);
      await expect(service.create({ ...dto, pairPerSurvey: 7 }, oid(9))).rejects.toThrow(/at most 6 different pairs/);
      await expect(service.create({ ...dto, pairPerSurvey: 6 }, oid(9))).resolves.toBeDefined();
    });
  });

  describe("inviteNewParticipants", () => {
    beforeEach(() => {
      prisma.surveys.findUnique.mockResolvedValue(survey);
      prisma.surveyParticipations.findMany.mockResolvedValue([{ participant_id: oid(1) }]);
      prisma.participants.findMany.mockResolvedValue([
        { id: oid(1), email: "a@example.com" },
        { id: oid(2), email: "b@example.com" },
      ]);
    });

    it("adds only participants who have no code yet", async () => {
      expect(await service.inviteNewParticipants(surveyId)).toEqual({ invitedParticipants: 1, emailsSent: false });
      const rows = prisma.surveyParticipations.createMany.mock.calls[0][0].data;
      expect(rows.map((r) => r.participant_id)).toEqual([oid(2)]);
    });

    it("runs once at a time per survey", async () => {
      let release: () => void;
      prisma.surveyParticipations.findMany.mockReturnValue(new Promise((r) => (release = () => r([]))));
      const first = service.inviteNewParticipants(surveyId);
      const second = service.inviteNewParticipants(surveyId);
      release();
      expect(await first).toEqual({ invitedParticipants: 2, emailsSent: false });
      expect(await second).toEqual({ invitedParticipants: 0, emailsSent: false });
      expect(prisma.surveyParticipations.createMany).toHaveBeenCalledTimes(1);
    });

    it("can run again after a run finished or failed", async () => {
      prisma.surveys.findUnique.mockResolvedValueOnce(null);
      await expect(service.inviteNewParticipants(surveyId)).rejects.toThrow(NotFoundException);
      expect((await service.inviteNewParticipants(surveyId)).invitedParticipants).toBe(1);
    });
  });

  describe("findAll", () => {
    it("lists newest first", async () => {
      await service.findAll({});
      expect(prisma.surveys.findMany).toHaveBeenCalledWith({ where: undefined, orderBy: { createdAt: "desc" } });
    });

    it("searches by name, escaping regular-expression characters", async () => {
      await service.findAll({ name: "C++ (v2)" });
      expect(prisma.surveys.findMany.mock.calls[0][0].where).toEqual({
        name: { contains: "C\\+\\+ \\(v2\\)", mode: "insensitive" },
      });
    });
  });

  describe("findOne", () => {
    it("returns the survey, or 404 / 400", async () => {
      prisma.surveys.findUnique.mockResolvedValueOnce(survey).mockResolvedValueOnce(null);
      expect(await service.findOne(surveyId)).toBe(survey);
      await expect(service.findOne(surveyId)).rejects.toThrow(NotFoundException);
      await expect(service.findOne("bad")).rejects.toThrow(BadRequestException);
    });
  });

  describe("validateSurvey", () => {
    const participation = { id: oid(700), survey_id: surveyId, participant_id: oid(1), survey_access_code: "code" };
    const pairs = [
      { id: oid(801), task_1_id: oid(11), task_2_id: oid(12), difficult_task_id: oid(12) },
      { id: oid(802), task_1_id: oid(11), task_2_id: oid(13), difficult_task_id: null },
      { id: oid(803), task_1_id: oid(11), task_2_id: oid(99), difficult_task_id: null },
    ];

    beforeEach(() => {
      prisma.surveyParticipations.findUnique.mockResolvedValue(participation);
      prisma.participants.findUnique.mockResolvedValue({ id: oid(1), email: "Ann@Example.com" });
      prisma.surveys.findUnique.mockResolvedValue(survey);
      prisma.tasks.findMany.mockImplementation(async ({ select }) =>
        select.description
          ? [oid(11), oid(12), oid(13)].map((id) => ({ id, description: `d${id}`, solution: "s" }))
          : [{ id: oid(11) }, { id: oid(12) }, { id: oid(13) }],
      );
      prisma.surveyResponses.findMany.mockResolvedValue(pairs);
    });

    it("creates the pairs and returns them with task details and progress", async () => {
      const result = await service.validateSurvey({ key: " code ", email: " ann@example.com " });
      expect(prisma.surveyParticipations.findUnique).toHaveBeenCalledWith({ where: { survey_access_code: "code" } });
      expect(responses.ensurePairs).toHaveBeenCalledWith(oid(700), [oid(11), oid(12), oid(13)], 4);
      expect(result.surveyName).toBe("Spring");
      expect(result.total).toBe(3);
      expect(result.answered).toBe(1);
      // The pair with a deleted task is left out.
      expect(result.pairs.map((p) => p.id)).toEqual([oid(801), oid(802)]);
      const first = result.pairs[0];
      expect([first.task_1.id, first.task_2.id].sort()).toEqual([oid(11), oid(12)]);
      expect(first.difficult_task_id).toBe(oid(12));
      expect(first.task_1).toEqual({ id: expect.any(String), description: expect.any(String), solution: "s" });
    });

    it.each([
      ["an unknown code", () => prisma.surveyParticipations.findUnique.mockResolvedValue(null)],
      ["a deleted participant", () => prisma.participants.findUnique.mockResolvedValue(null)],
      ["a deleted survey", () => prisma.surveys.findUnique.mockResolvedValue(null)],
    ])("returns the same 404 for %s", async (_label, setup) => {
      setup();
      await expect(service.validateSurvey({ key: "code", email: "ann@example.com" })).rejects.toThrow(
        "Invalid access code or email",
      );
    });

    it("returns the same 404 for the wrong email", async () => {
      await expect(service.validateSurvey({ key: "code", email: "other@example.com" })).rejects.toThrow(
        "Invalid access code or email",
      );
      expect(responses.ensurePairs).not.toHaveBeenCalled();
    });
  });

  describe("getSurveyStat", () => {
    it("counts participants by progress and names the task sets", async () => {
      prisma.surveys.findUnique.mockResolvedValue({ ...survey, taskSet_ids: [setA, setB] });
      tasks.findTaskSetNames.mockResolvedValue([{ id: setA, name: "Set A" }]);
      prisma.surveyParticipations.findMany.mockResolvedValue([
        { status: 0 },
        { status: 0 },
        { status: 2 },
        { status: 4 },
        { status: 5 },
      ]);
      expect(await service.getSurveyStat(surveyId)).toEqual({
        taskSetNames: ["Set A", "(deleted task set)"],
        classes: 3,
        pairsPerSurvey: 4,
        participantStats: { notStarted: 2, inProgress: 1, finished: 2, participantsCount: 5 },
      });
    });
  });

  describe("getParticipants", () => {
    it("lists access codes and progress, marking deleted participants", async () => {
      prisma.surveys.findUnique.mockResolvedValue(survey);
      prisma.surveyParticipations.findMany.mockResolvedValue([
        { participant_id: oid(1), survey_access_code: "c1", status: 2 },
        { participant_id: oid(2), survey_access_code: "c2", status: 0 },
      ]);
      prisma.participants.findMany.mockResolvedValue([{ id: oid(1), name: "Ann", email: "a@example.com" }]);
      expect(await service.getParticipants(surveyId)).toEqual([
        { name: "Ann", email: "a@example.com", accessCode: "c1", answered: 2 },
        { name: "(deleted participant)", email: "", accessCode: "c2", answered: 0 },
      ]);
    });
  });

  describe("giveReminderUnFinishedSurvey", () => {
    beforeEach(() => prisma.surveys.findUnique.mockResolvedValue(survey));

    it("needs email to be configured", async () => {
      await expect(service.giveReminderUnFinishedSurvey(surveyId)).rejects.toThrow(BadRequestException);
    });

    it("returns 503 when the mail server is unreachable", async () => {
      mail.isConfigured = true;
      mail.canConnect.mockResolvedValue(false);
      await expect(service.giveReminderUnFinishedSurvey(surveyId)).rejects.toThrow(ServiceUnavailableException);
    });

    it("reminds everyone who has not finished and counts failures", async () => {
      mail.isConfigured = true;
      mail.canConnect.mockResolvedValue(true);
      prisma.surveyParticipations.findMany.mockResolvedValue([
        { participant_id: oid(1), survey_access_code: "c1" },
        { participant_id: oid(2), survey_access_code: "c2" },
        { participant_id: oid(3), survey_access_code: "c3" },
      ]);
      prisma.participants.findMany.mockResolvedValue([
        { id: oid(1), email: "a@example.com" },
        { id: oid(2), email: "b@example.com" },
      ]);
      mail.sendInvitation.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

      expect(await service.giveReminderUnFinishedSurvey(surveyId)).toEqual({ sent: 1, failed: 1 });
      expect(prisma.surveyParticipations.findMany).toHaveBeenCalledWith({
        where: { survey_id: surveyId, status: { lt: 4 } },
      });
      expect(mail.sendInvitation).toHaveBeenCalledWith({
        to: "a@example.com",
        surveyName: "Spring",
        surveyAccessCode: "c1",
        reminder: true,
      });
      expect(mail.sendInvitation).toHaveBeenCalledTimes(2);
    });
  });

  describe("remove", () => {
    it("deletes answers in batches, then participations, then the survey", async () => {
      prisma.surveys.findUnique.mockResolvedValue(survey);
      prisma.surveyParticipations.findMany.mockResolvedValue(
        Array.from({ length: 1200 }, (_, i) => ({ id: oid(10000 + i) })),
      );
      expect(await service.remove(surveyId)).toEqual({ success: true });
      expect(prisma.surveyResponses.deleteMany.mock.calls.map((c) => c[0].where.surveyParticipation_id.in.length)).toEqual([
        500, 500, 200,
      ]);
      expect(prisma.surveyParticipations.deleteMany).toHaveBeenCalledWith({ where: { survey_id: surveyId } });
      expect(prisma.surveys.delete).toHaveBeenCalledWith({ where: { id: surveyId } });
    });

    it("returns 404 for an unknown survey", async () => {
      prisma.surveys.findUnique.mockResolvedValue(null);
      await expect(service.remove(surveyId)).rejects.toThrow(NotFoundException);
      expect(prisma.surveys.delete).not.toHaveBeenCalled();
    });
  });

  describe("generateSurveyReport", () => {
    it("counts each pair once, whichever side was listed first", async () => {
      prisma.surveys.findUnique.mockResolvedValue(survey);
      prisma.surveyParticipations.findMany.mockResolvedValue([{ id: oid(700) }]);
      prisma.surveyResponses.findMany.mockResolvedValue([
        { task_1_id: oid(11), task_2_id: oid(12), difficult_task_id: oid(12) },
        { task_1_id: oid(12), task_2_id: oid(11), difficult_task_id: oid(12) },
        { task_1_id: oid(11), task_2_id: oid(12), difficult_task_id: oid(11) },
        { task_1_id: oid(11), task_2_id: oid(13), difficult_task_id: oid(13) },
      ]);
      prisma.tasks.findMany.mockResolvedValue([
        { id: oid(11), description: "Easy one" },
        { id: oid(12), description: "Hard one" },
      ]);
      expect(await service.generateSurveyReport(surveyId)).toEqual([
        {
          task_1_id: oid(11),
          task_2_id: oid(12),
          task_1_difficult_count: 1,
          task_2_difficult_count: 2,
          total_comparisons: 3,
          task_1_description: "Easy one",
          task_2_description: "Hard one",
        },
        {
          task_1_id: oid(11),
          task_2_id: oid(13),
          task_1_difficult_count: 0,
          task_2_difficult_count: 1,
          total_comparisons: 1,
          task_1_description: "Easy one",
          task_2_description: "N/A",
        },
      ]);
      expect(prisma.surveyResponses.findMany.mock.calls[0][0].where).toEqual({
        surveyParticipation_id: { in: [oid(700)] },
        difficult_task_id: { not: null },
      });
    });

    it("returns an empty report when nothing was answered", async () => {
      prisma.surveys.findUnique.mockResolvedValue(survey);
      prisma.surveyParticipations.findMany.mockResolvedValue([]);
      prisma.tasks.findMany.mockResolvedValue([]);
      expect(await service.generateSurveyReport(surveyId)).toEqual([]);
      expect(prisma.surveyResponses.findMany).not.toHaveBeenCalled();
    });
  });
});
