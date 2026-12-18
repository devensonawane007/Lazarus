/**
 * Memory-bounded sliding-window rate limiter middleware.
 * Sends standard RateLimit-* and Retry-After headers.
 * Designed for single-node & multi-replica deployments (swap store for Redis at 100M scale).
 */

const stores = [];

function getClientKey(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || "unknown";
}

function createRateLimiter({
  windowMs = 60 * 1000,
  max = 120,
  message = "Too many requests. Please slow down and try again later.",
  keyGenerator = getClientKey,
  skip = () => false,
  maxStoreSize = 50000
} = {}) {
  const hits = new Map();
  stores.push({ hits, windowMs });

  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (now >= entry.resetAt) {
        hits.delete(key);
      }
    }
  }, Math.min(windowMs, 5 * 60 * 1000));
  if (cleanupInterval.unref) cleanupInterval.unref();

  return (req, res, next) => {
    if (skip(req)) return next();

    const now = Date.now();
    const key = keyGenerator(req);
    let entry = hits.get(key);

    if (!entry || now >= entry.resetAt) {
      // Bound memory growth under distributed flood
      if (hits.size >= maxStoreSize) {
        const oldestKey = hits.keys().next().value;
        if (oldestKey !== undefined) hits.delete(oldestKey);
      }
      entry = { count: 1, resetAt: now + windowMs };
      hits.set(key, entry);
    } else {
      entry.count += 1;
    }

    const remaining = Math.max(0, max - entry.count);
    const resetSeconds = Math.ceil((entry.resetAt - now) / 1000);

    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(resetSeconds));

    if (entry.count > max) {
      res.setHeader("Retry-After", String(resetSeconds));
      return res.status(429).json({
        success: false,
        message,
        retryAfterSeconds: resetSeconds
      });
    }

    next();
  };
}

// Pre-configured production limiters
const globalLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: Number(process.env.RATE_LIMIT_GLOBAL_MAX) || 200,
  skip: (req) => req.path === "/" || req.path === "/api/health" || req.path === "/api/ready"
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_AUTH_MAX) || 30,
  message: "Too many authentication attempts. Please try again in 15 minutes."
});

const oauthLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_OAUTH_MAX) || 40,
  message: "Too many OAuth connection attempts. Please wait and try again."
});

const aiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: Number(process.env.RATE_LIMIT_AI_MAX) || 20,
  message: "AI request limit reached. Please wait a moment before trying again."
});

module.exports = {
  createRateLimiter,
  globalLimiter,
  authLimiter,
  oauthLimiter,
  aiLimiter
};
