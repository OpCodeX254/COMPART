/**
 * Ranking algorithms that can be run on survey results.
 * The value is the script file name inside the `ranking/` folder.
 * Only names in this list can ever be executed.
 */
export const RANKING_ALGORITHMS = {
  BRADLEY_TERRY: "bradley_terry_ranking.py",
  BAYESIAN: "bayesian_ratings.py",
  ELO: "elo_ratings.py",
  GLICKO: "glicko_ratings.py",
  TRUESKILL: "trueskill_ratings.py",
  WIN_RATE: "win_rate_ratings.py",
} as const;

export type RankingAlgorithm =
  (typeof RANKING_ALGORITHMS)[keyof typeof RANKING_ALGORITHMS];

export const RANKING_ALGORITHM_FILES: string[] = Object.values(RANKING_ALGORITHMS);

/** Difficulty labels used for `initial_score` and `ranked_score`. */
export const DIFFICULTY_LEVELS = [0, 1, 2] as const;
