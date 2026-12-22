# PawSpark edge API

Use `npm --prefix worker ci`, `npm --prefix worker run build` and `npm --prefix worker run dev` from the repository root. Wrangler uses `wrangler.toml` and a SQLite-backed Durable Object called `LEDGER`. The build checks types and produces an ES module at `worker/dist/index.js`. The Worker bundles the shared TypeScript evaluators, contract, fraud model and synthetic catalog by relative path. Keep the web and contract directories available at build time.

The three [contract](../contracts/model_contract.json) routes share one serialized demo ledger. Configure same-origin routing for the web app.

| Route | Behavior |
| --- | --- |
| POST `/api/v1/pledges/simulate` | Validates the tier, exact amount, method, catalog ID and ten telemetry fields. Scores Model 4. Only approved pledges allocate funds. The first approved use of a new referral code from an IP may add a simulated RM 2 match. The demo remembers up to 512 prior codes per IP for 24 hours. |
| POST `/api/v1/listings/check-duplicate` | Accepts 16 hex characters and up to 64 text shingle digests. Compares against up to 64 recent distinct submissions. Distances up to six flag possible reuse. No previous image yields distance 64. |
| GET `/api/v1/metrics/impact` | Sums approved gross gifts excluding referral matches, counts distinct funded catalog pets above 40% risk and blocked attempts, and averages optional `X-Inference-Ms` pledge samples. |

The Worker limits each connecting IP to 30 requests in a rolling minute. Model scores below 0.35 approve, scores from 0.35 to below 0.70 require verification, and scores of 0.70 or higher block. A challenge does not unlock a card. The demo has no identity verification service.

The ledger stores simulated receipts, IP-keyed activity, referral codes, photo fingerprints and description digests. It accepts client-reported behavioral counters and supplements them with server-observed activity. These signals are illustrative and can be misleading on shared networks. Data persists in the local or deployed Durable Object. Set retention and access controls before accepting real traffic. No external payment system is connected.
