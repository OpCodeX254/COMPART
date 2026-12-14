import { afterEach, describe, expect, it, vi } from "vitest";
import { API, fakeJwt, jsonResponse, mockFetch } from "../test/utils";
import {
  apiBaseUrl,
  authHeaders,
  decodeToken,
  getAccessToken,
  isTokenExpired,
  logout,
  readError,
} from "./authUtil";

describe("apiBaseUrl", () => {
  it("comes from VITE_API_URL without a trailing slash", () => {
    expect(apiBaseUrl).toBe(API);
  });
});

describe("decodeToken", () => {
  it("returns null for no token or a malformed one", () => {
    expect(decodeToken(null)).toBeNull();
    expect(decodeToken("not-a-jwt")).toBeNull();
  });

  it("returns the payload of a JWT", () => {
    expect(decodeToken(fakeJwt({ sub: "u1", email: "a@b.c", exp: 42 }))).toMatchObject({
      sub: "u1",
      email: "a@b.c",
      exp: 42,
    });
  });
});

describe("isTokenExpired", () => {
  afterEach(() => vi.useRealTimers());

  it("treats a missing exp as expired", () => {
    expect(isTokenExpired(undefined)).toBe(true);
    expect(isTokenExpired(0)).toBe(true);
  });

  it("compares exp (seconds) with the current time", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(1_000_000 * 1000));
    expect(isTokenExpired(999_999)).toBe(true);
    expect(isTokenExpired(1_000_000)).toBe(false);
    expect(isTokenExpired(1_000_001)).toBe(false);
  });
});

describe("tokens and headers", () => {
  it("reads the access token from localStorage", () => {
    expect(getAccessToken()).toBeNull();
    localStorage.setItem("accessToken", "abc");
    expect(getAccessToken()).toBe("abc");
  });

  it("builds the Authorization header, optionally with JSON content type", () => {
    expect(authHeaders()).toEqual({ Authorization: "Bearer " });
    localStorage.setItem("accessToken", "abc");
    expect(authHeaders()).toEqual({ Authorization: "Bearer abc" });
    expect(authHeaders(true)).toEqual({
      Authorization: "Bearer abc",
      "Content-Type": "application/json",
    });
  });
});

describe("readError", () => {
  it("uses the API message", async () => {
    expect(await readError(jsonResponse({ message: "Bad thing" }, 400))).toBe("Bad thing");
  });

  it("joins validation message arrays", async () => {
    expect(await readError(jsonResponse({ message: ["a is wrong", "b is wrong"] }, 400))).toBe(
      "a is wrong, b is wrong",
    );
  });

  it("falls back when the body has no message or is not JSON", async () => {
    expect(await readError(jsonResponse({}, 500), "Fallback")).toBe("Fallback");
    expect(await readError(new Response("<html>", { status: 502 }))).toBe("Something went wrong");
  });

  it("ends an admin session on 401 and sends the admin to /login", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    localStorage.setItem("accessToken", "abc");
    const message = await readError(jsonResponse({ message: "Unauthorized" }, 401, `${API}/tasks`));
    expect(message).toBe("Your session has ended. Please log in again.");
    expect(localStorage.getItem("accessToken")).toBeNull();
    expect(assign).toHaveBeenCalledWith("/login");
  });

  it("does not redirect on a failed login or without a session", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    localStorage.setItem("accessToken", "abc");
    const login = jsonResponse({ message: "Invalid credentials" }, 401, `${API}/users/login`);
    expect(await readError(login)).toBe("Invalid credentials");
    localStorage.clear();
    expect(await readError(jsonResponse({ message: "Unauthorized" }, 401, `${API}/x`))).toBe("Unauthorized");
    expect(assign).not.toHaveBeenCalled();
  });
});

describe("logout", () => {
  it("tells the server and clears the token", async () => {
    const fetchMock = mockFetch({ "PUT /users/logout": { ok: true } });
    localStorage.setItem("accessToken", "abc");
    await logout();
    expect(fetchMock).toHaveBeenCalledWith(`${API}/users/logout`, {
      method: "PUT",
      headers: { Authorization: "Bearer abc" },
    });
    expect(localStorage.getItem("accessToken")).toBeNull();
  });

  it("clears the token even when the server is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    localStorage.setItem("accessToken", "abc");
    await logout();
    expect(localStorage.getItem("accessToken")).toBeNull();
  });

  it("skips the server call without a token", async () => {
    const fetchMock = mockFetch({});
    await logout();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
