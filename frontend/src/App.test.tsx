import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App";
import Footer from "./components/Footer/Footer";
import { mockFetch } from "./test/utils";

describe("App", () => {
  it("shows the header and the landing page at /", () => {
    mockFetch({});
    window.history.pushState({}, "", "/");
    render(<App />);
    expect(screen.getByText("COMPART")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Welcome to COMPART" })).toBeInTheDocument();
  });

  it("goes from the landing page to the admin login", async () => {
    mockFetch({});
    window.history.pushState({}, "", "/");
    render(<App />);
    await userEvent.setup().click(screen.getByRole("button", { name: /Admin Login/ }));
    expect(screen.getByLabelText("Password:")).toBeInTheDocument();
  });

  it("opens the participant sign-in at /survey", () => {
    mockFetch({});
    window.history.pushState({}, "", "/survey?code=XYZ");
    render(<App />);
    expect(screen.getByLabelText("Survey Invitation Key")).toHaveValue("XYZ");
  });

  it("sends unknown paths and logged-out admins to safe pages", async () => {
    mockFetch({});
    window.history.pushState({}, "", "/no-such-page");
    render(<App />);
    expect(screen.getByRole("heading", { name: "Welcome to COMPART" })).toBeInTheDocument();
  });

  it("redirects /home to the login page without a session", async () => {
    mockFetch({});
    window.history.pushState({}, "", "/home");
    render(<App />);
    expect(await screen.findByLabelText("Password:")).toBeInTheDocument();
  });
});

describe("Footer", () => {
  it("renders the copyright line", () => {
    render(<Footer />);
    expect(screen.getByText(/All Rights Reserved/)).toBeInTheDocument();
  });
});
