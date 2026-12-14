import { oid } from "../../test/helpers/prisma-mock";
import { SurveyResponseService } from "./survey-responses.service";
import { SurveysController } from "./surveys.controller";
import { SurveysService } from "./surveys.service";

describe("SurveysController", () => {
  const surveys = {
    validateSurvey: jest.fn(),
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    getSurveyStat: jest.fn(),
    getParticipants: jest.fn(),
    inviteNewParticipants: jest.fn(),
    generateSurveyReport: jest.fn(),
    giveReminderUnFinishedSurvey: jest.fn(),
    remove: jest.fn(),
  };
  const responses = { updateDifficulty: jest.fn() };
  const controller = new SurveysController(
    surveys as unknown as SurveysService,
    responses as unknown as SurveyResponseService,
  );

  beforeEach(() => jest.clearAllMocks());

  it("participant routes delegate to the services", async () => {
    await controller.validateSurvey({ key: "k", email: "a@example.com" });
    await controller.updateDifficulty({ accessCode: "k", pairId: oid(1), difficultTaskId: oid(2) });
    expect(surveys.validateSurvey).toHaveBeenCalledWith({ key: "k", email: "a@example.com" });
    expect(responses.updateDifficulty).toHaveBeenCalledWith({ accessCode: "k", pairId: oid(1), difficultTaskId: oid(2) });
  });

  it("create records the admin who created the survey", async () => {
    const dto = { name: "S", taskSet_ids: [oid(5)] };
    await controller.create(dto, { user: { sub: oid(9) } } as any);
    expect(surveys.create).toHaveBeenCalledWith(dto, oid(9));
  });

  it("admin routes delegate to the service", async () => {
    const id = oid(3);
    await controller.findAll({ name: "x" });
    await controller.findOne(id);
    await controller.getSurveyStat(id);
    await controller.getParticipants(id);
    await controller.inviteNewParticipants(id);
    await controller.generateSurveyReport(id);
    await controller.giveReminder(id);
    await controller.remove(id);
    expect(surveys.findAll).toHaveBeenCalledWith({ name: "x" });
    for (const fn of [
      surveys.findOne,
      surveys.getSurveyStat,
      surveys.getParticipants,
      surveys.inviteNewParticipants,
      surveys.generateSurveyReport,
      surveys.giveReminderUnFinishedSurvey,
      surveys.remove,
    ]) {
      expect(fn).toHaveBeenCalledWith(id);
    }
  });
});
