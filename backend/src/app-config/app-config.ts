import { RANKING_ALGORITHMS, RANKING_ALGORITHM_FILES } from "src/common/constants";

/** Limits enforced on survey settings (also shown in the admin form). */
export const SURVEY_LIMITS = {
  minClasses: 2,
  maxClasses: 10,
  minPairs: 1,
  maxPairs: 1000,
} as const;

const warned = new Set<string>();
/** Logs a configuration problem once per variable. */
export function warnOnce(name: string, message: string) {
  if (warned.has(name)) return;
  warned.add(name);
  console.warn(`[config] ${message}`);
}

function intFromEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (Number.isInteger(value) && value >= min && value <= max) return value;
  warnOnce(name, `${name}=${raw} is not a whole number from ${min} to ${max}; using ${fallback}`);
  return fallback;
}

/**
 * Server-side settings read from environment variables. Everything here has a
 * sensible default; see backend/.env.example for descriptions.
 */
export const appConfig = {
  /** Default "pairs per participant" for new surveys (NUMBER_OF_PAIRS). */
  get defaultPairsPerSurvey() {
    return intFromEnv("NUMBER_OF_PAIRS", 20, SURVEY_LIMITS.minPairs, SURVEY_LIMITS.maxPairs);
  },
  /** Default number of difficulty classes for new surveys (DEFAULT_CLASSES). */
  get defaultClasses() {
    return intFromEnv("DEFAULT_CLASSES", 3, SURVEY_LIMITS.minClasses, SURVEY_LIMITS.maxClasses);
  },
  /** Ranking algorithm used when none is chosen (DEFAULT_RANKING_ALGORITHM). */
  get defaultRankingAlgorithm(): string {
    const value = process.env.DEFAULT_RANKING_ALGORITHM?.trim();
    if (value && RANKING_ALGORITHM_FILES.includes(value)) return value;
    if (value) {
      warnOnce(
        "DEFAULT_RANKING_ALGORITHM",
        `DEFAULT_RANKING_ALGORITHM=${value} is not one of ${RANKING_ALGORITHM_FILES.join(", ")}; ` +
          `using ${RANKING_ALGORITHMS.BRADLEY_TERRY}`,
      );
    }
    return RANKING_ALGORITHMS.BRADLEY_TERRY;
  },
  /** Maximum number of data rows in one CSV upload (CSV_MAX_ROWS). */
  get csvMaxRows() {
    return intFromEnv("CSV_MAX_ROWS", 10000, 1, 100000);
  },
  /** Maximum CSV upload size in megabytes (UPLOAD_MAX_MB). */
  get uploadMaxBytes() {
    return intFromEnv("UPLOAD_MAX_MB", 5, 1, 50) * 1024 * 1024;
  },
  /** Survey page URL used in invitation emails (SURVEY_BASE_URL, else APP_URL + "/survey"). */
  get surveyPageUrl(): string | null {
    if (process.env.SURVEY_BASE_URL) return process.env.SURVEY_BASE_URL.replace(/\/$/, "");
    if (process.env.APP_URL) return `${process.env.APP_URL.replace(/\/$/, "")}/survey`;
    return null;
  },
  get emailEnabled() {
    return Boolean(process.env.EMAIL_HOST);
  },
};
