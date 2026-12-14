import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fakeJwt, jsonResponse, mockFetch, renderAt } from "../../test/utils";
import ProtectedRoute from "./ProtectedRoute";

const future = () => Math.floor(Date.now() / 1000) + 3600;
const page = (
  <ProtectedRoute>
    <p>secret page</p>
  </ProtectedRoute>
);

describe("ProtectedRoute", () => {
  it("redirects to /login without a token", async () => {
    const fetchMock = mockFetch({});
    renderAt(page, "/home");
    expect(await screen.findByTestId("location")).toHaveTextContent("/login");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("drops an expired or malformed token", async () => {
    mockFetch({});
    localStorage.setItem("accessToken", fakeJwt({ exp: 1 }));
    renderAt(page, "/home");
    expect(await screen.findByTestId("location")).toHaveTextContent("/login");
    expect(localStorage.getItem("accessToken")).toBeNull();
  });

  it("shows the page once the server accepts the session", async () => {
    mockFetch({ "GET /users/me": { id: "1" } });
    localStorage.setItem("accessToken", fakeJwt({ exp: future() }));
    renderAt(page, "/home");
    expect(screen.getByText("Checking your session...")).toBeInTheDocument();
    expect(await screen.findByText("secret page")).toBeInTheDocument();
  });

  it("redirects when the server rejects the session", async () => {
    mockFetch({ "GET /users/me": jsonResponse({ message: "Unauthorized" }, 401) });
    localStorage.setItem("accessToken", fakeJwt({ exp: future() }));
    renderAt(page, "/home");
    expect(await screen.findByTestId("location")).toHaveTextContent("/login");
    expect(localStorage.getItem("accessToken")).toBeNull();
  });

  it("redirects when the server is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    localStorage.setItem("accessToken", fakeJwt({ exp: future() }));
    renderAt(page, "/home");
    expect(await screen.findByTestId("location")).toHaveTextContent("/login");
  });
});
