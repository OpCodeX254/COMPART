import { useCallback, useRef, useState } from "react";

/**
 * Prevents double submits: wrap a handler with `guard(handler)`. While one
 * guarded call is running, further calls are ignored and `isBusy` is true
 * (use it to disable buttons).
 */
export function useSubmitGuard() {
  const busy = useRef(false);
  const [isBusy, setIsBusy] = useState(false);
  const guard = useCallback(
    <A extends unknown[]>(handler: (...args: A) => Promise<void> | void) =>
      async (...args: A) => {
        const event = args[0] as { preventDefault?: () => void } | undefined;
        event?.preventDefault?.();
        if (busy.current) return;
        busy.current = true;
        setIsBusy(true);
        try {
          await handler(...args);
        } finally {
          busy.current = false;
          setIsBusy(false);
        }
      },
    [],
  );
  return { guard, isBusy };
}
