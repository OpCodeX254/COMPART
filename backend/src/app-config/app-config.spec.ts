const ENV_KEYS = [
  "NUMBER_OF_PAIRS",
  "DEFAULT_CLASSES",
  "DEFAULT_RANKING_ALGORITHM",
  "CSV_MAX_ROWS",
  "UPLOAD_MAX_MB",
  "SURVEY_BASE_URL",
  "APP_URL",
  "EMAIL_HOST",
];

/** Fresh module per test, so the "warn once" memory starts empty. */
function load() {
  let mod: typeof import("./app-config");
  jest.isolateModules(() => {
    mod = require("./app-config");
  });
  return mod;
}

describe("appConfig", () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    ENV_KEYS.forEach((k) => delete process.env[k]);
    warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    ENV_KEYS.forEach((k) => delete process.env[k]);
    warn.mockRestore();
  });

  it("has documented defaults", () => {
    const { appConfig } = load();
    expect(appConfig.defaultPairsPerSurvey).toBe(20);
    expect(appConfig.defaultClasses).toBe(3);
    expect(appConfig.defaultRankingAlgorithm).toBe("bradley_terry_ranking.py");
    expect(appConfig.csvMaxRows).toBe(10000);
    expect(appConfig.uploadMaxBytes).toBe(5 * 1024 * 1024);
    expect(appConfig.surveyPageUrl).toBeNull();
    expect(appConfig.emailEnabled).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it("reads valid values from the environment", () => {
    Object.assign(process.env, {
      NUMBER_OF_PAIRS: "35",
      DEFAULT_CLASSES: "5",
      DEFAULT_RANKING_ALGORITHM: " elo_ratings.py ",
      CSV_MAX_ROWS: "100000",
      UPLOAD_MAX_MB: "50",
      EMAIL_HOST: "smtp.example.com",
    });
    const { appConfig } = load();
    expect(appConfig.defaultPairsPerSurvey).toBe(35);
    expect(appConfig.defaultClasses).toBe(5);
    expect(appConfig.defaultRankingAlgorithm).toBe("elo_ratings.py");
    expect(appConfig.csvMaxRows).toBe(100000);
    expect(appConfig.uploadMaxBytes).toBe(50 * 1024 * 1024);
    expect(appConfig.emailEnabled).toBe(true);
  });

  it.each([
    ["NUMBER_OF_PAIRS", "0", "defaultPairsPerSurvey", 20],
    ["NUMBER_OF_PAIRS", "1001", "defaultPairsPerSurvey", 20],
    ["DEFAULT_CLASSES", "1", "defaultClasses", 3],
    ["DEFAULT_CLASSES", "2.5", "defaultClasses", 3],
    ["CSV_MAX_ROWS", "abc", "csvMaxRows", 10000],
    ["CSV_MAX_ROWS", "100001", "csvMaxRows", 10000],
    ["UPLOAD_MAX_MB", "51", "uploadMaxBytes", 5 * 1024 * 1024],
  ] as const)("%s=%s falls back to the default with one warning", (key, value, getter, expected) => {
    process.env[key] = value;
    const { appConfig } = load();
    expect(appConfig[getter]).toBe(expected);
    expect(appConfig[getter]).toBe(expected);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain(`${key}=${value}`);
  });

  it("treats a blank number as unset", () => {
    process.env.NUMBER_OF_PAIRS = "  ";
    expect(load().appConfig.defaultPairsPerSurvey).toBe(20);
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns once and uses Bradley-Terry for an unknown algorithm", () => {
    process.env.DEFAULT_RANKING_ALGORITHM = "../evil.py";
    const { appConfig } = load();
    expect(appConfig.defaultRankingAlgorithm).toBe("bradley_terry_ranking.py");
    expect(appConfig.defaultRankingAlgorithm).toBe("bradley_terry_ranking.py");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("builds the survey page URL from SURVEY_BASE_URL first, then APP_URL", () => {
    process.env.APP_URL = "https://app.example.com/";
    expect(load().appConfig.surveyPageUrl).toBe("https://app.example.com/survey");
    process.env.SURVEY_BASE_URL = "https://survey.example.com/start/";
    expect(load().appConfig.surveyPageUrl).toBe("https://survey.example.com/start");
  });

  it("warnOnce logs each name only once", () => {
    const { warnOnce } = load();
    warnOnce("X", "first");
    warnOnce("X", "second");
    warnOnce("Y", "third");
    expect(warn.mock.calls.map((c) => c[0])).toEqual(["[config] first", "[config] third"]);
  });

  it("exposes the survey limits", () => {
    expect(load().SURVEY_LIMITS).toEqual({ minClasses: 2, maxClasses: 10, minPairs: 1, maxPairs: 1000 });
  });
});
