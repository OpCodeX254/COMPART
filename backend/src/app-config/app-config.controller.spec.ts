import { TaskRankerService } from "src/tasks/tasks-ranker.service";
import { AppConfigController } from "./app-config.controller";

describe("AppConfigController", () => {
  afterEach(() => {
    delete process.env.EMAIL_HOST;
    delete process.env.UPLOAD_MAX_MB;
  });

  it("returns the public settings and available algorithms", () => {
    process.env.EMAIL_HOST = "smtp.example.com";
    process.env.UPLOAD_MAX_MB = "10";
    const ranker = { getAvailableAlgorithms: jest.fn(() => ["elo_ratings.py"]) };
    const controller = new AppConfigController(ranker as unknown as TaskRankerService);
    expect(controller.getConfig()).toEqual({
      survey: { defaultPairsPerSurvey: 20, defaultClasses: 3, minClasses: 2, maxClasses: 10, minPairs: 1, maxPairs: 1000 },
      ranking: { defaultAlgorithm: "bradley_terry_ranking.py", algorithms: ["elo_ratings.py"] },
      emailEnabled: true,
      uploadMaxMb: 10,
    });
  });

  it("never exposes secrets", () => {
    const controller = new AppConfigController({ getAvailableAlgorithms: () => [] } as unknown as TaskRankerService);
    const text = JSON.stringify(controller.getConfig());
    expect(text).not.toContain(process.env.JWT_SECRET_KEY);
    expect(text).not.toContain(process.env.JWT_REFRESH_TOKEN);
    expect(text).not.toContain(process.env.DATABASE_URL);
  });
});
