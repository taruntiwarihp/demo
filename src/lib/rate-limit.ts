/**
 * Fixed-window rate limit, in memory (one app container). Keys are client
 * addresses held only in this process for the window, never stored.
 * Phase 5: /ask, /api/ask and /mcp. Same shape as /api/client-error's.
 */
export function createLimiter(opts: { windowMs: number; perKey: number; global: number }) {
  let windowStart = 0;
  let total = 0;
  const counts = new Map<string, number>();
  return function allow(key: string, now = Date.now()): boolean {
    if (now - windowStart >= opts.windowMs) {
      windowStart = now;
      total = 0;
      counts.clear();
    }
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    total += 1;
    return n <= opts.perKey && total <= opts.global;
  };
}

const store = globalThis as unknown as { __ftLimiters?: Map<string, ReturnType<typeof createLimiter>> };

/** One shared limiter per name, surviving dev hot reloads. */
export function limiter(name: string, opts: { windowMs: number; perKey: number; global: number }) {
  store.__ftLimiters ??= new Map();
  let l = store.__ftLimiters.get(name);
  if (!l) {
    l = createLimiter(opts);
    store.__ftLimiters.set(name, l);
  }
  return l;
}

export const ASK_LIMIT = { windowMs: 60_000, perKey: 20, global: 600 };
export const MCP_LIMIT = { windowMs: 60_000, perKey: 60, global: 1200 };
