import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { vi } from "vitest";

export const API = "http://api.test";

type Handler = (init: RequestInit | undefined, url: string) => unknown;
/** A route is "METHOD /path" (query string ignored) -> JSON body or a Response. */
export type Routes_ = Record<string, unknown | Handler>;

export function jsonResponse(body: unknown, status = 200, url = "") {
  const response = new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
  Object.defineProperty(response, "url", { value: url });
  return response;
}

/**
 * Replaces global fetch with a router over `routes`. Unknown routes answer
 * 404 so a test fails loudly instead of hanging.
 */
export function mockFetch(routes: Routes_) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const path = url.replace(API, "").split("?")[0];
    const key = `${(init?.method ?? "GET").toUpperCase()} ${path}`;
    if (!(key in routes)) return jsonResponse({ message: `no mock for ${key}` }, 404, url);
    const value = routes[key];
    const result = typeof value === "function" ? await (value as Handler)(init, url) : value;
    return result instanceof Response ? result : jsonResponse(result, 200, url);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** Calls made to `METHOD path`, with parsed JSON bodies. */
export function callsTo(fetchMock: ReturnType<typeof mockFetch>, method: string, path: string) {
  return fetchMock.mock.calls
    .filter(([url, init]) => String(url).replace(API, "").split("?")[0] === path
      && (init?.method ?? "GET").toUpperCase() === method)
    .map(([url, init]) => ({
      url: String(url),
      init,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
    }));
}

/** Shows the current location so tests can assert on navigation. */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

/** Renders `ui` at `path` inside a router; other routes render their path. */
export function renderAt(ui: ReactElement, path = "/", state?: unknown) {
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={[{ pathname: path.split("?")[0], search: path.includes("?") ? `?${path.split("?")[1]}` : "", state }]}>
      <Routes>
        <Route path={path.split("?")[0]} element={ui} />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** An unsigned JWT with the given payload (the frontend only decodes it). */
export function fakeJwt(payload: Record<string, unknown>) {
  const encode = (v: unknown) => btoa(JSON.stringify(v)).replace(/=+$/, "");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode(payload)}.sig`;
}
