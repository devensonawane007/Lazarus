# ROC — MARKET & COMPETITIVE INTELLIGENCE (LAZARUS V3)

**Research Date:** December 19, 2026  
**Source Method:** Web competitive research across GRIN, Aspire, Modash, CreatorIQ, and Reddit creator/marketer discussions.

---

## 1. Competitive Landscape

| Platform | Primary Customer | Pricing Transparency | Typical Cost | Verified Complaints / Gaps |
| :--- | :--- | :--- | :--- | :--- |
| **GRIN** | DTC Shopify brands & gifting teams | Partial | ~$200–$1,500/mo + 5–20% wallet handling fees | Weaker native discovery; hidden deposit/transaction fees; steep setup curve. |
| **Aspire** (AspireIQ) | Inbound creator marketplaces & UGC | Gated (demo required) | ~$15K–$36K+/yr + ~8.5% payout handling | Opaque pricing; project caps; noisy inbound applicant quality. |
| **Modash** | Data-first discovery & vetting | **Fully public** | ~$199–$499/mo (annual) | Lighter CRM, contract signing & creator-side workflow depth. |
| **CreatorIQ** | Large global enterprises | Gated (demo required) | ~$36K+/yr | Expensive, long onboarding, overkill for independent creators & SMB brands. |

---

## 2. Underserved Creator Pain Points (Evidence from Community Discussions)

1. **The Media Kit Trust Gap:** Most micro-to-mid-tier creators (10k–500k followers) still send Canva PDFs and static screenshots. Brands actively distrust static screenshots because numbers are unverified and immediately stale.
2. **Data Fragmentation:** Multi-platform creators jump constantly between YouTube Studio, Instagram Insights, Twitch Creator Dashboard, and manual spreadsheets.
3. **Platform Historical Amnesia:** Platforms such as Instagram prune deep historical insights after ~90 days, preventing year-over-year performance comparisons.
4. **API Instability & Broken Syncs:** Creators hate dashboards that silently display stale or fake numbers when tokens expire or APIs rate-limit.
5. **Enterprise Gatekeeping:** Existing all-in-one marketplaces price out emerging creators and independent/SMB brands through annual contracts and hidden payout handling fees.

---

## 3. Lazarus V3 Differentiation Strategy

- **Live API-Verified Media Kits (Free Core Wedge):** Replaces untrusted Canva PDFs with a live shareable link (`/media-kit/:id`) backed by official OAuth connections and real timestamps.
- **Permanent Historical Snapshot Archive:** Every sync persists an immutable row in `creator_metric_snapshots`, solving Instagram/platform 90-day data pruning permanently.
- **Honest Connection States:** Explicit UI states (`CONNECTED`, `SYNC_PENDING`, `SYNC_FAILED`, `EXPIRED`, `REVOKED`, `DISCONNECTED`) — never fake live data.
- **Deterministic, Explainable Matching:** 4-factor weighted compatibility score (Niche 35%, Platform 25%, Audience 20%, Engagement 20%) with human-readable rationales instead of opaque black-box scores.
- **Zero-Cost Self-Serve Entry:** Creator-first distribution wedge with transparent open access (no demo gate, no hidden wallet fees).

---

## 4. Organic Growth Loops (Zero Ad Spend)

1. **Shareable Media Kit Backlink Loop:** Every creator sharing `/media-kit/:id` on LinkedIn, X, YouTube bios, and brand outreach emails drives inbound brands directly to Lazarus.
2. **Explainable Campaign Briefs:** Brands inviting creators to apply via Lazarus pull new creators into the verified OAuth ecosystem.
3. **Historical Analytics Retention:** Once a creator accumulates 6–12 months of permanent snapshots, switching cost naturally compounds.
