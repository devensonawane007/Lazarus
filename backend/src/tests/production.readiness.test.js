const assert = require("assert");
const http = require("http");
const {
  isValidEmail,
  validatePassword,
  clampPagination,
  isValidHttpUrl,
  parseStringArray,
  safeBigIntReplacer
} = require("../utils/validate");
const { createRateLimiter } = require("../middleware/rateLimit.middleware");

function httpRequest(server, method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: addr.port,
        path,
        method,
        headers: {
          "Content-Type": "application/json",
          ...(payload ? { "Content-Length": Buffer.byteLength(payload) } : {}),
          ...headers
        }
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => (raw += chunk));
        res.on("end", () => {
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch {
            json = raw;
          }
          resolve({ status: res.statusCode, headers: res.headers, body: json });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runProductionReadinessTests() {
  console.log("=================================================");
  console.log("🛡️  RUNNING PRODUCTION READINESS & SECURITY TESTS");
  console.log("=================================================\n");

  // -------------------------------------------------------------
  // 1. UNIT TESTS: VALIDATORS & BIGINT SERIALIZATION
  // -------------------------------------------------------------
  console.log("--- [1] Input Validators & Safe BigInt JSON ---");
  assert.strictEqual(isValidEmail("founder@lazarus.io"), true);
  assert.strictEqual(isValidEmail("not-an-email"), false);
  assert.strictEqual(isValidEmail("a@b.c"), false);
  assert.strictEqual(isValidEmail(12345), false);

  assert.strictEqual(validatePassword("short").valid, false);
  assert.strictEqual(validatePassword("StrongPass123!").valid, true);
  assert.strictEqual(validatePassword("a".repeat(200)).valid, false);

  const clamped = clampPagination({ page: "-5", limit: "999999" }, { defaultLimit: 20, maxLimit: 100 });
  assert.strictEqual(clamped.page, 1);
  assert.strictEqual(clamped.limit, 100);
  assert.strictEqual(clamped.skip, 0);

  assert.strictEqual(isValidHttpUrl("https://youtube.com/@lazarus"), true);
  assert.strictEqual(isValidHttpUrl("javascript:alert(1)"), false);
  assert.strictEqual(isValidHttpUrl("ftp://example.com"), false);

  assert.deepStrictEqual(
    parseStringArray([" Tech ", "tech", "AI", "", 42], { caseTransform: "lower" }),
    ["tech", "ai"]
  );

  const bigJson = JSON.stringify({ views: BigInt("9007199254740993") }, safeBigIntReplacer);
  assert.strictEqual(bigJson, '{"views":"9007199254740993"}');
  console.log("✅ Validators, pagination clamping & BigInt replacer verified");

  // -------------------------------------------------------------
  // 2. UNIT TEST: SLIDING-WINDOW RATE LIMITER
  // -------------------------------------------------------------
  console.log("\n--- [2] Rate Limiter Enforcement ---");
  const limiter = createRateLimiter({ windowMs: 60000, max: 2 });
  const makeMockRes = () => {
    const hdrs = {};
    return {
      headers: hdrs,
      statusCode: 200,
      payload: null,
      setHeader(k, v) { hdrs[k] = v; },
      status(code) { this.statusCode = code; return this; },
      json(data) { this.payload = data; return this; }
    };
  };
  const mockReq = { ip: "203.0.113.10", headers: {} };
  let passed = 0;
  limiter(mockReq, makeMockRes(), () => passed++);
  limiter(mockReq, makeMockRes(), () => passed++);
  const blockedRes = makeMockRes();
  limiter(mockReq, blockedRes, () => passed++);

  assert.strictEqual(passed, 2);
  assert.strictEqual(blockedRes.statusCode, 429);
  assert(blockedRes.headers["Retry-After"], "Must send Retry-After header");
  assert.strictEqual(blockedRes.headers["RateLimit-Remaining"], "0");
  console.log("✅ Rate limiter enforces 429 + Retry-After + RateLimit-* headers");

  // -------------------------------------------------------------
  // 3. HTTP INTEGRATION TESTS AGAINST EXPRESS APP
  // -------------------------------------------------------------
  console.log("\n--- [3] HTTP Security Headers, Health & Route Guards ---");
  process.env.NODE_ENV = "test";
  const app = require("../server");
  const server = app.listen(0);

  try {
    const health = await httpRequest(server, "GET", "/api/health");
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.body.status, "healthy");
    assert.strictEqual(health.headers["x-content-type-options"], "nosniff");
    assert.strictEqual(health.headers["x-frame-options"], "DENY");
    assert.strictEqual(health.headers["x-powered-by"], undefined);
    assert(health.headers["x-request-id"], "Must attach X-Request-Id header");
    console.log("✅ /api/health, security headers & X-Request-Id verified");

    // Privilege escalation check: self-registration as ADMIN must be blocked
    const adminAttempt = await httpRequest(server, "POST", "/api/auth/register", {
      email: `hacker_${Date.now()}@evil.test`,
      password: "StrongPassword123!",
      name: "Evil Admin",
      role: "ADMIN"
    });
    assert.strictEqual(adminAttempt.status, 403);
    console.log("✅ Privilege escalation blocked: public ADMIN registration rejected (403)");

    // Weak password & bad email checks
    const badEmail = await httpRequest(server, "POST", "/api/auth/register", {
      email: "invalid-email",
      password: "StrongPassword123!",
      name: "Bad Email"
    });
    assert.strictEqual(badEmail.status, 400);

    const weakPwd = await httpRequest(server, "POST", "/api/auth/register", {
      email: "valid_user@example.com",
      password: "123",
      name: "Weak Pwd"
    });
    assert.strictEqual(weakPwd.status, 400);
    console.log("✅ Registration input validation (email + password strength) verified");

    // Unauthenticated legacy match endpoint must return 401 (was previously unauthenticated & crashed)
    const unauthMatch = await httpRequest(server, "GET", "/api/campaigns/match/fake-id");
    assert.strictEqual(unauthMatch.status, 401);
    console.log("✅ Legacy /api/campaigns/match/:creatorId now protected (401)");

    // 404 JSON format
    const notFound = await httpRequest(server, "GET", "/api/does-not-exist");
    assert.strictEqual(notFound.status, 404);
    assert.strictEqual(notFound.body.success, false);
    console.log("✅ Standardized 404 JSON response verified");
  } finally {
    server.close();
  }

  console.log("\n=================================================");
  console.log("🎉 ALL PRODUCTION READINESS TESTS PASSED!");
  console.log("=================================================\n");
}

if (require.main === module) {
  runProductionReadinessTests().catch((err) => {
    console.error("❌ Production readiness test failed:", err);
    process.exit(1);
  });
}

module.exports = runProductionReadinessTests;
