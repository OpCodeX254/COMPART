import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, mockFetch, renderAt } from "../../test/utils";
import AdminReportOption from "./AdminReportOption";

const xlsx = vi.hoisted(() => ({
  writeFile: vi.fn(),
  sheets: [] as unknown[][],
}));
vi.mock("xlsx", async (importOriginal) => {
  const actual = await importOriginal<typeof import("xlsx")>();
  return {
    ...actual,
    utils: {
      ...actual.utils,
      json_to_sheet: (rows: unknown[]) => {
        xlsx.sheets.push(rows);
        return actual.utils.json_to_sheet(rows);
      },
    },
    writeFile: xlsx.writeFile,
  };
});

const survey = { id: "sv1", name: "Spring", createdAt: "2026-03-01T00:00:00Z" };
const report = [
  {
    task_1_id: "a",
    task_2_id: "b",
    task_1_difficult_count: 1,
    task_2_difficult_count: 2,
    total_comparisons: 3,
    task_1_description: "Task A",
    task_2_description: "Task B",
  },
];

let alertMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  alertMock = vi.fn();
  vi.stubGlobal("alert", alertMock);
  xlsx.writeFile.mockClear();
  xlsx.sheets.length = 0;
});

async function pickSurvey() {
  const user = userEvent.setup();
  await user.type(screen.getByPlaceholderText("Search surveys by name..."), "Spr");
  await user.click(await screen.findByRole("heading", { name: "Spring" }));
}

describe("AdminReportOption", () => {
  it("downloads the survey report as an Excel file", async () => {
    mockFetch({ "GET /surveys": [survey], "GET /surveys/sv1/report": report });
    renderAt(<AdminReportOption />, "/home");
    await pickSurvey();
    await waitFor(() => expect(xlsx.writeFile).toHaveBeenCalled());
    const [, filename] = xlsx.writeFile.mock.calls[0];
    expect(filename).toMatch(/^Spring_report_\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(xlsx.sheets[0]).toEqual([
      {
        "Task1 Description": "Task A",
        "Task2 Description": "Task B",
        "Total Comparison": 3,
        "Task1 Difficult Count": 1,
        "Task2 Difficult Count": 2,
      },
    ]);
    expect(screen.getByPlaceholderText("Search surveys by name...")).toHaveValue("");
  });

  it("explains an empty report", async () => {
    mockFetch({ "GET /surveys": [survey], "GET /surveys/sv1/report": [] });
    renderAt(<AdminReportOption />, "/home");
    await pickSurvey();
    await waitFor(() => expect(alertMock).toHaveBeenCalledWith(expect.stringContaining("has no answered pairs yet")));
    expect(xlsx.writeFile).not.toHaveBeenCalled();
  });

  it("shows report errors", async () => {
    mockFetch({ "GET /surveys": [survey], "GET /surveys/sv1/report": jsonResponse({ message: "Survey not found" }, 404) });
    renderAt(<AdminReportOption />, "/home");
    await pickSurvey();
    await waitFor(() => expect(alertMock).toHaveBeenCalledWith("Survey not found"));
  });

  it("says when no survey matches, and reports search errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let fail = false;
    mockFetch({ "GET /surveys": () => (fail ? jsonResponse({ message: "Search failed" }, 500) : []) });
    renderAt(<AdminReportOption />, "/home");
    const user = userEvent.setup();
    await user.type(screen.getByPlaceholderText("Search surveys by name..."), "zzz");
    expect(await screen.findByText("No surveys found")).toBeInTheDocument();
    fail = true;
    await user.type(screen.getByPlaceholderText("Search surveys by name..."), "y");
    await waitFor(() => expect(alertMock).toHaveBeenCalledWith("Search failed"));
  });
});
