import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callsTo, jsonResponse, mockFetch, renderAt } from "../../test/utils";
import { FALLBACK_CONFIG, type AppConfig } from "../../utils/config";
import AdminSurveyManagement from "./AdminSurveyManagement";

// Control the server config each test sees.
const configState: { value: AppConfig } = { value: FALLBACK_CONFIG };
vi.mock("../../utils/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../utils/config")>();
  return { ...actual, useAppConfig: () => configState.value };
});

const SERVER_CONFIG: AppConfig = {
  ...FALLBACK_CONFIG,
  survey: { ...FALLBACK_CONFIG.survey, defaultClasses: 4, defaultPairsPerSurvey: 12 },
  ranking: { defaultAlgorithm: "elo_ratings.py", algorithms: ["elo_ratings.py"] },
  emailEnabled: true,
};

const sets = [
  { id: "s1", name: "Loops" },
  { id: "s2", name: "Strings" },
];
const survey = { id: "sv1", name: "Spring", createdAt: "2026-03-01T00:00:00Z", taskSet_ids: ["s1"] };
const stats = {
  taskSetNames: ["Loops"],
  classes: 3,
  pairsPerSurvey: 10,
  participantStats: { notStarted: 1, inProgress: 1, finished: 1, participantsCount: 3 },
};
const codes = [
  { name: "Pat", email: "p@example.com", accessCode: "CODE1", answered: 4 },
  { name: "=cmd", email: "q@example.com", accessCode: "CODE2", answered: 10 },
];

beforeEach(() => {
  configState.value = SERVER_CONFIG;
});

const renderPage = () => renderAt(<AdminSurveyManagement />, "/home");

/** Searches for "Spring" and opens its details. */
async function openSurvey(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByPlaceholderText("Search surveys by name..."), "Spring");
  await user.click(await screen.findByRole("heading", { name: "Spring", level: 4 }));
  return screen.findByRole("heading", { name: "Spring", level: 3 });
}

describe("AdminSurveyManagement: create", () => {
  it("uses the server defaults and creates a survey", async () => {
    const fetchMock = mockFetch({
      "GET /tasks/sets": sets,
      "POST /surveys": { invitedParticipants: 5, emailsSent: false },
    });
    renderPage();
    const user = userEvent.setup();
    expect(screen.getByLabelText("Difficulty classes")).toHaveValue(4);
    expect(screen.getByLabelText("Pairs per participant")).toHaveValue(12);

    await user.type(screen.getByLabelText("Survey Name"), "Autumn");
    await user.click(await screen.findByLabelText("Strings"));
    await user.clear(screen.getByLabelText("Pairs per participant"));
    await user.type(screen.getByLabelText("Pairs per participant"), "8");
    await user.click(screen.getByRole("button", { name: "Create Survey" }));

    expect(await screen.findByText(/Survey created for 5 participant\(s\)\. Email is off/)).toBeInTheDocument();
    expect(callsTo(fetchMock, "POST", "/surveys")[0].body).toEqual({
      name: "Autumn",
      taskSet_ids: ["s2"],
      classes: 4,
      pairPerSurvey: 8,
    });
    expect(screen.getByLabelText("Survey Name")).toHaveValue("");
  });

  it("asks for at least one task set", async () => {
    const fetchMock = mockFetch({ "GET /tasks/sets": sets });
    renderPage();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Survey Name"), "Autumn");
    await user.click(screen.getByRole("button", { name: "Create Survey" }));
    expect(await screen.findByText("Please select at least one task set.")).toBeInTheDocument();
    expect(callsTo(fetchMock, "POST", "/surveys")).toHaveLength(0);
  });

  it("toggles task sets on and off", async () => {
    mockFetch({ "GET /tasks/sets": sets });
    renderPage();
    const user = userEvent.setup();
    const box = await screen.findByLabelText("Loops");
    await user.click(box);
    expect(box).toBeChecked();
    await user.click(box);
    expect(box).not.toBeChecked();
  });

  it("shows the API error", async () => {
    mockFetch({
      "GET /tasks/sets": sets,
      "POST /surveys": jsonResponse({ message: "Not enough tasks for 12 pairs" }, 400),
    });
    renderPage();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Survey Name"), "Autumn");
    await user.click(await screen.findByLabelText("Loops"));
    await user.click(screen.getByRole("button", { name: "Create Survey" }));
    expect(await screen.findByText("Not enough tasks for 12 pairs")).toBeInTheDocument();
  });

  it("reports when task sets cannot be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetch({ "GET /tasks/sets": jsonResponse({ message: "DB offline" }, 500) });
    renderPage();
    expect(await screen.findByText("DB offline")).toBeInTheDocument();
  });

  it("shows the survey name help", async () => {
    mockFetch({ "GET /tasks/sets": sets });
    renderPage();
    const user = userEvent.setup();
    await screen.findByLabelText("Loops"); // let the initial load settle first
    await user.click(screen.getByRole("button", { name: "Information about Survey Name" }));
    expect(screen.getByText("Survey Name Information")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByText("Survey Name Information")).not.toBeInTheDocument());
  });
});

describe("AdminSurveyManagement: search and details", () => {
  it("searches by name and shows the details", async () => {
    const fetchMock = mockFetch({ "GET /tasks/sets": sets, "GET /surveys": [survey], "GET /surveys/sv1/stats": stats });
    renderPage();
    const user = userEvent.setup();
    await openSurvey(user);
    expect(callsTo(fetchMock, "GET", "/surveys").at(-1)!.url).toContain("?name=Spring");
    expect(screen.getByText("10 pairs per participant · 3 difficulty classes")).toBeInTheDocument();
    expect(screen.getByText("Loops", { selector: "li" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("heading", { name: "Spring", level: 3 })).not.toBeInTheDocument();
  });

  it("says when nothing matches", async () => {
    mockFetch({ "GET /tasks/sets": sets, "GET /surveys": [] });
    renderPage();
    await userEvent.setup().type(screen.getByPlaceholderText("Search surveys by name..."), "zzz");
    expect(await screen.findByText("No such survey available")).toBeInTheDocument();
  });

  it("reports a failed search and failed details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetch({ "GET /tasks/sets": sets, "GET /surveys": jsonResponse({ message: "Search failed" }, 500) });
    renderPage();
    await userEvent.setup().type(screen.getByPlaceholderText("Search surveys by name..."), "x");
    expect(await screen.findByText("Search failed")).toBeInTheDocument();
  });

  it("reports when the details cannot be loaded", async () => {
    mockFetch({
      "GET /tasks/sets": sets,
      "GET /surveys": [survey],
      "GET /surveys/sv1/stats": jsonResponse({ message: "Survey not found" }, 404),
    });
    renderPage();
    const user = userEvent.setup();
    await user.type(screen.getByPlaceholderText("Search surveys by name..."), "Spring");
    await user.click(await screen.findByRole("heading", { name: "Spring", level: 4 }));
    expect(await screen.findByText("Survey not found")).toBeInTheDocument();
  });
});

describe("AdminSurveyManagement: survey actions", () => {
  const api = (extra: Record<string, unknown> = {}) =>
    mockFetch({
      "GET /tasks/sets": sets,
      "GET /surveys": [survey],
      "GET /surveys/sv1/stats": stats,
      ...extra,
    });

  it("sends reminders when email is on", async () => {
    const fetchMock = api({ "POST /surveys/sv1/reminders": { sent: 2, failed: 0 } });
    renderPage();
    const user = userEvent.setup();
    await openSurvey(user);
    await user.click(screen.getByRole("button", { name: "Send Reminder Emails" }));
    expect(await screen.findByText("Reminders sent: 2")).toBeInTheDocument();
    expect(callsTo(fetchMock, "POST", "/surveys/sv1/reminders")).toHaveLength(1);
  });

  it("reports failed reminders", async () => {
    api({ "POST /surveys/sv1/reminders": { sent: 1, failed: 1 } });
    renderPage();
    const user = userEvent.setup();
    await openSurvey(user);
    await user.click(screen.getByRole("button", { name: "Send Reminder Emails" }));
    expect(await screen.findByText("Reminders sent: 1, failed: 1")).toBeInTheDocument();
  });

  it("hides reminders when email is off", async () => {
    configState.value = { ...SERVER_CONFIG, emailEnabled: false };
    api();
    renderPage();
    await openSurvey(userEvent.setup());
    expect(screen.queryByRole("button", { name: "Send Reminder Emails" })).not.toBeInTheDocument();
  });

  it("invites participants registered later and reloads the stats", async () => {
    const fetchMock = api({ "POST /surveys/sv1/participants": { invitedParticipants: 2, emailsSent: true } });
    renderPage();
    const user = userEvent.setup();
    await openSurvey(user);
    await user.click(screen.getByRole("button", { name: "Add New Participants" }));
    expect(await screen.findByText("Added 2 new participant(s). Invitations are being emailed.")).toBeInTheDocument();
    await waitFor(() => expect(callsTo(fetchMock, "GET", "/surveys/sv1/stats")).toHaveLength(2));
  });

  it("says when everyone already has a code", async () => {
    api({ "POST /surveys/sv1/participants": { invitedParticipants: 0, emailsSent: false } });
    renderPage();
    const user = userEvent.setup();
    await openSurvey(user);
    await user.click(screen.getByRole("button", { name: "Add New Participants" }));
    expect(await screen.findByText(/already has an access code/)).toBeInTheDocument();
  });

  it("shows the access codes and downloads them as a safe CSV", async () => {
    api({ "GET /surveys/sv1/participants": codes });
    let blob: Blob | undefined;
    URL.createObjectURL = vi.fn((b: Blob) => {
      blob = b;
      return "blob:x";
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderPage();
    const user = userEvent.setup();
    await openSurvey(user);
    await user.click(screen.getByRole("button", { name: "Show Access Codes" }));
    const table = await screen.findByRole("table");
    expect(within(table).getByText("CODE1")).toBeInTheDocument();
    expect(within(table).getByText("4/10")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Download Access Codes (CSV)" }));
    expect(click).toHaveBeenCalled();
    // jsdom's Blob has no text(); read it the FileReader way.
    const csv = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob!);
    });
    const lines = csv.split("\n");
    expect(lines[0]).toBe("name,email,access_code,survey_link,answered_pairs");
    expect(lines[1]).toBe(`"Pat","p@example.com","CODE1","${window.location.origin}/survey?code=CODE1","4/10"`);
    // A leading "=" is escaped so spreadsheets do not run it as a formula.
    expect(lines[2].startsWith(`"'=cmd"`)).toBe(true);
  });

  it("explains an empty access code list", async () => {
    api({ "GET /surveys/sv1/participants": [] });
    renderPage();
    const user = userEvent.setup();
    await openSurvey(user);
    await user.click(screen.getByRole("button", { name: "Show Access Codes" }));
    expect(await screen.findByText(/This survey has no participants yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Download Access Codes/ })).not.toBeInTheDocument();
  });

  it("deletes a survey after confirmation", async () => {
    const fetchMock = api({ "DELETE /surveys/sv1": { deleted: true } });
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    renderPage();
    const user = userEvent.setup();
    await openSurvey(user);
    await user.click(screen.getByRole("button", { name: "Delete Survey" }));
    expect(await screen.findByText('Survey "Spring" deleted.')).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("This cannot be undone"));
    expect(callsTo(fetchMock, "DELETE", "/surveys/sv1")).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: "Spring", level: 3 })).not.toBeInTheDocument();
  });

  it("keeps the survey when deletion is cancelled or refused", async () => {
    const fetchMock = api({ "DELETE /surveys/sv1": jsonResponse({ message: "Survey has answers" }, 409) });
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal("confirm", confirm);
    renderPage();
    const user = userEvent.setup();
    await openSurvey(user);
    await user.click(screen.getByRole("button", { name: "Delete Survey" }));
    expect(callsTo(fetchMock, "DELETE", "/surveys/sv1")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Delete Survey" }));
    expect(await screen.findByText("Survey has answers")).toBeInTheDocument();
  });

  it("hides the notification after a few seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockFetch({ "GET /tasks/sets": sets });
      renderPage();
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await user.type(screen.getByLabelText("Survey Name"), "A");
      await user.click(screen.getByRole("button", { name: "Create Survey" }));
      expect(screen.getByText("Please select at least one task set.")).toBeInTheDocument();
      vi.advanceTimersByTime(3100);
      await waitFor(() => expect(screen.queryByText("Please select at least one task set.")).not.toBeInTheDocument());
    } finally {
      vi.useRealTimers();
    }
  });
});
