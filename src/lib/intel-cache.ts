interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const latchedErrors = new Map<string, { status: number; message: string; until: number }>();

const usageCounters = new Map<string, number>();

export function incrementIntelUsage(service: string): void {
  usageCounters.set(service, (usageCounters.get(service) || 0) + 1);
}

export function getIntelUsageSnapshot(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of usageCounters.entries()) out[k] = v;
  return out;
}

export function getCached<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setCached<T>(key: string, value: T, ttlMs: number): void {
  // Keep memory footprint bounded
  if (memoryCache.size > 400) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}

// Per Google Maps Platform request safety guardrails: never auto-retry 429, 403, or 400.
export function getLatchedError(key: string): { status: number; message: string } | null {
  const entry = latchedErrors.get(key);
  if (!entry) return null;
  if (Date.now() > entry.until) {
    latchedErrors.delete(key);
    return null;
  }
  return { status: entry.status, message: entry.message };
}

export function latchError(key: string, status: number, message: string, ttlMs = 60_000): void {
  if (latchedErrors.size > 200) {
    const firstKey = latchedErrors.keys().next().value;
    if (firstKey) latchedErrors.delete(firstKey);
  }
  latchedErrors.set(key, { status, message, until: Date.now() + ttlMs });
}

export interface HttpResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  errorText?: string;
}

export async function fetchJsonWithStatus<T>(
  url: string,
  options: RequestInit & { timeoutMs?: number } = {},
): Promise<HttpResult<T>> {
  const { timeoutMs = 6500, ...rest } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...rest,
      signal: controller.signal,
    });
    if (!res.ok) {
      const errorText = await res.text().catch(() => '');
      return { ok: false, status: res.status, data: null, errorText: errorText.slice(0, 500) };
    }
    const data = (await res.json()) as T;
    return { ok: true, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorText: err instanceof Error ? err.message : 'Network request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}
