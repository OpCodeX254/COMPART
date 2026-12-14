import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, mockFetch } from "../test/utils";

const SERVER_CONFIG = {
  survey: { defaultPairsPerSurvey: 7, defaultClasses: 4, minClasses: 2, maxClasses: 10, minPairs: 1, maxPairs: 50 },
  ranking: { defaultAlgorithm: "elo_ratings.py", algorithms: ["elo_ratings.py"] },
  emailEnabled: true,
  uploadMaxMb: 2,
};

// The module caches the request, so load a fresh copy for every test.
async function load() {
  vi.resetModules();
  return import("./config");
}

describe("fetchConfig", () => {
  beforeEach(() => vi.resetModules());

  it("loads GET /config once and caches it", async () => {
    const fetchMock = mockFetch({ "GET /config": SERVER_CONFIG });
    const { fetchConfig } = await load();
    expect(await fetchConfig()).toEqual(SERVER_CONFIG);
    expect(await fetchConfig()).toEqual(SERVER_CONFIG);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("uses the fallback for an error response", async () => {
    mockFetch({ "GET /config": jsonResponse({}, 500) });
    const { fetchConfig, FALLBACK_CONFIG } = await load();
    expect(await fetchConfig()).toBe(FALLBACK_CONFIG);
  });

  it("uses the fallback when offline and retries next time", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(jsonResponse(SERVER_CONFIG));
    vi.stubGlobal("fetch", fetchMock);
    const { fetchConfig, FALLBACK_CONFIG } = await load();
    expect(await fetchConfig()).toBe(FALLBACK_CONFIG);
    expect(await fetchConfig()).toEqual(SERVER_CONFIG);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("useAppConfig", () => {
  it("returns the fallback first, then the server config", async () => {
    mockFetch({ "GET /config": SERVER_CONFIG });
    const { useAppConfig, FALLBACK_CONFIG } = await load();
    const { result } = renderHook(() => useAppConfig());
    expect(result.current).toBe(FALLBACK_CONFIG);
    await waitFor(() => expect(result.current).toEqual(SERVER_CONFIG));
  });

  it("ignores a response that arrives after unmount", async () => {
    let resolve!: (r: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (resolve = r))));
    const { useAppConfig } = await load();
    const errors = vi.spyOn(console, "error");
    const { unmount } = renderHook(() => useAppConfig());
    unmount();
    resolve(jsonResponse(SERVER_CONFIG));
    await new Promise((r) => setTimeout(r, 0));
    expect(errors).not.toHaveBeenCalled();
  });
});
