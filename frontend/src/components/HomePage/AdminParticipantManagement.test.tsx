import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callsTo, jsonResponse, mockFetch, renderAt } from "../../test/utils";
import AdminParticipantManagement from "./AdminParticipantManagement";

// jsdom does not see files attached by user-event when it checks the
// `required` file input, so submit the upload form directly.
const submitUpload = () => fireEvent.submit(screen.getByRole("button", { name: "Upload CSV" }).closest("form")!);

let alertMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  alertMock = vi.fn();
  vi.stubGlobal("alert", alertMock);
});

const renderPage = () => renderAt(<AdminParticipantManagement />, "/home");

describe("AdminParticipantManagement", () => {
  it("creates a participant and clears the form", async () => {
    const fetchMock = mockFetch({ "POST /participants": { id: "p1" } });
    renderPage();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Email"), "p@example.com");
    await user.type(screen.getByLabelText("Name"), "Pat");
    await user.type(screen.getByLabelText("Designation"), "Student");
    await user.type(screen.getByLabelText("Location"), "Dhaka");
    await user.type(screen.getByLabelText("Institution"), "Uni");
    await user.click(screen.getByRole("button", { name: "Create Participant" }));

    await waitFor(() => expect(alertMock).toHaveBeenCalledWith("Participant created successfully"));
    expect(callsTo(fetchMock, "POST", "/participants")[0].body).toEqual({
      email: "p@example.com",
      name: "Pat",
      designation: "Student",
      location: "Dhaka",
      institution: "Uni",
    });
    expect(screen.getByLabelText("Email")).toHaveValue("");
  });

  it("shows the API error for a duplicate participant", async () => {
    mockFetch({ "POST /participants": jsonResponse({ message: "Email already exists" }, 409) });
    renderPage();
    const user = userEvent.setup();
    for (const label of ["Email", "Name", "Designation", "Location", "Institution"]) {
      await user.type(screen.getByLabelText(label), label === "Email" ? "p@example.com" : "x");
    }
    await user.click(screen.getByRole("button", { name: "Create Participant" }));
    await waitFor(() => expect(alertMock).toHaveBeenCalledWith("Email already exists"));
  });

  it("uploads participants from a CSV", async () => {
    const fetchMock = mockFetch({ "POST /participants/bulk-create": { created: 2, skipped: [] } });
    renderPage();
    const user = userEvent.setup();
    const file = new File(["email,name\n"], "people.csv", { type: "text/csv" });
    await user.upload(screen.getByLabelText("CSV File"), file);
    submitUpload();
    await waitFor(() => expect(alertMock).toHaveBeenCalledWith("2 participant(s) imported."));
    expect((callsTo(fetchMock, "POST", "/participants/bulk-create")[0].body as FormData).get("file")).toBe(file);
  });

  it("reports a failed upload", async () => {
    mockFetch({ "POST /participants/bulk-create": jsonResponse({ message: "File too large" }, 413) });
    renderPage();
    const user = userEvent.setup();
    await user.upload(screen.getByLabelText("CSV File"), new File(["x"], "p.csv"));
    submitUpload();
    await waitFor(() => expect(alertMock).toHaveBeenCalledWith("File too large"));
  });

  it("lists all participants", async () => {
    mockFetch({
      "GET /participants": [
        { id: "1", name: "Pat", email: "p@example.com", designation: "Student", location: "Dhaka", institution: "Uni" },
      ],
    });
    renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Show All Participants" }));
    expect(await screen.findByText("Pat")).toBeInTheDocument();
    expect(screen.getByText("Email: p@example.com")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Pat")).not.toBeInTheDocument();
  });

  it("alerts when the list cannot be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetch({ "GET /participants": jsonResponse({ message: "Server error" }, 500) });
    renderPage();
    await userEvent.setup().click(screen.getByRole("button", { name: "Show All Participants" }));
    await waitFor(() => expect(alertMock).toHaveBeenCalledWith("Server error"));
  });

  it("opens a help popup", async () => {
    mockFetch({});
    renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Information about Email" }));
    expect(screen.getAllByRole("button", { name: "Close" }).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
  });
});
