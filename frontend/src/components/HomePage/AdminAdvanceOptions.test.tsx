import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callsTo, jsonResponse, mockFetch, renderAt } from "../../test/utils";
import { FALLBACK_CONFIG, type AppConfig } from "../../utils/config";
import AdminAdvanceOptions from "./AdminAdvanceOptions";

const configState: { value: AppConfig } = { value: FALLBACK_CONFIG };
vi.mock("../../utils/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../utils/config")>();
  return { ...actual, useAppConfig: () => configState.value };
});

const withAlgorithms = (algorithms: string[], defaultAlgorithm = "bradley_terry_ranking.py"): AppConfig => ({
  ...FALLBACK_CONFIG,
  ranking: { defaultAlgorithm, algorithms },
});
const surveys = [{ id: "sv1", name: "Spring", classes: 5 }];

beforeEach(() => {
  configState.value = withAlgorithms(["bradley_terry_ranking.py", "elo_ratings.py", "custom.py"]);
});

describe("AdminAdvanceOptions (Rank Tasks)", () => {
  it("pre-selects the default algorithm and ranks all surveys", async () => {
    const fetchMock = mockFetch({
      "GET /surveys": surveys,
      "POST /tasks/rank": { algorithm: "bradley_terry_ranking.py", rankedTasks: 18, classes: 3, comparisons: 40 },
    });
    renderAt(<AdminAdvanceOptions />, "/home");
    expect(screen.getByRole("radio", { name: /Bradley–Terry/ })).toBeChecked();
    expect(screen.getByText("(default)")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "custom.py" })).toBeInTheDocument();
    expect(screen.getByText("Combines the answers of every survey.")).toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole("button", { name: "Rank Tasks" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Bradley–Terry ranked 18 task(s) into 3 difficulty classes from 40 answered pair(s).",
    );
    expect(callsTo(fetchMock, "POST", "/tasks/rank")[0].body).toEqual({ algorithm: "bradley_terry_ranking.py" });
  });

  it("ranks one survey with the chosen algorithm", async () => {
    const fetchMock = mockFetch({
      "GET /surveys": surveys,
      "POST /tasks/rank": { algorithm: "elo_ratings.py", rankedTasks: 6, classes: 5, comparisons: 9 },
    });
    renderAt(<AdminAdvanceOptions />, "/home");
    const user = userEvent.setup();
    await screen.findByRole("option", { name: "Spring (5 classes)" });
    await user.selectOptions(screen.getByLabelText("Survey data"), "sv1");
    expect(screen.getByText("Uses only this survey's answers and its 5 classes.")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Elo" }));
    await user.click(screen.getByRole("button", { name: "Rank Tasks" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Elo ranked 6 task(s)");
    expect(callsTo(fetchMock, "POST", "/tasks/rank")[0].body).toEqual({ algorithm: "elo_ratings.py", surveyId: "sv1" });
  });

  it("falls back to the first algorithm when the default is missing", () => {
    configState.value = withAlgorithms(["win_rate_ratings.py"], "gone.py");
    mockFetch({ "GET /surveys": [] });
    renderAt(<AdminAdvanceOptions />, "/home");
    expect(screen.getByRole("radio", { name: "Win rate" })).toBeChecked();
  });

  it("disables ranking when the server has no algorithms", () => {
    configState.value = withAlgorithms([]);
    mockFetch({ "GET /surveys": [] });
    renderAt(<AdminAdvanceOptions />, "/home");
    expect(screen.getByText("No ranking algorithms are available on the server.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rank Tasks" })).toBeDisabled();
  });

  it("shows ranking errors", async () => {
    mockFetch({ "GET /surveys": [], "POST /tasks/rank": jsonResponse({ message: "No answered pairs to rank" }, 400) });
    renderAt(<AdminAdvanceOptions />, "/home");
    await userEvent.setup().click(screen.getByRole("button", { name: "Rank Tasks" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No answered pairs to rank");
  });

  it("shows when the surveys cannot be loaded", async () => {
    mockFetch({ "GET /surveys": jsonResponse({ message: "DB offline" }, 500) });
    renderAt(<AdminAdvanceOptions />, "/home");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("DB offline"));
  });
});
