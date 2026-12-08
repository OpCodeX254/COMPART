import React, { useState, useEffect } from "react";
import { apiBaseUrl, authHeaders, readError } from "../../utils/authUtil";
import { useSubmitGuard } from "../../utils/useSubmitGuard";

const DIFFICULTY_LABELS = ["Easy", "Medium", "Hard"];

const EMPTY_TASK = { taskSet_id: "", description: "", solution: "", initial_score: 0 };
import { InformationCircleIcon } from "@heroicons/react/24/solid";

interface Task {
  id: string;
  description: string;
  solution: string;
  initial_score: number;
  ranked_score: number | null;
}

interface TaskSet {
  id: string;
  name: string;
}

const InfoPopup = ({
  show,
  onClose,
  title,
  content,
}: {
  show: boolean;
  onClose: () => void;
  title: string;
  content: string | JSX.Element;
}) => {
  if (!show) return null;
  return (
    <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
      <div className="relative top-20 mx-auto p-5 border w-96 shadow-lg rounded-md bg-white">
        <div className="mt-3 text-center">
          <h3 className="text-lg leading-6 font-medium text-gray-900">
            {title}
          </h3>
          <div className="mt-2 px-7 py-3">
            {typeof content === "string" ? (
              <p className="text-sm text-gray-500">{content}</p>
            ) : (
              content
            )}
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

export default function AdminManageTasks() {
  const { guard, isBusy } = useSubmitGuard();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskSets, setTaskSets] = useState<TaskSet[]>([]);
  const [showTasks, setShowTasks] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedTaskSetId, setSelectedTaskSetId] = useState<string>("");
  const [showInfo, setShowInfo] = useState<string | null>(null);

  const [newTask, setNewTask] = useState(EMPTY_TASK);
  const [fileInputKey, setFileInputKey] = useState(0);

  const [newTaskSet, setNewTaskSet] = useState({
    name: "",
  });

  useEffect(() => {
    fetchTaskSets();
  }, []);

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
      alert(error instanceof Error ? error.message : "Could not load the data");
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    // An empty task set means "no set"; the API expects the field to be absent.
    const { taskSet_id, ...rest } = newTask;
    const taskData = taskSet_id ? { ...rest, taskSet_id } : rest;
    try {
      const response = await fetch(`${apiBaseUrl}/tasks`, {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify(taskData),
      });
      if (!response.ok) throw new Error(await readError(response, "Failed to create task"));
      alert("Task created successfully");
      setNewTask(EMPTY_TASK);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Failed to create task");
    }
  };

  const handleCreateTaskSet = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const response = await fetch(`${apiBaseUrl}/tasks/set`, {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify(newTaskSet),
      });
      if (!response.ok) throw new Error(await readError(response, "Failed to create task set"));
      alert("Task set created successfully");
      setNewTaskSet({ name: "" });
      fetchTaskSets();
    } catch (error) {
      alert(error instanceof Error ? error.message : "Failed to create task set");
    }
  };

  const handleShowTasks = async () => {
    try {
      const response = await fetch(`${apiBaseUrl}/tasks`, {
        headers: authHeaders(),
      });
      if (!response.ok) throw new Error(await readError(response, "Could not load the data"));
      if (response.ok) {
        const data = await response.json();
        setTasks(data);
        setShowTasks(true);
      }
    } catch (error) {
      console.error("Error fetching tasks:", error);
      alert(error instanceof Error ? error.message : "Could not load the data");
    }
  };

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !selectedTaskSetId) return;

    const formData = new FormData();
    formData.append("file", selectedFile);

    try {
      const response = await fetch(
        `${apiBaseUrl}/tasks/set/${selectedTaskSetId}/upload`,
        {
          method: "POST",
          headers: authHeaders(),
          body: formData,
        },
      );
      if (!response.ok) throw new Error(await readError(response, "Failed to upload CSV"));
      const result: { created: number; skipped: { row: number; reason: string }[] } =
        await response.json();
      const skippedText = result.skipped.length
        ? `\n${result.skipped.length} row(s) skipped:\n` +
          result.skipped
            .slice(0, 10)
            .map((s) => `  row ${s.row}: ${s.reason}`)
            .join("\n")
        : "";
      alert(`${result.created} task(s) imported.${skippedText}`);
      setSelectedFile(null);
      setSelectedTaskSetId("");
      setFileInputKey((k) => k + 1);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Failed to upload CSV");
    }
  };

  return (
    <div className="container mx-auto p-4">
      <h1 className="text-2xl font-bold mb-4">Manage Task</h1>

      {/* Create Task Form */}
      <div className="bg-white shadow-lg rounded-lg px-8 pt-6 pb-8 mb-4">
        <h2 className="text-xl font-semibold mb-4">Create a New Task</h2>
        <form onSubmit={guard(handleCreateTask)}>
          <div className="mb-4">
            <label
              className="block text-gray-700 text-sm font-bold mb-2"
              htmlFor="taskSetSelect"
            >
              Select Task Set
            </label>
            <div className="flex items-center">
              <select
                className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
                id="taskSetSelect"
                value={newTask.taskSet_id}
                onChange={(e) =>
                  setNewTask({
                    ...newTask,
                    taskSet_id: e.target.value,
                  })
                }
                required
              >
                <option value="">Select a Task Set</option>
                {taskSets.map((set) => (
                  <option key={set.id} value={set.id}>
                    {set.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowInfo("taskSet")}
                className="ml-2 text-gray-500 hover:text-gray-700"
                aria-label="Information about Task Set"
              >
                <InformationCircleIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="mb-4">
            <label
              className="block text-gray-700 text-sm font-bold mb-2"
              htmlFor="description"
            >
              Task Description
            </label>
            <div className="flex items-start">
              <textarea
                className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
                id="description"
                value={newTask.description}
                onChange={(e) =>
                  setNewTask({ ...newTask, description: e.target.value })
                }
                required
              />
              <button
                type="button"
                onClick={() => setShowInfo("description")}
                className="ml-2 mt-1 text-gray-500 hover:text-gray-700"
                aria-label="Information about Description"
              >
                <InformationCircleIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="mb-4">
            <label
              className="block text-gray-700 text-sm font-bold mb-2"
              htmlFor="solution"
            >
              Solution
            </label>
            <div className="flex items-start">
              <textarea
                className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
                id="solution"
                value={newTask.solution}
                onChange={(e) =>
                  setNewTask({ ...newTask, solution: e.target.value })
                }
                required
              />
              <button
                type="button"
                onClick={() => setShowInfo("solution")}
                className="ml-2 mt-1 text-gray-500 hover:text-gray-700"
                aria-label="Information about Solution"
              >
                <InformationCircleIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="mb-4">
            <label
              className="block text-gray-700 text-sm font-bold mb-2"
              htmlFor="initial_score"
            >
              Initial Score
            </label>
            <div className="flex items-center">
              <select
                className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
                id="initial_score"
                value={newTask.initial_score}
                onChange={(e) =>
                  setNewTask({
                    ...newTask,
                    initial_score: Number(e.target.value),
                  })
                }
                required
              >
                {DIFFICULTY_LABELS.map((label, value) => (
                  <option key={value} value={value}>
                    {label} ({value})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowInfo("initial_score")}
                className="ml-2 text-gray-500 hover:text-gray-700"
                aria-label="Information about Initial Score"
              >
                <InformationCircleIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
          <button
            className="bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
            type="submit"
            disabled={isBusy}
          >
            Create Task
          </button>
        </form>
      </div>

      {/* Create Problem Set Form */}
      <div className="bg-white shadow-lg rounded-lg px-8 pt-6 pb-8 mb-4">
        <h2 className="text-xl font-semibold mb-4">Create A Task Set</h2>
        <form onSubmit={guard(handleCreateTaskSet)}>
          <div className="mb-4">
            <label
              className="block text-gray-700 text-sm font-bold mb-2"
              htmlFor="name"
            >
              Name
            </label>
            <div className="flex items-center">
              <input
                className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
                id="name"
                type="text"
                value={newTaskSet.name}
                onChange={(e) =>
                  setNewTaskSet({ ...newTaskSet, name: e.target.value })
                }
                required
              />
              <button
                type="button"
                onClick={() => setShowInfo("taskSetName")}
                className="ml-2 text-gray-500 hover:text-gray-700"
                aria-label="Information about Task Set Name"
              >
                <InformationCircleIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
          <button
            className="bg-green-500 hover:bg-green-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
            type="submit"
            disabled={isBusy}
          >
            Create Task Set
          </button>
        </form>
      </div>

      {/* CSV Upload Form */}
      <div className="bg-white shadow-lg rounded-lg px-8 pt-6 pb-8 mb-4">
        <h2 className="text-xl font-semibold mb-4">
          Upload CSV for Task Set
        </h2>
        <form onSubmit={guard(handleFileUpload)}>
          <div className="mb-4">
            <label
              className="block text-gray-700 text-sm font-bold mb-2"
              htmlFor="uploadTaskSetSelect"
            >
              Select Task Set
            </label>
            <div className="flex items-center">
              <select
                className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
                id="uploadTaskSetSelect"
                value={selectedTaskSetId}
                onChange={(e) => setSelectedTaskSetId(e.target.value)}
                required
              >
                <option value="">Select a Task Set</option>
                {taskSets.map((set) => (
                  <option key={set.id} value={set.id}>
                    {set.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowInfo("csvTaskSet")}
                className="ml-2 text-gray-500 hover:text-gray-700"
                aria-label="Information about CSV Task Set"
              >
                <InformationCircleIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="mb-4">
            <label
              className="block text-gray-700 text-sm font-bold mb-2"
              htmlFor="csvFile"
            >
              CSV File
            </label>
            <div className="flex items-center">
              <input
                className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
                key={fileInputKey}
                id="csvFile"
                type="file"
                accept=".csv"
                onChange={(e) =>
                  setSelectedFile(e.target.files ? e.target.files[0] : null)
                }
                required
              />
              <button
                type="button"
                onClick={() => setShowInfo("csvFile")}
                className="ml-2 text-gray-500 hover:text-gray-700"
                aria-label="Information about CSV File"
              >
                <InformationCircleIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
          <button
            className="bg-purple-500 hover:bg-purple-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
            type="submit"
            disabled={isBusy}
          >
            Upload CSV
          </button>
        </form>
      </div>

      {/* Show All Tasks Button */}
      <button
        className="bg-yellow-500 hover:bg-yellow-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
        onClick={handleShowTasks}
      >
        Show All Tasks
      </button>

      {/* Tasks List Modal */}
      {showTasks && (
        <div
          className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full"
          id="my-modal"
        >
          <div className="relative top-20 mx-auto p-5 border w-11/12 md:w-3/5 shadow-lg rounded-md bg-white">
            <div className="mt-3 text-center">
              <h3 className="text-lg leading-6 font-medium text-gray-900">
                All Tasks
              </h3>
              <div className="mt-2 px-7 py-3">
                <ul className="space-y-4">
                  {tasks.map((task) => (
                    <li key={task.id} className="text-left border-b pb-4">
                      <h4 className="font-bold">{task.description}</h4>
                      <pre className="mt-2 bg-gray-100 p-2 rounded text-sm overflow-x-auto">
                        {task.solution}
                      </pre>
                      <p className="mt-2">
                        Initial difficulty: {DIFFICULTY_LABELS[task.initial_score] ?? task.initial_score}
                        {" · "}Ranked difficulty class:{" "}
                        {task.ranked_score === null ? "not ranked yet" : task.ranked_score}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="items-center px-4 py-3">
              <button
                id="ok-btn"
                className="px-4 py-2 bg-blue-500 text-white text-base font-medium rounded-md w-full shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-300"
                onClick={() => setShowTasks(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Info Popups */}
      <InfoPopup
        show={showInfo === "taskSet"}
        onClose={() => setShowInfo(null)}
        title="Task Set Information"
        content="Select the task set to which this task will belong."
      />
      <InfoPopup
        show={showInfo === "description"}
        onClose={() => setShowInfo(null)}
        title="Task Description Information"
        content="Enter a clear and concise description of the task."
      />
      <InfoPopup
        show={showInfo === "solution"}
        onClose={() => setShowInfo(null)}
        title="Solution Code Information"
        content="Provide the solution for the task."
      />
      <InfoPopup
        show={showInfo === "initial_score"}
        onClose={() => setShowInfo(null)}
        title="Initial Score Information"
        content="Select the initial difficulty level of the task."
      />
      <InfoPopup
        show={showInfo === "taskSetName"}
        onClose={() => setShowInfo(null)}
        title="Task Set Name Information"
        content="Enter a unique name for the new task set."
      />
      <InfoPopup
        show={showInfo === "csvTaskSet"}
        onClose={() => setShowInfo(null)}
        title="CSV Task Set Information"
        content="Select the task set to which the CSV data will be added."
      />
      <InfoPopup
        show={showInfo === "csvFile"}
        onClose={() => setShowInfo(null)}
        title="CSV File Information"
        content={
          <div>
            <p>
              Upload a CSV file containing task information. The file should
              have columns for description, solution, and initial_score.
            </p>
            <button
              onClick={() => {
                const csvContent =
                  "description,solution,initial_score\n" +
                  '"Write a program that adds two numbers.","a = int(input())\nb = int(input())\nprint(a + b)",0\n';
                const blob = new Blob([csvContent], {
                  type: "text/csv;charset=utf-8;",
                });
                const link = document.createElement("a");
                if (link.download !== undefined) {
                  const url = URL.createObjectURL(blob);
                  link.setAttribute("href", url);
                  link.setAttribute("download", "task_template.csv");
                  link.style.visibility = "hidden";
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                }
              }}
              className="mt-2 text-blue-600 hover:text-blue-800"
            >
              Download CSV Template
            </button>
          </div>
        }
      />
    </div>
  );
}
