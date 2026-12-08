import { useEffect, useState } from "react";
import { apiBaseUrl, authHeaders, readError } from "../../utils/authUtil";
import { useAppConfig } from "../../utils/config";

interface SurveySummary {
  id: string;
  name: string;
  classes: number;
}

/** Human-readable names for the ranking scripts. */
const ALGORITHM_NAMES: Record<string, string> = {
  "bradley_terry_ranking.py": "Bradley–Terry",
  "bayesian_ratings.py": "Bayesian (Wilson lower bound)",
  "elo_ratings.py": "Elo",
  "glicko_ratings.py": "Glicko",
  "trueskill_ratings.py": "TrueSkill",
  "win_rate_ratings.py": "Win rate",
};
const algorithmName = (file: string) => ALGORITHM_NAMES[file] ?? file;

export default function AdminAdvanceOptions() {
  const config = useAppConfig();
  const [surveys, setSurveys] = useState<SurveySummary[]>([]);
  const [surveyId, setSurveyId] = useState("");
  const [algorithm, setAlgorithm] = useState("");
  const [isRanking, setIsRanking] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    fetch(`${apiBaseUrl}/surveys`, { headers: authHeaders() })
      .then(async (r) => {
        if (!r.ok) throw new Error(await readError(r, "Could not load the surveys"));
        return r.json();
      })
      .then(setSurveys)
      .catch((error) => {
        setSurveys([]);
        setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not load the surveys" });
      });
  }, []);

  // Pre-select the server's default algorithm (DEFAULT_RANKING_ALGORITHM).
  useEffect(() => {
    if (!algorithm && config.ranking.algorithms.length) {
      setAlgorithm(
        config.ranking.algorithms.includes(config.ranking.defaultAlgorithm)
          ? config.ranking.defaultAlgorithm
          : config.ranking.algorithms[0],
      );
    }
  }, [config, algorithm]);

  const selectedSurvey = surveys.find((s) => s.id === surveyId);

  const handleRank = async () => {
    setIsRanking(true);
    setMessage(null);
    try {
      const response = await fetch(`${apiBaseUrl}/tasks/rank`, {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify(surveyId ? { algorithm, surveyId } : { algorithm }),
      });
      if (!response.ok) throw new Error(await readError(response, "Failed to rank survey data"));
      const result = await response.json();
      setMessage({
        ok: true,
        text:
          `${algorithmName(result.algorithm)} ranked ${result.rankedTasks} task(s) into ` +
          `${result.classes} difficulty classes from ${result.comparisons} answered pair(s). ` +
          "See each task's ranked class under Manage Tasks.",
      });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Ranking failed" });
    } finally {
      setIsRanking(false);
    }
  };

  return (
    <div className="container mx-auto p-4">
      <h2 className="text-2xl font-bold mb-4">Rank Tasks</h2>
      <div className="bg-white shadow-lg rounded-lg p-6 space-y-6">
        <p className="text-gray-600">
          Turn the participants' answers into a difficulty class for every task. The result is
          stored as each task's <em>ranked difficulty class</em> (0 = easiest).
        </p>

        <div>
          <label htmlFor="rankSurvey" className="block text-sm font-bold text-gray-700 mb-2">
            Survey data
          </label>
          <select
            id="rankSurvey"
            value={surveyId}
            onChange={(e) => setSurveyId(e.target.value)}
            className="shadow border rounded w-full py-2 px-3 text-gray-700"
          >
            <option value="">All surveys ({config.survey.defaultClasses} classes)</option>
            {surveys.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.classes} classes)
              </option>
            ))}
          </select>
          <p className="text-xs text-gray-500 mt-1">
            {selectedSurvey
              ? `Uses only this survey's answers and its ${selectedSurvey.classes} classes.`
              : "Combines the answers of every survey."}
          </p>
        </div>

        <fieldset>
          <legend className="block text-sm font-bold text-gray-700 mb-2">Algorithm</legend>
          {config.ranking.algorithms.length === 0 ? (
            <p className="text-gray-500">No ranking algorithms are available on the server.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {config.ranking.algorithms.map((algo) => (
                <label
                  key={algo}
                  className="flex items-center p-3 border rounded-lg hover:bg-gray-50 cursor-pointer"
                >
                  <input
                    type="radio"
                    name="algorithm"
                    value={algo}
                    checked={algorithm === algo}
                    onChange={() => setAlgorithm(algo)}
                    className="h-4 w-4 text-blue-600"
                  />
                  <span className="ml-3 text-gray-700">
                    {algorithmName(algo)}
                    {algo === config.ranking.defaultAlgorithm && (
                      <span className="ml-2 text-xs text-gray-500">(default)</span>
                    )}
                  </span>
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <button
          onClick={handleRank}
          disabled={isRanking || !algorithm}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-blue-300"
        >
          {isRanking ? "Ranking..." : "Rank Tasks"}
        </button>

        {message && (
          <div
            role="alert"
            className={`px-4 py-3 rounded border ${
              message.ok
                ? "bg-green-100 border-green-400 text-green-700"
                : "bg-red-100 border-red-400 text-red-700"
            }`}
          >
            {message.text}
          </div>
        )}
      </div>
    </div>
  );
}
