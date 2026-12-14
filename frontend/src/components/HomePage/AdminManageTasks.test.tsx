import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callsTo, jsonResponse, mockFetch, renderAt } from "../../test/utils";
import AdminManageTasks from "./AdminManageTasks";

const sets = [
  { id: "s1", name: "Loops" },
  { id: "s2", name: "Strings" },
];

// jsdom does not see files attached by user-event when it checks the
// `required` file input, so submit the upload form directly.
const submitUpload = () => fireEvent.submit(screen.getByRole("button", { name: "Upload CSV" }).closest("form")!);

let alertMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  alertMock = vi.fn();
  vi.stubGlobal("alert", alertMock);
  localStorage.setItem("accessToken", "tok");
});

const renderPage = () => renderAt(<AdminManageTasks />, "/home");

describe("AdminManageTasks", () => {
  it("creates a task in the chosen set", async () => {
    const fetchMock = mockFetch({ "GET /tasks/sets": sets, "POST /tasks": { id: "t1" } });
    renderPage();
    const user = userEvent.setup();
    await screen.findAllByRole("option", { name: "Loops" });
    await user.selectOptions(screen.getByLabelText("Select Task Set", { selector: "#taskSetSelect" }), "s2");
    await user.type(screen.getByLabelText("Task Description"), "Reverse a string");
    await user.type(screen.getByLabelText("Solution"), "s[[::-1]");
    await user.selectOptions(screen.getByLabelText("Initial Score"), "2");
    await user.click(screen.getByRole("button", { name: "Create Task" }));

    await waitFor(() => expect(alertMock).toHaveBeenCalledWith("Task created successfully"));
    const [call] = callsTo(fetchMock, "POST", "/tasks");
    expect(call.body).toEqual({ taskSet_id: "s2", description: "Reverse a string", solution: "s[::-1]", initial_score: 2 });
    expect(call.init?.headers).toMatchObject({ Authorization: "Bearer tok", "Content-Type": "application/json" });
    expect(screen.getByLabelText("Task Description")).toHaveValue("");
  });

  it("shows the API error when creating a task fails", async () => {
    mockFetch({ "GET /tasks/sets": sets, "POST /tasks": jsonResponse({ message: ["solution should not be empty"] }, 400) });
    renderPage();
    const user = userEvent.setup();
    await screen.findAllByRole("option", { name: "Loops" });
    await user.selectOptions(screen.getByLabelText("Select Task Set", { selector: "#taskSetSelect" }), "s1");
    await user.type(screen.getByLabelText("Task Description"), "x");
    await user.type(screen.getByLabelText("Solution"), " ");
    await user.click(screen.getByRole("button", { name: "Create Task" }));
    await waitFor(() => expect(alertMock).toHaveBeenCalledWith("solution should not be empty"));
  });

  it("creates a task set and reloads the list", async () => {
    let created = false;
    const fetchMock = mockFetch({
      "GET /tasks/sets": () => (created ? [...sets, { id: "s3", name: "Graphs" }] : sets),
      "POST /tasks/set": () => {
        created = true;
        return { id: "s3" };
      },
    });
    renderPage();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Name"), "Graphs");
    await user.click(screen.getByRole("button", { name: "Create Task Set" }));
    await waitFor(() => expect(alertMock).toHaveBeenCalledWith("Task set created successfully"));
    expect(callsTo(fetchMock, "POST", "/tasks/set")[0].body).toEqual({ name: "Graphs" });
    expect(await screen.findAllByRole("option", { name: "Graphs" })).toHaveLength(2);
  });

  it("uploads a CSV and reports created and skipped rows", async () => {
    const fetchMock = mockFetch({
      "GET /tasks/sets": sets,
      "POST /tasks/set/s1/upload": { created: 3, skipped: [{ row: 4, reason: "missing solution" }] },
    });
    renderPage();
    const user = userEvent.setup();
    await screen.findAllByRole("option", { name: "Loops" });
    await user.selectOptions(screen.getByLabelText("Select Task Set", { selector: "#uploadTaskSetSelect" }), "s1");
    const file = new File(["description,solution,initial_score\n"], "tasks.csv", { type: "text/csv" });
    await user.upload(screen.getByLabelText("CSV File"), file);
    submitUpload();

    await waitFor(() =>
      expect(alertMock).toHaveBeenCalledWith("3 task(s) imported.\n1 row(s) skipped:\n  row 4: missing solution"),
    );
    const [call] = callsTo(fetchMock, "POST", "/tasks/set/s1/upload");
    expect((call.body as FormData).get("file")).toBe(file);
  });

  it("lists all tasks with their difficulty", async () => {
    mockFetch({
      "GET /tasks/sets": sets,
      "GET /tasks": [
        { id: "t1", description: "Sum two numbers", solution: "a+b", initial_score: 0, ranked_score: null },
        { id: "t2", description: "Sort a list", solution: "sorted(x)", initial_score: 1, ranked_score: 2 },
      ],
    });
    renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Show All Tasks" }));
    expect(await screen.findByText("Sum two numbers")).toBeInTheDocument();
    expect(screen.getByText(/Initial difficulty: Easy.*not ranked yet/)).toBeInTheDocument();
    expect(screen.getByText(/Initial difficulty: Medium.*class: 2/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Sum two numbers")).not.toBeInTheDocument();
  });

  it("alerts when the task sets cannot be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetch({ "GET /tasks/sets": jsonResponse({ message: "DB offline" }, 500) });
    renderPage();
    await waitFor(() => expect(alertMock).toHaveBeenCalledWith("DB offline"));
  });

  it("opens and closes the help popups and downloads the CSV template", async () => {
    mockFetch({ "GET /tasks/sets": sets });
    URL.createObjectURL = vi.fn(() => "blob:x");
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Information about Description" }));
    expect(screen.getByText("Task Description Information")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Task Description Information")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Information about CSV File" }));
    const popup = screen.getByText("CSV File Information").parentElement!;
    await user.click(within(popup).getByRole("button", { name: "Download CSV Template" }));
    expect(click).toHaveBeenCalled();
  });
});
