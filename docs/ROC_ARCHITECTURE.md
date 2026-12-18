# ROC — ARCHITECTURE & 100M SCALE ROADMAP (LAZARUS V3)

**Architecture Principle:** Keep current stack simple, stateless, and reliable today; design clear seams for 1M → 10M → 100M scale without premature overengineering.

---

## 1. Current Verified Architecture (Single-Region Launch)

```
React 19 + Vite 7 (Code-Split SPA, Vercel-ready)
        │  HTTPS / JSON + Bearer JWT
        ▼
Express 5 API (Stateless HTTP + Dockerized non-root node:22-alpine)
  ├── Security headers + X-Request-Id + Structured JSON logs
  ├── Rate Limiters (global, auth, oauth, ai)
  ├── RBAC + Anti-IDOR Ownership Guards
  ├── OAuth State Manager (HMAC-SHA256 + Single-Use Nonce)
  ├── Token Service (AES-256-GCM + AAD + Key Rotation)
  ├── Sync Service (Atomic Upserts + Historical Snapshots)
  └── Deterministic 4-Factor Matching Engine
        │  Prisma ORM 6 (12 additive performance indexes)
        ▼
Neon PostgreSQL (Serverless Postgres, SSL)
```

---

## 2. Scale Evolution Path (Honest Distinction)

| Stage | Target Users | Required Changes | Cost Posture |
| :--- | :--- | :--- | :--- |
| **Current (Verified)** | 0 – 50K | Single Express container, Neon free tier, in-memory rate limiter/nonces, route code-splitting | **$0 / free tiers** |
| **Stage 1** | 50K – 1M | Horizontal API replicas, Redis (rate limits, OAuth nonces, hot profile/media-kit cache), PgBouncer pooling, durable sync queue | Low / managed free-to-starter |
| **Stage 2** | 1M – 10M | Postgres read replicas, CDN edge caching for public `/media-kit/:id`, time-series partitioning on `creator_metric_snapshots` and `audit_logs`, OpenTelemetry tracing | Paid cloud required |
| **Stage 3** | 10M – 100M | Multi-region active-active API gateways, dedicated search engine (OpenSearch/Meilisearch) for creator discovery, event-driven ingestion workers, sharded snapshot warehouse | Enterprise cloud required |

*No scalability beyond Stage 0 has been claimed as load-tested.*
