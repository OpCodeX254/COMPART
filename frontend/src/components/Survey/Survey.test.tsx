import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { callsTo, jsonResponse, mockFetch, renderAt } from "../../test/utils";
import Survey, { SURVEY_SESSION_KEY } from "./Survey";

describe("Survey (participant sign-in)", () => {
  it("fills the key from the invitation link", () => {
    mockFetch({});
    renderAt(<Survey />, "/survey?code=ABC123");
    expect(screen.getByLabelText("Survey Invitation Key")).toHaveValue("ABC123");
  });

  it("validates the key and email, keeps the session and opens the comparison", async () => {
    const fetchMock = mockFetch({ "POST /surveys/validate": { surveyName: "S", total: 1, answered: 0, pairs: [] } });
    renderAt(<Survey />, "/survey");
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Survey Invitation Key"), "  KEY1 ");
    await user.type(screen.getByLabelText("Email Address"), "p@example.com");
    await user.click(screen.getByRole("button", { name: /continue/i }));

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/survey-comparison"));
    expect(callsTo(fetchMock, "POST", "/surveys/validate")[0].body).toEqual({ key: "KEY1", email: "p@example.com" });
    expect(JSON.parse(sessionStorage.getItem(SURVEY_SESSION_KEY)!)).toEqual({ key: "KEY1", email: "p@example.com" });
  });

  it("shows the API error for a wrong key", async () => {
    mockFetch({ "POST /surveys/validate": jsonResponse({ message: "Invalid access code or email" }, 404) });
    renderAt(<Survey />, "/survey?code=BAD");
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Email Address"), "p@example.com");
    await user.click(screen.getByRole("button", { name: /continue/i }));
    expect(await screen.findByText("Invalid access code or email")).toBeInTheDocument();
    expect(sessionStorage.getItem(SURVEY_SESSION_KEY)).toBeNull();
  });
});
