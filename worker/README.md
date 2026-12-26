# TajaEkor edge API

Use `npm --prefix worker ci`, `npm --prefix worker run build` and `npm --prefix worker run dev` from the repository root. Wrangler uses `wrangler.toml` and a SQLite-backed Durable Object called `LEDGER`. The build checks types and produces an ES module at `worker/dist/index.js`. The Worker bundles the shared TypeScript evaluators, contract, fraud model and synthetic catalog by relative path. Keep the web and contract directories available at build time.

The five [contract](../contracts/model_contract.json) routes share one serialized demo ledger. Configure same-origin routing for the web app.

| Route | Behavior |
| --- | --- |
| POST `/api/v1/pledges/simulate` | Validates the tier, exact amount, method, catalog ID and ten telemetry fields. Scores Model 4. Only approved pledges allocate funds. The first approved use of a new referral code from an IP may add a simulated RM 2 match. The demo remembers up to 512 prior codes per IP for 24 hours. |
| POST `/api/v1/listings/check-duplicate` | Accepts 16 hex characters and up to 64 text shingle digests. Compares against up to 64 recent distinct submissions. Distances up to six flag possible reuse. No previous image yields distance 64. |
| GET `/api/v1/metrics/impact` | Sums approved gross gifts excluding referral matches, counts distinct funded catalog pets at or above 40% risk and blocked attempts, and averages optional `X-Inference-Ms` pledge samples. |
| GET `/api/v1/ledger/state` | Reports per-pet deltas, absolute milestone counts, match pool and global outcomes. |
| POST `/api/v1/csr/allocate` | Compares direct MMAS with static risk ranking. Preview by default. Only approved explicit commits change funding. |

## Ledger conventions

The serialized SQLite Durable Object uses a single funding snapshot. Add each delta to the catalog's initial care_raised_myr exactly once. Global completions count newly completed milestones. Gini uses the distribution of new funds. Stranded RM counts money already held in partially funded milestones, including initial balances.

- Individual pledges send 90% to care. The default pool matches the eligible gross pledge 1:1 up to RM 25, limited by funds and open goals. Eligibility follows the initially selected milestone. The RM 2 referral credit is tracked separately. Every completed milestone triggers a fresh MMAS ranking of the remaining funds. If a stale selection is closed or the catalog cannot absorb the net gift, checkout returns HTTP 409.
- Corporate funding reserves 8% for operations. The optimizer distributes RM 25 tranches and applies the cumulative per-pet cap to the net budget. The reference baseline fills the highest-risk pets first without the cap. Both use the same initial snapshot and eligibility filters. A milestone focus only funds that currently active type. Excess beyond eligible demand stays unallocated. A top-up puts the full 92% into the shared pool and shows illustrative comparisons only. The pool's original matching rules remain in effect.
- The JSON download contains `campaign`, `result` and `receipt_hash_sha256`. To verify, parse the file and compute SHA-256 over UTF-8 `JSON.stringify({ campaign, result })` preserving downloaded key order. Compare the lowercase hex digest with the JSON and PNG. This checks integrity only. There is no third-party audit or signature.

The Worker limits each connecting IP to 30 requests in a rolling minute. Model scores below 0.35 approve, scores from 0.35 to below 0.70 require verification, and scores of 0.70 or higher block. A challenge does not unlock a card. The demo has no identity verification service.

The ledger stores simulated receipts, IP-keyed activity, referral codes, photo fingerprints and description digests. It accepts client-reported behavioral counters and supplements them with server-observed activity. These signals are illustrative and can be misleading on shared networks. Data persists in the local or deployed Durable Object. Set retention and access controls before accepting real traffic. No external payment system is connected.
