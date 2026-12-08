import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { apiBaseUrl, readError } from "../../utils/authUtil";
import { SURVEY_SESSION_KEY } from "../Survey/Survey";

interface TaskDetails {
  id: string;
  description: string;
  solution: string;
}

interface TaskPair {
  id: string;
  difficult_task_id: string | null;
  task_1: TaskDetails;
  task_2: TaskDetails;
}

interface SurveyData {
  surveyName: string;
  total: number;
  answered: number;
  pairs: TaskPair[];
}

interface Session {
  key: string;
  email: string;
}

function readStoredSession(): Session | null {
  try {
    return JSON.parse(sessionStorage.getItem(SURVEY_SESSION_KEY) ?? "null");
  } catch {
    return null;
  }
}

function TaskComparison() {
  const location = useLocation();
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [survey, setSurvey] = useState<SurveyData | null>(null);
  const [queue, setQueue] = useState<TaskPair[]>([]);
  const [answered, setAnswered] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Use the data passed from the login form, or re-open the survey after a
  // page reload using the code + email kept in sessionStorage.
  useEffect(() => {
    const state = location.state as { session?: Session; survey?: SurveyData } | null;
    const applySurvey = (s: Session, data: SurveyData) => {
      setSession(s);
      setSurvey(data);
      setQueue(data.pairs.filter((p) => p.difficult_task_id === null));
      setAnswered(data.answered);
      setIsLoading(false);
    };

    if (state?.session && state?.survey) {
      applySurvey(state.session, state.survey);
      // The router keeps navigation state in browser history, which survives a
      // reload. Drop it so a reload fetches fresh progress instead of showing
      // this first snapshot (and already answered pairs) again.
      window.history.replaceState({ ...window.history.state, usr: null }, "");
      return;
    }
    const stored = readStoredSession();
    if (!stored) {
      navigate("/survey");
      return;
    }
    fetch(`${apiBaseUrl}/surveys/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(stored),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(await readError(response));
        applySurvey(stored, await response.json());
      })
      .catch(() => {
        sessionStorage.removeItem(SURVEY_SESSION_KEY);
        navigate("/survey");
      });
  }, [location.state, navigate]);

  const current = queue[0];

  const handleTaskClick = async (taskId: string) => {
    if (!current || !session || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`${apiBaseUrl}/surveys/update-difficulty`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessCode: session.key,
          pairId: current.id,
          difficultTaskId: taskId,
        }),
      });
      if (!response.ok) {
        throw new Error(await readError(response, "Could not save your answer"));
      }
      const result = await response.json();
      setAnswered(result.answered);
      setQueue((q) => q.slice(1));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your answer");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <div className="text-center mt-8">Loading...</div>;
  }

  if (!survey || !current) {
    return (
      <div className="text-center mt-8 text-2xl font-semibold">
        This survey is completed. Thank you for participating!
      </div>
    );
  }

  const progress = survey.total ? Math.round((answered / survey.total) * 100) : 0;

  const TaskCard = ({ task, label, color }: { task: TaskDetails; label: string; color: string }) => (
    <button
      type="button"
      disabled={isSubmitting}
      onClick={() => handleTaskClick(task.id)}
      className={`w-full md:w-1/2 text-left space-y-4 p-6 rounded-lg shadow-md transition-colors duration-200 ${color} ${
        isSubmitting ? "opacity-60 cursor-wait" : "cursor-pointer"
      }`}
    >
      <h2 className="text-xl font-semibold">{label}</h2>
      <p className="whitespace-pre-wrap">{task.description}</p>
      <pre className="bg-white p-4 rounded overflow-x-auto text-sm">
        <code>{task.solution}</code>
      </pre>
    </button>
  );

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-center mb-2">{survey.surveyName}</h1>
      <p className="text-center text-gray-600 mb-4">
        Click the task you find <strong>more difficult</strong>.
      </p>
      <div className="max-w-xl mx-auto mb-8">
        <div className="flex justify-between text-sm text-gray-600 mb-1">
          <span>
            Pair {answered + 1} of {survey.total}
          </span>
          <span>{progress}% done</span>
        </div>
        <div className="w-full bg-gray-200 rounded-full h-2">
          <div className="bg-blue-600 h-2 rounded-full" style={{ width: `${progress}%` }} />
        </div>
      </div>
      {error && <div className="text-center mb-4 text-red-600">{error}</div>}
      <div className="flex flex-col md:flex-row gap-8">
        <TaskCard
          key={`${current.id}-1`}
          task={current.task_1}
          label="Task A"
          color="bg-green-50 hover:bg-green-100"
        />
        <TaskCard
          key={`${current.id}-2`}
          task={current.task_2}
          label="Task B"
          color="bg-blue-50 hover:bg-blue-100"
        />
      </div>
    </div>
  );
}

export default TaskComparison;
