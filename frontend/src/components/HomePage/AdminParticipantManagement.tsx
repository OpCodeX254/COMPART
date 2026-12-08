import React, { useState } from "react";
import { apiBaseUrl, authHeaders, readError } from "../../utils/authUtil";
import { useSubmitGuard } from "../../utils/useSubmitGuard";
import { InformationCircleIcon } from "@heroicons/react/24/solid";

interface Participant {
  id: string;
  email: string;
  name: string;
  designation: string;
  location: string;
  institution: string;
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
          <div className="mt-2 px-7 py-3">{content}</div>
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

const InputWithInfo = ({
  label,
  id,
  type,
  value,
  onChange,
  onInfoClick,
}: {
  label: string;
  id: string;
  type: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onInfoClick: () => void;
}) => (
  <div className="mb-4">
    <label
      className="block text-gray-700 text-sm font-bold mb-2"
      htmlFor={id}
    >
      {label}
    </label>
    <div className="flex items-center">
      <input
        className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
        id={id}
        type={type}
        value={value}
        onChange={onChange}
        required
      />
      <button
        type="button"
        onClick={onInfoClick}
        className="ml-2 text-gray-500 hover:text-gray-700"
        aria-label={`Information about ${label}`}
      >
        <InformationCircleIcon className="h-5 w-5" />
      </button>
    </div>
  </div>
);

export default function AdminParticipantManagement() {
  const { guard, isBusy } = useSubmitGuard();
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [showParticipants, setShowParticipants] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [showInfo, setShowInfo] = useState<string | null>(null);

  const [newParticipant, setNewParticipant] = useState({
    email: "",
    name: "",
    designation: "",
    location: "",
    institution: "",
  });

  const handleInputChange = (field: keyof typeof newParticipant) => (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setNewParticipant((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleCreateParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const response = await fetch(`${apiBaseUrl}/participants`, {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify(newParticipant),
      });
      if (!response.ok) throw new Error(await readError(response, "Failed to create participant"));
      alert("Participant created successfully");
      setNewParticipant({
        email: "",
        name: "",
        designation: "",
        location: "",
        institution: "",
      });
    } catch (error) {
      alert(error instanceof Error ? error.message : "Failed to create participant");
    }
  };

  const handleShowParticipants = async () => {
    try {
      const response = await fetch(`${apiBaseUrl}/participants`, {
        headers: authHeaders(),
      });
      if (!response.ok) throw new Error(await readError(response, "Could not load the data"));
      if (response.ok) {
        const data = await response.json();
        setParticipants(data);
        setShowParticipants(true);
      }
    } catch (error) {
      console.error("Error fetching participants:", error);
      alert(error instanceof Error ? error.message : "Could not load the data");
    }
  };

  const handleBulkUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;

    const formData = new FormData();
    formData.append("file", selectedFile);

    try {
      const response = await fetch(`${apiBaseUrl}/participants/bulk-create`, {
        method: "POST",
        headers: authHeaders(),
        body: formData,
      });
      if (!response.ok) throw new Error(await readError(response, "Failed to upload participants"));
      const result: { created: number; skipped: { row: number; reason: string }[] } =
        await response.json();
      const skippedText = result.skipped.length
        ? `\n${result.skipped.length} row(s) skipped:\n` +
          result.skipped
            .slice(0, 10)
            .map((s) => `  row ${s.row}: ${s.reason}`)
            .join("\n")
        : "";
      alert(`${result.created} participant(s) imported.${skippedText}`);
      setSelectedFile(null);
      setFileInputKey((k) => k + 1);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Failed to upload participants");
    }
  };

  return (
    <div className="container mx-auto p-4">
      <h2 className="text-2xl font-bold mb-4">Participant Management</h2>

      {/* Create Participant Form */}
      <div className="bg-white shadow-lg rounded-lg px-8 pt-6 pb-8 mb-4">
        <h3 className="text-xl font-semibold mb-4">Create New Participant</h3>
        <form onSubmit={guard(handleCreateParticipant)}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <InputWithInfo
              label="Email"
              id="email"
              type="email"
              value={newParticipant.email}
              onChange={handleInputChange("email")}
              onInfoClick={() => setShowInfo("email")}
            />
            <InputWithInfo
              label="Name"
              id="name"
              type="text"
              value={newParticipant.name}
              onChange={handleInputChange("name")}
              onInfoClick={() => setShowInfo("name")}
            />
            <InputWithInfo
              label="Designation"
              id="designation"
              type="text"
              value={newParticipant.designation}
              onChange={handleInputChange("designation")}
              onInfoClick={() => setShowInfo("designation")}
            />
            <InputWithInfo
              label="Location"
              id="location"
              type="text"
              value={newParticipant.location}
              onChange={handleInputChange("location")}
              onInfoClick={() => setShowInfo("location")}
            />
            <InputWithInfo
              label="Institution"
              id="institution"
              type="text"
              value={newParticipant.institution}
              onChange={handleInputChange("institution")}
              onInfoClick={() => setShowInfo("institution")}
            />
          </div>
          <button
            className="bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
            type="submit"
            disabled={isBusy}
          >
            Create Participant
          </button>
        </form>
      </div>

      {/* Info Popups for Form Fields */}
      <InfoPopup
        show={showInfo === "email"}
        onClose={() => setShowInfo(null)}
        title="Email Information"
        content="Enter the participant's email address. This will be used for communication and login purposes."
      />
      <InfoPopup
        show={showInfo === "name"}
        onClose={() => setShowInfo(null)}
        title="Name Information"
        content="Enter the full name of the participant."
      />
      <InfoPopup
        show={showInfo === "designation"}
        onClose={() => setShowInfo(null)}
        title="Designation Information"
        content="Enter the participant's job title or role."
      />
      <InfoPopup
        show={showInfo === "location"}
        onClose={() => setShowInfo(null)}
        title="Location Information"
        content="Enter the participant's location (e.g., city, country)."
      />
      <InfoPopup
        show={showInfo === "institution"}
        onClose={() => setShowInfo(null)}
        title="Institution Information"
        content="Enter the name of the institution or organization the participant is affiliated with."
      />

      {/* Bulk Upload Form */}
      <div className="bg-white shadow-lg rounded-lg px-8 pt-6 pb-8 mb-4">
        <h3 className="text-xl font-semibold mb-4">Bulk Upload Participants</h3>
        <form onSubmit={guard(handleBulkUpload)}>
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
                aria-label="Information about CSV file upload"
              >
                <InformationCircleIcon className="h-5 w-5" />
              </button>
            </div>
            <InfoPopup
              show={showInfo === "csvFile"}
              onClose={() => setShowInfo(null)}
              title="CSV File Upload Information"
              content={
                <div>
                  <p>
                    Upload a CSV file containing participant information. The
                    file should have columns for email, name, designation,
                    location, and institution.
                  </p>
                  <button
                    onClick={() => {
                      const csvContent =
                        "email,name,designation,location,institution\n";
                      const blob = new Blob([csvContent], {
                        type: "text/csv;charset=utf-8;",
                      });
                      const link = document.createElement("a");
                      if (link.download !== undefined) {
                        const url = URL.createObjectURL(blob);
                        link.setAttribute("href", url);
                        link.setAttribute(
                          "download",
                          "participant_template.csv",
                        );
                        link.style.visibility = "hidden";
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                      }
                    }}
                    className="mt-2 text-blue-600 hover:text-blue-800"
                  >
                    Download CSV template
                  </button>
                </div>
              }
            />
          </div>
          <button
            className="bg-green-500 hover:bg-green-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
            type="submit"
            disabled={isBusy}
          >
            Upload CSV
          </button>
        </form>
      </div>

      {/* Show All Participants Button */}
      <button
        className="bg-purple-500 hover:bg-purple-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
        onClick={handleShowParticipants}
      >
        Show All Participants
      </button>

      {/* Participants List Modal */}
      {showParticipants && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full">
          <div className="relative top-20 mx-auto p-5 border w-11/12 md:w-3/5 shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <h3 className="text-lg font-medium text-gray-900 mb-4">
                All Participants
              </h3>
              <div className="mt-2 px-7 py-3">
                <div className="grid gap-4">
                  {participants.map((participant) => (
                    <div key={participant.id} className="border-b pb-4">
                      <h4 className="font-bold">{participant.name}</h4>
                      <p className="text-sm text-gray-600">
                        Email: {participant.email}
                      </p>
                      <p className="text-sm text-gray-600">
                        Designation: {participant.designation}
                      </p>
                      <p className="text-sm  text-gray-600">
                        Location: {participant.location}
                      </p>
                      <p className="text-sm text-gray-600">
                        Institution: {participant.institution}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="items-center px-4 py-3">
              <button
                className="px-4 py-2 bg-blue-500 text-white text-base font-medium rounded-md w-full shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-300"
                onClick={() => setShowParticipants(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
