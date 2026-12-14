import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callsTo, jsonResponse, mockFetch, renderAt } from "../../test/utils";
import { SURVEY_SESSION_KEY } from "../Survey/Survey";
import TaskComparison from "./TaskComparison";

const task = (id: string) => ({ id, description: `Task ${id} text`, solution: `solve(${id})` });
const pair = (id: string, a: string, b: string, answer: string | null = null) => ({
  id,
  difficult_task_id: answer,
  task_1: task(a),
  task_2: task(b),
});
const session = { key: "KEY1", email: "p@example.com" };
const survey = {
  surveyName: "Spring survey",
  total: 3,
  answered: 1,
  pairs: [pair("p1", "a", "b", "a"), pair("p2", "c", "d"), pair("p3", "e", "f")],
};

describe("TaskComparison", () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
  });

  it("shows the first unanswered pair and the progress", () => {
    mockFetch({});
    renderAt(<TaskComparison />, "/survey-comparison", { session, survey });
    expect(screen.getByRole("heading", { name: "Spring survey" })).toBeInTheDocument();
    expect(screen.getByText("Pair 2 of 3")).toBeInTheDocument();
    expect(screen.getByText("33% done")).toBeInTheDocument();
    expect(screen.getByText("Task c text")).toBeInTheDocument();
    expect(screen.getByText("solve(d)")).toBeInTheDocument();
  });

  it("saves the chosen task and moves to the next pair, then finishes", async () => {
    const fetchMock = mockFetch({
      "POST /surveys/update-difficulty": (init?: RequestInit) => ({
        answered: JSON.parse(String(init?.body)).pairId === "p2" ? 2 : 3,
      }),
    });
    renderAt(<TaskComparison />, "/survey-comparison", { session, survey });
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /Task B/ }));
    expect(await screen.findByText("Task e text")).toBeInTheDocument();
    expect(screen.getByText("Pair 3 of 3")).toBeInTheDocument();
    expect(callsTo(fetchMock, "POST", "/surveys/update-difficulty")[0].body).toEqual({
      accessCode: "KEY1",
      pairId: "p2",
      difficultTaskId: "d",
    });

    await user.click(screen.getByRole("button", { name: /Task A/ }));
    expect(await screen.findByText(/This survey is completed/)).toBeInTheDocument();
  });

  it("keeps the pair and shows the error when saving fails", async () => {
    mockFetch({ "POST /surveys/update-difficulty": jsonResponse({ message: "Survey closed" }, 403) });
    renderAt(<TaskComparison />, "/survey-comparison", { session, survey });
    await userEvent.setup().click(screen.getByRole("button", { name: /Task A/ }));
    expect(await screen.findByText("Survey closed")).toBeInTheDocument();
    expect(screen.getByText("Task c text")).toBeInTheDocument();
  });

  it("reopens the survey from sessionStorage after a reload", async () => {
    const fetchMock = mockFetch({ "POST /surveys/validate": survey });
    sessionStorage.setItem(SURVEY_SESSION_KEY, JSON.stringify(session));
    renderAt(<TaskComparison />, "/survey-comparison");
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(await screen.findByText("Task c text")).toBeInTheDocument();
    expect(callsTo(fetchMock, "POST", "/surveys/validate")[0].body).toEqual(session);
  });

  it("goes back to /survey without a session", async () => {
    mockFetch({});
    renderAt(<TaskComparison />, "/survey-comparison");
    expect(await screen.findByTestId("location")).toHaveTextContent("/survey");
  });

  it("drops a stored session the server no longer accepts", async () => {
    mockFetch({ "POST /surveys/validate": jsonResponse({ message: "gone" }, 404) });
    sessionStorage.setItem(SURVEY_SESSION_KEY, JSON.stringify(session));
    renderAt(<TaskComparison />, "/survey-comparison");
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/survey"));
    expect(sessionStorage.getItem(SURVEY_SESSION_KEY)).toBeNull();
  });

  it("ignores a broken stored session", async () => {
    mockFetch({});
    sessionStorage.setItem(SURVEY_SESSION_KEY, "{not json");
    renderAt(<TaskComparison />, "/survey-comparison");
    expect(await screen.findByTestId("location")).toHaveTextContent("/survey");
  });

  it("shows the thank-you message when every pair is answered", () => {
    mockFetch({});
    const done = { ...survey, answered: 3, pairs: survey.pairs.map((p) => ({ ...p, difficult_task_id: p.task_1.id })) };
    renderAt(<TaskComparison />, "/survey-comparison", { session, survey: done });
    expect(screen.getByText(/This survey is completed/)).toBeInTheDocument();
  });
});
