# ROC — SECURITY & PRIVACY AUDIT (LAZARUS V3)

**Audit Date:** December 19, 2026  
**Branch:** `revival/v3`

---

## 1. Dependency Audit (`npm audit fix`, non-breaking)

### Backend
- **FIXED (Critical):** `proxy-addr` IP spoofing via IPv4-mapped IPv6 subnet.
- **FIXED (High):** `body-parser` DoS advisories (`GHSA-v422-hmwv-36x6`, `GHSA-27r3-jxmh-p828`).
- **FIXED (High):** `path-to-regexp` ReDoS advisories (`GHSA-j3q9-mxjg-w52f`, `GHSA-27v5-c462-wpq7`).
- **FIXED (Moderate):** `qs` DoS advisories.
- **DOCUMENTED (Non-breaking fix unavailable):** `deepmerge-ts` and `effect` (transitive under `@prisma/config` / `prisma@6.19.3` CLI). Fix requires breaking major upgrade to `prisma@7.10.1`. Neither package processes untrusted user HTTP requests at runtime.

### Frontend
- Patched via non-breaking `npm audit fix` targeting `react-router` / `react-router-dom` advisories.

---

## 2. Application Security Controls Verified

| Control | Implementation | Verified By |
| :--- | :--- | :--- |
| Public `ADMIN` self-registration blocked | `normalizePublicRole()` returns `403` | `production.readiness.test.js` |
| Email-only login (no name collision) | `prisma.user.findUnique({ where: { email } })` | `auth.controller.js` |
| Strong password hashing & policy | bcrypt cost `12`, 8–128 chars | `production.readiness.test.js` |
| Prod `JWT_SECRET` fail-fast | Throws on startup if missing/default/`<32` chars | `auth.middleware.js` |
| OAuth CSRF & replay defense | HMAC-SHA256 + 24B nonce + 10m TTL + single-use | `integrations.youtube.test.js` |
| OAuth token encryption at rest | AES-256-GCM atomic bundle + account AAD binding | `integrations.youtube.test.js` |
| Social account hijacking defense | Cross-creator `platformAccountId` returns `409` | `integrations.youtube.test.js` |
| RBAC & Anti-IDOR ownership | Role guards + profile ownership checks | `auth.rbac.idor.test.js` |
| Rate limiting | Sliding-window (`global`, `auth`, `oauth`, `ai`) | `production.readiness.test.js` |
| HTTP Security headers | `nosniff`, `DENY`, `CSP`, `HSTS` (prod), `X-Request-Id` | `production.readiness.test.js` |
| XSS / JS-URL prevention | `isValidHttpUrl()` on deliverables & profile URLs | `production.readiness.test.js` |
| Pagination DoS protection | `clampPagination()` (`maxLimit: 50–100`) | `production.readiness.test.js` |
| GDPR export & delete account | `GET /api/admin/privacy/export`, `DELETE /api/admin/privacy/delete-account` | Verified routes |
| Public media kit PII protection | `generateMediaKit(..., { includePrivate: false })` strips `email` & deal `agreedAmount`/`currency` on public `/api/creator/media-kit/:id` | Fixed & smoke-tested |
| Mock integration prod guard | `POST /api/integrations/connect-mock` returns `403` when `NODE_ENV=production` unless `ALLOW_MOCK_INTEGRATIONS=true` | Fixed |
| Secret hygiene | `backend/.env` untracked & ignored | `git ls-files` |

---

## 3. Remaining External Security Items
- Replace in-memory rate limiter and OAuth nonce cache with Redis in multi-replica production.
- Add automated secret scanning and Dependabot / CI audit workflow in GitHub Actions.
- Enable WAF / DDoS mitigation (e.g., Cloudflare free tier) in front of production domain.
