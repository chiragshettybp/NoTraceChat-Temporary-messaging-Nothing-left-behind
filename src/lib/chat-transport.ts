// Shared chat transport helpers: retry-with-backoff for sends, and a
// debounced typing signal broadcaster. Client-only — imported by routes.

const TERMINAL = new Set([
  "RATE_LIMITED",
  "CONVERSATION_CLOSED",
  "DASHBOARD_EXPIRED",
  "UNAUTHORIZED",
  "Conversation unavailable",
]);

export function isTerminalSendError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return TERMINAL.has(msg);
}

const BACKOFF_MS = [250, 500, 1000, 2000, 4000];

/**
 * Send with exponential backoff. Resolves on success, throws on terminal
 * error or after MAX_ATTEMPTS. Waits for `navigator.onLine` between attempts
 * so a queued send flushes automatically when the tab reconnects.
 */
export async function sendWithRetry<TArgs, TResult>(
  fn: (args: TArgs) => Promise<TResult>,
  args: TArgs,
  opts: { signal?: AbortSignal } = {},
): Promise<TResult> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < BACKOFF_MS.length; attempt++) {
    if (opts.signal?.aborted) throw new Error("ABORTED");
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await waitForOnline(opts.signal);
    }
    try {
      return await fn(args);
    } catch (err) {
      lastErr = err;
      if (isTerminalSendError(err)) throw err;
      if (attempt === BACKOFF_MS.length - 1) break;
      await sleep(BACKOFF_MS[attempt], opts.signal);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("SEND_FAILED");
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new Error("ABORTED"));
    });
  });
}

function waitForOnline(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || navigator.onLine) return resolve();
    const on = () => {
      window.removeEventListener("online", on);
      resolve();
    };
    window.addEventListener("online", on);
    signal?.addEventListener("abort", () => {
      window.removeEventListener("online", on);
      reject(new Error("ABORTED"));
    });
  });
}

/**
 * Debounced typing signal. Call `bump()` on every keystroke; it emits
 * `start` (throttled to 1/2s) and an automatic `stop` 3s after the last
 * keystroke. Call `stop()` on send / blur.
 */
export function createTypingSignal(
  emit: (state: "start" | "stop") => void,
  { throttleMs = 2000, idleMs = 3000 } = {},
) {
  let lastStart = 0;
  let isTyping = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;

  function scheduleStop() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (isTyping) {
        isTyping = false;
        emit("stop");
      }
    }, idleMs);
  }

  return {
    bump() {
      const now = Date.now();
      if (!isTyping || now - lastStart > throttleMs) {
        lastStart = now;
        isTyping = true;
        emit("start");
      }
      scheduleStop();
    },
    stop() {
      if (idleTimer) clearTimeout(idleTimer);
      if (isTyping) {
        isTyping = false;
        emit("stop");
      }
    },
  };
}

export type ConnState = "connecting" | "online" | "reconnecting" | "offline";
