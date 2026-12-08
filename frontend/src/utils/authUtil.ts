import { jwtDecode } from "jwt-decode";

/**
 * Base URL of the backend API.
 * Set VITE_API_URL at build time (e.g. "/api" behind the Docker nginx proxy).
 * Defaults to the local development backend.
 */
export const apiBaseUrl: string = (
  import.meta.env.VITE_API_URL || "http://localhost:3000"
).replace(/\/$/, "");

export function decodeToken(token: string | null) {
  if (!token) return null;
  try {
    return jwtDecode<{ sub?: string; email?: string; exp?: number }>(token);
  } catch {
    return null;
  }
}

export function isTokenExpired(exp?: number) {
  if (!exp) return true;
  return exp < Math.floor(Date.now() / 1000);
}

export function getAccessToken() {
  return localStorage.getItem("accessToken");
}

/** Authorization header for admin API calls. */
export function authHeaders(json = false): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${getAccessToken() ?? ""}`,
  };
  if (json) headers["Content-Type"] = "application/json";
  return headers;
}

/** Turns an error response from the API into a readable message. */
export async function readError(response: Response, fallback = "Something went wrong") {
  // An admin session that ended (logged out, signed in elsewhere, expired):
  // go back to the login page instead of showing "Unauthorized".
  if (response.status === 401 && getAccessToken() && !response.url.endsWith("/users/login")) {
    localStorage.removeItem("accessToken");
    window.location.assign("/login");
    return "Your session has ended. Please log in again.";
  }
  try {
    const body = await response.json();
    const message = Array.isArray(body?.message) ? body.message.join(", ") : body?.message;
    return message || fallback;
  } catch {
    return fallback;
  }
}

/** Logs out on the server (best effort) and clears the stored token. */
export async function logout() {
  const token = getAccessToken();
  if (token) {
    try {
      await fetch(`${apiBaseUrl}/users/logout`, { method: "PUT", headers: authHeaders() });
    } catch {
      /* ignore network errors on logout */
    }
  }
  localStorage.removeItem("accessToken");
}
