import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { jsonResponse, mockFetch, renderAt } from "../../test/utils";
import AdminProfile from "./AdminProfile";
import HomePage from "./HomePage";
import { render } from "@testing-library/react";

const profile = { name: "Ada", email: "ada@example.com", username: "ada", role: "admin" };

// Every admin screen loads something on mount; answer with empty lists.
const emptyAdminApi = {
  "GET /users/me": profile,
  "GET /config": jsonResponse({}, 500),
  "GET /tasks/sets": [],
  "GET /surveys": [],
  "PUT /users/logout": {},
};

describe("HomePage", () => {
  it("loads the profile and greets the admin", async () => {
    mockFetch(emptyAdminApi);
    renderAt(<HomePage />, "/home");
    expect(await screen.findByRole("heading", { name: "Welcome, Ada!" })).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
  });

  it("shows the profile error", async () => {
    mockFetch({ ...emptyAdminApi, "GET /users/me": jsonResponse({ message: "Server down" }, 500) });
    renderAt(<HomePage />, "/home");
    expect(await screen.findByRole("alert")).toHaveTextContent("Server down");
  });

  it.each([
    ["Manage Tasks", "Manage Task"],
    ["Survey Management", "Survey Management"],
    ["Participants", "Participant Management"],
    ["Rank Tasks", "Rank Tasks"],
    ["Reports", "Reports"],
    ["Profile", "Profile"],
  ])("opens the %s section", async (button, heading) => {
    mockFetch(emptyAdminApi);
    renderAt(<HomePage />, "/home");
    await screen.findByText("ada@example.com");
    await userEvent.setup().click(screen.getByRole("button", { name: button }));
    expect(await screen.findByRole("heading", { name: heading, level: heading === "Manage Task" ? 1 : 2 }))
      .toBeInTheDocument();
  });

  it("logs out and returns to /login", async () => {
    mockFetch(emptyAdminApi);
    localStorage.setItem("accessToken", "abc");
    renderAt(<HomePage />, "/home");
    await userEvent.setup().click(screen.getByRole("button", { name: "Logout" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/login"));
    expect(localStorage.getItem("accessToken")).toBeNull();
  });

  it("collapses and expands the sidebar", async () => {
    mockFetch(emptyAdminApi);
    renderAt(<HomePage />, "/home");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Close sidebar" }));
    expect(screen.getByText("Admin Options")).toHaveClass("hidden");
    await user.click(screen.getByRole("button", { name: "Open sidebar" }));
    expect(screen.getByText("Admin Options")).toHaveClass("block");
  });
});

describe("AdminProfile", () => {
  it("shows a spinner while loading", () => {
    const { container } = render(<AdminProfile isLoading profile={null} error={null} />);
    expect(container.querySelector(".animate-spin")).not.toBeNull();
  });
});
