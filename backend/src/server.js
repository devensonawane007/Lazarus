const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");

// Load environment variables before importing modules that inspect process.env
dotenv.config();

const prisma = require("./db/prisma");
const { errorHandler, notFoundHandler } = require("./middleware/error.middleware");
const { securityHeaders, requestLogger } = require("./middleware/security.middleware");
const { globalLimiter, authLimiter, oauthLimiter, aiLimiter } = require("./middleware/rateLimit.middleware");
const { safeBigIntReplacer } = require("./utils/validate");

// Routes
const authRoutes = require("./routes/auth.routes");
const creatorRoutes = require("./routes/creator.routes");
const brandRoutes = require("./routes/brand.routes");
const integrationRoutes = require("./routes/integration.routes");
const collaborationRoutes = require("./routes/collaboration.routes");
const notificationRoutes = require("./routes/notification.routes");
const adminRoutes = require("./routes/admin.routes");
const projectRoutes = require("./routes/project.routes");
const investmentRoutes = require("./routes/investment.routes");
const escrowRoutes = require("./routes/escrow.routes");
const aiRoutes = require("./routes/ai.routes");

// Controllers for backward compatibility mappings
const creatorController = require("./controllers/creator.controller");
const investmentController = require("./controllers/investment.controller");
const { authenticate } = require("./middleware/auth.middleware");

const app = express();
const PORT = process.env.PORT || 5000;

// Behind reverse proxies (Render, Railway, Fly, Cloud Run, Nginx)
app.set("trust proxy", 1);
// Disable X-Powered-By header
app.disable("x-powered-by");
// Prevent BigInt serialization crashes on Prisma BigInt columns
app.set("json replacer", safeBigIntReplacer);

// Security headers, request correlation ID & structured logging
app.use(securityHeaders);
app.use(requestLogger);

// Multi-origin CORS allowlist (comma-separated FRONTEND_URL / ALLOWED_ORIGINS)
const allowedOrigins = (process.env.ALLOWED_ORIGINS || process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow same-origin / server-to-server / curl requests without Origin header
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, "");
      if (allowedOrigins.includes(normalized) || allowedOrigins.includes("*")) {
        return callback(null, true);
      }
      return callback(new Error(`CORS policy blocked origin: ${origin}`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id", "RateLimit-Limit", "RateLimit-Remaining", "RateLimit-Reset", "Retry-After"]
  })
);

app.use(express.json({ limit: "5mb" })); // Support base64 MOU signatures with safe cap

// Liveness Health Check (fast, no DB query)
const healthPayload = () => ({
  name: "Lazarus V3 — Creator Studio & Opportunity Network",
  status: "healthy",
  version: "3.0.0",
  uptimeSeconds: Math.round(process.uptime()),
  timestamp: new Date().toISOString()
});

app.get("/", (_req, res) => res.json(healthPayload()));
app.get("/api/health", (_req, res) => res.json(healthPayload()));

// Readiness Probe (verifies Neon PostgreSQL connectivity)
app.get("/api/ready", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      success: true,
      status: "ready",
      database: "connected",
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(503).json({
      success: false,
      status: "not_ready",
      database: "disconnected",
      timestamp: new Date().toISOString()
    });
  }
});

// Global API rate limiter
app.use("/api", globalLimiter);

// Primary Modular API Routes
app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/creator", creatorRoutes);
app.use("/api/brand", brandRoutes);
app.use("/api/integrations", oauthLimiter, integrationRoutes);
app.use("/api/collaborations", collaborationRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/investments", investmentRoutes);
app.use("/api/escrow", escrowRoutes);
app.use("/api/ai", aiLimiter, aiRoutes);

// -------------------------------------------------------------
// Backward Compatibility Route Aliases
// -------------------------------------------------------------
app.post("/api/contribute", authenticate, investmentController.contribute);
app.post("/api/simulate-revenue", authenticate, investmentController.simulateRevenue);
app.get("/api/campaigns/match/:creatorId", authenticate, creatorController.getMatchedCampaigns);
app.post("/api/campaign/apply", authenticate, creatorController.applyToCampaign);

// Error Handling
app.use(notFoundHandler);
app.use(errorHandler);

// Start Server with graceful shutdown
let server;
if (process.env.NODE_ENV !== "test") {
  server = app.listen(PORT, () => {
    console.log(`🚀 Lazarus V3 backend running on http://localhost:${PORT}`);
  });

  const shutdown = async (signal) => {
    console.log(`\nReceived ${signal}. Gracefully shutting down...`);
    server.close(async () => {
      try {
        await prisma.$disconnect();
        console.log("Database connections closed cleanly.");
      } catch (err) {
        console.error("Error disconnecting Prisma:", err.message);
      }
      process.exit(0);
    });
    // Force exit after 10s if hanging connections remain
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

module.exports = app;
