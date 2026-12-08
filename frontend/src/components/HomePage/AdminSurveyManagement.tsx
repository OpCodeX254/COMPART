import React, { useState, useEffect, useCallback } from "react";
import { apiBaseUrl, authHeaders, readError } from "../../utils/authUtil";
import { useAppConfig } from "../../utils/config";
import { InformationCircleIcon } from "@heroicons/react/24/solid";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Legend,
  Tooltip,
} from "recharts";

interface TaskSet {
  id: string;
  name: string;
}

interface Survey {
  id: string;
  name: string;
  taskSet_ids: string[];
  classes: number;
  pairsPerSurvey: number;
  created_by: string;
  createdAt: string;
  updatedAt: string;
}

interface SurveyStats {
  id: string;
  name: string;
  taskSetNames: string[];
  classes: number;
  pairsPerSurvey: number;
  participantStats: {
    notStarted: number;
    inProgress: number;
    finished: number;
    participantsCount: number;
  };
}

interface NotificationProps {
  message: string;
  type: "success" | "error";
  onClose: () => void;
}

const Notification: React.FC<NotificationProps> = ({
  message,
  type,
  onClose,
}) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose();
    }, 3000);

    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <div
      className={`fixed top-5 left-1/2 transform -translate-x-1/2 z-50 ${
        type === "success" ? "bg-green-500" : "bg-red-500"
      } text-white px-4 py-2 rounded-md shadow-lg`}
    >
      {message}
    </div>
  );
};

interface SurveyParticipant {
  name: string;
  email: string;
  accessCode: string;
  answered: number;
}

/** Quote a value for CSV output. */
// Quote for CSV; a leading = + - @ is prefixed with ' so spreadsheets don't run it as a formula.
const csvCell = (value: string | number) => {
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export default function AdminSurveyManagement() {
  const config = useAppConfig();
  const [taskSets, setTaskSets] = useState<TaskSet[]>([]);
  const [searchResults, setSearchResults] = useState<Survey[]>([]);
  const [selectedSurvey, setSelectedSurvey] = useState<SurveyStats | null>(
    null
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showSurveyNameInfo, setShowSurveyNameInfo] = useState(false);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [notification, setNotification] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);

  const [newSurvey, setNewSurvey] = useState({
    name: "",
    taskSet_ids: [] as string[],
    classes: config.survey.defaultClasses,
    pairPerSurvey: config.survey.defaultPairsPerSurvey,
  });
  const [defaultsApplied, setDefaultsApplied] = useState(false);
  const [surveyParticipants, setSurveyParticipants] = useState<SurveyParticipant[] | null>(null);

  // Use the server's defaults (NUMBER_OF_PAIRS, DEFAULT_CLASSES) once loaded,
  // unless the admin already typed something.
  useEffect(() => {
    if (defaultsApplied) return;
    setNewSurvey((prev) => ({
      ...prev,
      classes: config.survey.defaultClasses,
      pairPerSurvey: config.survey.defaultPairsPerSurvey,
    }));
    if (config.ranking.algorithms.length) setDefaultsApplied(true);
  }, [config, defaultsApplied]);

  useEffect(() => {
    fetchTaskSets();
  }, []);

  const debouncedSearch = useCallback(
    async (query: string) => {
      if (!query.trim()) {
        setSearchResults([]);
        return;
      }

      setIsSearching(true);
      try {
        const response = await fetch(
          `${apiBaseUrl}/surveys?name=${encodeURIComponent(query)}`,
          { headers: authHeaders() }
        );
        if (!response.ok) throw new Error(await readError(response, "Could not load the data"));
        if (response.ok) {
          const data = await response.json();
          setSearchResults(data);
        }
      } catch (error) {
        console.error("Error searching surveys:", error);
      setNotification({ message: error instanceof Error ? error.message : "Could not load the data", type: "error" });
      } finally {
        setIsSearching(false);
      }
    },
    []
  );

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      debouncedSearch(searchTerm);
    }, 300);

    return () => clearTimeout(timeoutId);
  }, [searchTerm, debouncedSearch]);

  const fetchTaskSets = async () => {
    try {
      const response = await fetch(`${apiBaseUrl}/tasks/sets`, {
        headers: authHeaders(),
      });
      if (!response.ok) throw new Error(await readError(response, "Could not load the data"));
      if (response.ok) {
        const data = await response.json();
        setTaskSets(data);
      }
    } catch (error) {
      console.error("Error fetching task sets:", error);
      setNotification({ message: error instanceof Error ? error.message : "Could not load the data", type: "error" });
    }
  };

  const handleCreateSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    if (newSurvey.taskSet_ids.length === 0) {
      setNotification({
        message: "Please select at least one task set.",
        type: "error",
      });
      return;
    }
    setIsCreating(true);
    try {
      const response = await fetch(`${apiBaseUrl}/surveys`, {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify(newSurvey),
      });
      if (!response.ok) throw new Error(await readError(response, "Failed to create survey"));
      const created = await response.json();
      setNotification({
        message:
          `Survey created for ${created.invitedParticipants} participant(s). ` +
          (created.emailsSent
            ? "Invitations are being emailed."
            : "Email is off: open the survey to copy the access codes."),
        type: "success",
      });
      setNewSurvey({
        name: "",
        taskSet_ids: [],
        classes: config.survey.defaultClasses,
        pairPerSurvey: config.survey.defaultPairsPerSurvey,
      });
    } catch (error) {
      setNotification({
        message: error instanceof Error ? error.message : "Failed to create survey",
        type: "error",
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleSurveyClick = async (surveyId: string, name: string) => {
    setIsLoadingDetails(true);
    setSurveyParticipants(null);
    try {
      const response = await fetch(`${apiBaseUrl}/surveys/${surveyId}/stats`, {
        headers: authHeaders(),
      });
      if (!response.ok) throw new Error(await readError(response, "Failed to fetch survey details"));
      const data: SurveyStats = await response.json();
      setSelectedSurvey({ ...data, id: surveyId, name });
    } catch (error) {
      setNotification({
        message: error instanceof Error ? error.message : "Failed to fetch survey details",
        type: "error",
      });
    } finally {
      setIsLoadingDetails(false);
    }
  };

  const handleTaskSetChange = (id: string) => {
    setNewSurvey((prev) => {
      const updatedIds = prev.taskSet_ids.includes(id)
        ? prev.taskSet_ids.filter((setId) => setId !== id)
        : [...prev.taskSet_ids, id];
      return { ...prev, taskSet_ids: updatedIds };
    });
  };

  const InfoPopup = ({
    show,
    onClose,
    content,
  }: {
    show: boolean;
    onClose: () => void;
    content: string;
  }) => {
    if (!show) return null;
    return (
      <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
        <div className="relative top-20 mx-auto p-5 border w-96 shadow-lg rounded-md bg-white">
          <div className="mt-3 text-center">
            <h3 className="text-lg leading-6 font-medium text-gray-900">
              Survey Name Information
            </h3>
            <div className="mt-2 px-7 py-3">
              <p className="text-sm text-gray-500">{content}</p>
            </div>
            <div className="items-center px-4 py-3">
              <button
                onClick={onClose}
                className="px-4 py-2 bg-blue-500 text-white text-base font-medium rounded-md w-full shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-300"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const ParticipantStatsPieChart = ({
    stats,
  }: {
    stats: SurveyStats["participantStats"];
  }) => {
    const data = [
      { name: "Not Started", value: stats.notStarted },
      { name: "In Progress", value: stats.inProgress },
      { name: "Finished", value: stats.finished },
    ];

    const COLORS = ["#0088FE", "#00C49F", "#FFBB28"];

    return (
      <ResponsiveContainer width="100%" height={300}>
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            labelLine={false}
            outerRadius={80}
            fill="#8884d8"
            dataKey="value"
            isAnimationActive={false}
          >
            {data.map((_, index) => (
              <Cell
                key={`cell-${index}`}
                fill={COLORS[index % COLORS.length]}
              />
            ))}
          </Pie>
          <Tooltip />
          <Legend />
        </PieChart>
      </ResponsiveContainer>
    );
  };

  const handleSendReminder = async (surveyId: string) => {
    try {
      const response = await fetch(`${apiBaseUrl}/surveys/${surveyId}/reminders`, {
        method: "POST",
        headers: authHeaders(),
      });
      if (!response.ok) throw new Error(await readError(response, "Failed to send reminder"));
      const result: { sent: number; failed: number } = await response.json();
      setNotification({
        message: `Reminders sent: ${result.sent}${result.failed ? `, failed: ${result.failed}` : ""}`,
        type: result.failed ? "error" : "success",
      });
    } catch (error) {
      setNotification({
        message: error instanceof Error ? error.message : "Failed to send reminder",
        type: "error",
      });
    }
  };

  const handleInviteNew = async (surveyId: string, name: string) => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      const response = await fetch(`${apiBaseUrl}/surveys/${surveyId}/participants`, {
        method: "POST",
        headers: authHeaders(),
      });
      if (!response.ok) throw new Error(await readError(response, "Failed to add participants"));
      const result: { invitedParticipants: number; emailsSent: boolean } = await response.json();
      setNotification({
        message: result.invitedParticipants
          ? `Added ${result.invitedParticipants} new participant(s).` +
            (result.emailsSent ? " Invitations are being emailed." : " Show the access codes to share them.")
          : "Every registered participant already has an access code for this survey.",
        type: "success",
      });
      if (result.invitedParticipants) await handleSurveyClick(surveyId, name);
    } catch (error) {
      setNotification({
        message: error instanceof Error ? error.message : "Failed to add participants",
        type: "error",
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeleteSurvey = async (surveyId: string, name: string) => {
    if (isBusy) return;
    if (!window.confirm(`Delete the survey "${name}" with all its access codes and answers? This cannot be undone.`)) {
      return;
    }
    setIsBusy(true);
    try {
      const response = await fetch(`${apiBaseUrl}/surveys/${surveyId}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (!response.ok) throw new Error(await readError(response, "Failed to delete survey"));
      setSelectedSurvey(null);
      setSurveyParticipants(null);
      setSearchResults((list) => list.filter((s) => s.id !== surveyId));
      setNotification({ message: `Survey "${name}" deleted.`, type: "success" });
    } catch (error) {
      setNotification({
        message: error instanceof Error ? error.message : "Failed to delete survey",
        type: "error",
      });
    } finally {
      setIsBusy(false);
    }
  };

  const loadSurveyParticipants = async (surveyId: string) => {
    try {
      const response = await fetch(`${apiBaseUrl}/surveys/${surveyId}/participants`, {
        headers: authHeaders(),
      });
      if (!response.ok) throw new Error(await readError(response, "Failed to load access codes"));
      setSurveyParticipants(await response.json());
    } catch (error) {
      setNotification({
        message: error instanceof Error ? error.message : "Failed to load access codes",
        type: "error",
      });
    }
  };

  const downloadAccessCodes = (survey: SurveyStats, rows: SurveyParticipant[]) => {
    const surveyUrl = `${window.location.origin}/survey`;
    const lines = [
      ["name", "email", "access_code", "survey_link", "answered_pairs"].join(","),
      ...rows.map((p) =>
        [
          csvCell(p.name),
          csvCell(p.email),
          csvCell(p.accessCode),
          csvCell(`${surveyUrl}?code=${encodeURIComponent(p.accessCode)}`),
          csvCell(`${p.answered}/${survey.pairsPerSurvey}`),
        ].join(","),
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${survey.name.replace(/[^\w-]+/g, "_")}_access_codes.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="container mx-auto p-4">
      <h2 className="text-2xl font-bold mb-4">Survey Management</h2>

      {notification && (
        <Notification
          message={notification.message}
          type={notification.type}
          onClose={() => setNotification(null)}
        />
      )}

      {/* Real-time Search */}
      <div className="mb-8">
        <div className="max-w-xl mx-auto">
          <input
            className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
            type="text"
            placeholder="Search surveys by name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />

          {/* Search Results */}
          {searchTerm && (
            <div className="mt-2 bg-white rounded-lg shadow-lg">
              {isSearching ? (
                <div className="p-4 text-center text-gray-500">
                  Searching...
                </div>
              ) : searchResults.length > 0 ? (
                <ul className="divide-y divide-gray-200">
                  {searchResults.map((survey) => (
                    <li
                      key={survey.id}
                      onClick={() => handleSurveyClick(survey.id, survey.name)}
                      className="p-4 hover:bg-gray-50 cursor-pointer transition-colors duration-150"
                    >
                      <h4 className="font-medium text-gray-900">
                        {survey.name}
                      </h4>
                      <p className="text-sm text-gray-500">
                        Created:{" "}
                        {new Date(survey.createdAt).toLocaleDateString()}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="p-4 text-center text-gray-500">
                  No such survey available
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Create Survey Form */}

      <div className="bg-white shadow-lg rounded-lg px-8 pt-6 pb-8 mb-4">
        <h3 className="text-xl font-semibold mb-4">Create a New Survey</h3>
        <form onSubmit={handleCreateSurvey}>

          <div className="mb-4">
            <label
              className="block text-gray-700 text-sm font-bold mb-2"
              htmlFor="surveyName"
            >
              Survey Name
            </label>
            <div className="flex items-center">
              <input
                className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
                id="surveyName"
                type="text"
                value={newSurvey.name}
                onChange={(e) =>
                  setNewSurvey({ ...newSurvey, name: e.target.value })
                }
                required
              />
              <button
                type="button"
                onClick={() => setShowSurveyNameInfo(true)}
                className="ml-2 text-gray-500 hover:text-gray-700"
                aria-label="Information about Survey Name"
              >
                <InformationCircleIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="mb-4">
            <label className="block text-gray-700 text-sm font-bold mb-2">
              Task Sets
            </label>
            <div className="max-h-48 overflow-y-auto">
              {taskSets.map((set) => (
                <div key={set.id} className="flex items-center mb-2">
                  <input
                    type="checkbox"
                    id={`taskSet-${set.id}`}
                    value={set.id}
                    checked={newSurvey.taskSet_ids.includes(set.id)}
                    onChange={() => handleTaskSetChange(set.id)}
                    className="mr-2"
                  />
                  <label htmlFor={`taskSet-${set.id}`}>{set.name}</label>
                </div>
              ))}
            </div>
          </div>
          <div className="mb-4">
            <label
              htmlFor="classesDivideInto"
              className="block text-gray-700 text-sm font-bold mb-2"
            >
              Difficulty Classes
            </label>
            <p className="text-xs text-gray-500 mb-2">
              How many difficulty groups the ranking splits tasks into ({config.survey.minClasses}–
              {config.survey.maxClasses}). Default: {config.survey.defaultClasses}.
            </p>
            <input
              id="classesDivideInto"
              title="Number of difficulty classes used when ranking"
              placeholder="e.g., 3"
              aria-label="Difficulty classes"
              className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
              type="number"
              min={config.survey.minClasses}
              max={config.survey.maxClasses}
              value={newSurvey.classes || ""}
              onChange={(e) =>
                setNewSurvey({
                  ...newSurvey,
                  classes: parseInt(e.target.value, 10),
                })
              }
              required
            />
          </div>
          <div className="mb-4">
            <label
              htmlFor="pairPerSurvey"
              className="block text-gray-700 text-sm font-bold mb-2"
            >
              Pairs Per Participant
            </label>
            <p className="text-xs text-gray-500 mb-2">
              How many task pairs each participant compares. With n tasks at most n·(n−1)/2
              different pairs exist. Default: {config.survey.defaultPairsPerSurvey}.
            </p>
            <input
              id="pairPerSurvey"
              title="Number of task pairs each participant compares"
              placeholder="e.g., 20"
              aria-label="Pairs per participant"
              className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
              type="number"
              min={config.survey.minPairs}
              max={config.survey.maxPairs}
              value={newSurvey.pairPerSurvey || ""}
              onChange={(e) =>
                setNewSurvey({
                  ...newSurvey,
                  pairPerSurvey: parseInt(e.target.value, 10),
                })
              }
              required
            />
          </div>
          <p className="text-xs text-gray-500 mb-3">
            Every participant registered at this moment gets an access code for this survey
            {config.emailEnabled ? " and an invitation email." : ". Email is not configured, so share the codes from the survey details."}
          </p>
          <button
            className="bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
            type="submit"
            disabled={isCreating}
          >
            {isCreating ? "Creating..." : "Create Survey"}
          </button>
        </form>
      </div>

      {/* Survey Details Modal */}
      {selectedSurvey && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-11/12 md:w-4/5 lg:w-3/4 xl:w-2/3 shadow-lg rounded-md bg-white">
            {isLoadingDetails ? (
              <div className="flex items-center justify-center p-8">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-gray-900"></div>
              </div>
            ) : (
              <div className="mt-3">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="text-xl font-bold text-gray-900">{selectedSurvey.name}</h3>
                    <p className="text-sm text-gray-500">
                      {selectedSurvey.pairsPerSurvey} pairs per participant ·{" "}
                      {selectedSurvey.classes} difficulty classes
                    </p>
                  </div>
                  <button
                    onClick={() => setSelectedSurvey(null)}
                    className="text-gray-500 hover:text-gray-700"
                    aria-label="Close"
                    title="Close"
                  >
                    <svg
                      className="w-6 h-6"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>
                <div className="flex flex-col md:flex-row gap-6">
                  <div className="md:w-1/2">
                    <h4 className="font-medium text-gray-700 mb-2">
                      Task Sets:
                    </h4>
                    <ul className="space-y-2 bg-gray-50 p-4 rounded-lg max-h-96 overflow-y-auto">
                      {selectedSurvey.taskSetNames.map((name, index) => (
                        <li key={index} className="text-sm text-gray-600">
                          {name}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="md:w-1/2">
                    <h4 className="font-medium text-gray-700 mb-2">
                      Participant Statistics:
                    </h4>
                    <ParticipantStatsPieChart
                      stats={selectedSurvey.participantStats}
                    />
                    <div className="mt-4 grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-sm font-medium text-gray-500">
                          Total Participants:
                        </p>
                        <p className="text-lg font-semibold text-gray-700">
                          {selectedSurvey.participantStats.participantsCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-gray-500">
                          Not Started:
                        </p>
                        <p className="text-lg font-semibold text-gray-700">
                          {selectedSurvey.participantStats.notStarted}
                        </p>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-gray-500">
                          In Progress:
                        </p>
                        <p className="text-lg font-semibold text-gray-700">
                          {selectedSurvey.participantStats.inProgress}
                        </p>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-gray-500">
                          Finished:
                        </p>
                        <p className="text-lg font-semibold text-gray-700">
                          {selectedSurvey.participantStats.finished}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  {config.emailEnabled &&
                    selectedSurvey.participantStats.participantsCount !==
                      selectedSurvey.participantStats.finished && (
                      <button
                        onClick={() => {
                          if (isBusy) return;
                          setIsBusy(true);
                          handleSendReminder(selectedSurvey.id).finally(() => setIsBusy(false));
                        }}
                        disabled={isBusy}
                        className="bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
                      >
                        Send Reminder Emails
                      </button>
                    )}
                  <button
                    onClick={() => handleInviteNew(selectedSurvey.id, selectedSurvey.name)}
                    disabled={isBusy}
                    title="Give access codes to participants registered after this survey was created"
                    className="bg-indigo-500 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
                  >
                    Add New Participants
                  </button>
                  <button
                    onClick={() => loadSurveyParticipants(selectedSurvey.id)}
                    className="bg-gray-600 hover:bg-gray-800 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
                  >
                    Show Access Codes
                  </button>
                  <button
                    onClick={() => handleDeleteSurvey(selectedSurvey.id, selectedSurvey.name)}
                    disabled={isBusy}
                    className="bg-red-600 hover:bg-red-800 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
                  >
                    Delete Survey
                  </button>
                  {surveyParticipants && surveyParticipants.length > 0 && (
                    <button
                      onClick={() => downloadAccessCodes(selectedSurvey, surveyParticipants)}
                      className="bg-green-600 hover:bg-green-800 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
                    >
                      Download Access Codes (CSV)
                    </button>
                  )}
                </div>
                {surveyParticipants && (
                  <div className="mt-4 max-h-80 overflow-y-auto border rounded">
                    {surveyParticipants.length === 0 ? (
                      <p className="p-4 text-sm text-gray-500 text-center">
                        This survey has no participants yet. Register participants, then use "Add New Participants".
                      </p>
                    ) : (
                      <table className="min-w-full text-sm">
                        <thead className="bg-gray-50 sticky top-0">
                          <tr>
                            <th className="text-left p-2">Name</th>
                            <th className="text-left p-2">Email</th>
                            <th className="text-left p-2">Access code</th>
                            <th className="text-left p-2">Answered</th>
                          </tr>
                        </thead>
                        <tbody>
                          {surveyParticipants.map((p) => (
                            <tr key={p.accessCode} className="border-t">
                              <td className="p-2">{p.name}</td>
                              <td className="p-2">{p.email}</td>
                              <td className="p-2 font-mono text-xs">{p.accessCode}</td>
                              <td className="p-2">
                                {p.answered}/{selectedSurvey.pairsPerSurvey}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      <InfoPopup
        show={showInfo}
        onClose={() => setShowInfo(false)}
        content="To create a new survey, please provide a survey name and select at least one task set. The selected task sets will determine the tasks included in your survey."
      />
      <InfoPopup
        show={showSurveyNameInfo}
        onClose={() => setShowSurveyNameInfo(false)}
        content="Please provide a descriptive name for your survey. After entering the survey name, select at least one task set from the options below to include in your survey."
      />
    </div>
  );
}
