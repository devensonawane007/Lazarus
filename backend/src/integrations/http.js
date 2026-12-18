/**
 * Resilient HTTP fetch helper for external social API integrations.
 * Enforces strict timeouts via AbortController and bounded exponential backoff
 * on transient rate-limit (429) and server errors (500/502/503/504).
 */

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

async function fetchWithRetry(
  url,
  options = {},
  { timeoutMs = 10000, maxRetries = 2, baseDelayMs = 400 } = {}
) {
  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!RETRYABLE_STATUSES.has(res.status) || attempt === maxRetries) {
        return res;
      }

      // Respect Retry-After header when present (capped at 5s)
      const retryAfterHeader = Number(res.headers.get("retry-after"));
      const delayMs =
        Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
          ? Math.min(retryAfterHeader * 1000, 5000)
          : baseDelayMs * Math.pow(2, attempt) + Math.floor(Math.random() * 150);

      await new Promise((resolve) => setTimeout(resolve, delayMs));
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt === maxRetries) break;
      const delayMs = baseDelayMs * Math.pow(2, attempt) + Math.floor(Math.random() * 150);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError || new Error(`Upstream request failed after ${maxRetries + 1} attempts`);
}

module.exports = {
  fetchWithRetry,
  RETRYABLE_STATUSES
};
