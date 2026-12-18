const crypto = require("crypto");

/**
 * Helmet-grade security headers & request ID middleware.
 * Zero external dependencies, safe for Express 5 JSON APIs.
 */
function securityHeaders(req, res, next) {
  // Hide framework fingerprint
  res.removeHeader("X-Powered-By");

  // Request correlation ID for distributed tracing & support tickets
  const incomingId = req.headers["x-request-id"];
  const requestId =
    typeof incomingId === "string" && /^[a-zA-Z0-9_-]{8,64}$/.test(incomingId)
      ? incomingId
      : crypto.randomUUID();
  req.id = requestId;
  res.setHeader("X-Request-Id", requestId);

  // Core security headers
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-XSS-Protection", "0");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=()"
  );
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
  );

  // Enforce HTTPS transport in production
  if (process.env.NODE_ENV === "production") {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains; preload"
    );
  }

  next();
}

/**
 * Lightweight structured HTTP request logger with secret-safe paths.
 */
function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    if (process.env.NODE_ENV === "test") return;
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const safePath = req.originalUrl.split("?")[0];
    const log = {
      level: res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
      reqId: req.id,
      method: req.method,
      path: safePath,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
      ts: new Date().toISOString()
    };
    console.log(JSON.stringify(log));
  });
  next();
}

module.exports = {
  securityHeaders,
  requestLogger
};
