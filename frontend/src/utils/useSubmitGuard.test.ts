import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useSubmitGuard } from "./useSubmitGuard";

describe("useSubmitGuard", () => {
  it("prevents the default form action and runs the handler", async () => {
    const { result } = renderHook(() => useSubmitGuard());
    const handler = vi.fn();
    const event = { preventDefault: vi.fn() };
    await act(() => result.current.guard(handler)(event));
    expect(event.preventDefault).toHaveBeenCalled();
    expect(handler).toHaveBeenCalledWith(event);
  });

  it("ignores calls while one is running and reports isBusy", async () => {
    const { result } = renderHook(() => useSubmitGuard());
    let finish: () => void = () => {};
    const pending = new Promise<void>((r) => (finish = r));
    const handler = vi.fn(() => pending);
    const wrapped = result.current.guard(handler);

    let first: Promise<void> = Promise.resolve();
    await act(async () => {
      first = wrapped();
    });
    expect(result.current.isBusy).toBe(true);
    await act(async () => {
      await wrapped();
    });
    expect(handler).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish();
      await first;
    });
    expect(result.current.isBusy).toBe(false);
    await act(async () => {
      await wrapped();
    });
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it("frees the guard when the handler throws", async () => {
    const { result } = renderHook(() => useSubmitGuard());
    const failing = result.current.guard(() => {
      throw new Error("boom");
    });
    await act(async () => {
      await expect(failing()).rejects.toThrow("boom");
    });
    expect(result.current.isBusy).toBe(false);
    const ok = vi.fn();
    await act(() => result.current.guard(ok)());
    expect(ok).toHaveBeenCalled();
  });
});
