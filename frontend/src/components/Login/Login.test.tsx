import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { callsTo, jsonResponse, mockFetch, renderAt } from "../../test/utils";
import Login from "./Login";

async function fillAndSubmit(email = "admin@example.com", password = "secret-pass") {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Email:"), email);
  await user.type(screen.getByLabelText("Password:"), password);
  await user.click(screen.getByRole("button", { name: "Login" }));
}

describe("Login", () => {
  it("stores the access token and opens /home", async () => {
    const fetchMock = mockFetch({
      "POST /users/login": { tokens: { accessToken: "token-1", refreshToken: "r" } },
    });
    renderAt(<Login />, "/login");
    await fillAndSubmit();
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/home"));
    expect(localStorage.getItem("accessToken")).toBe("token-1");
    expect(callsTo(fetchMock, "POST", "/users/login")[0].body).toEqual({
      email: "admin@example.com",
      password: "secret-pass",
    });
  });

  it("shows the API error for wrong credentials", async () => {
    mockFetch({ "POST /users/login": jsonResponse({ message: "Invalid email or password" }, 401) });
    renderAt(<Login />, "/login");
    await fillAndSubmit();
    expect(await screen.findByText("Invalid email or password")).toBeInTheDocument();
    expect(localStorage.getItem("accessToken")).toBeNull();
    expect(screen.getByRole("button", { name: "Login" })).toBeEnabled();
  });

  it("says when the server cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    renderAt(<Login />, "/login");
    await fillAndSubmit();
    expect(await screen.findByText("Cannot reach the server.")).toBeInTheDocument();
  });

  it("disables the button while logging in", async () => {
    let answer!: (r: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (answer = r))));
    renderAt(<Login />, "/login");
    await fillAndSubmit();
    expect(screen.getByRole("button", { name: "Logging in..." })).toBeDisabled();
    answer(jsonResponse({ message: "nope" }, 401));
    expect(await screen.findByText("nope")).toBeInTheDocument();
  });
});
