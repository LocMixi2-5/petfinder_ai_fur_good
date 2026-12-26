# TajaEkor v2.0.0 verification

Local verification on Windows with Node 22.19 and Google Chrome 159.0.8154.113. No deployment or live payments.

| Check | Result |
| --- | --- |
| Web and Worker builds | Passed |
| Wrangler dry-run | Passed with the SQLite Ledger binding |
| Unit and runtime tests | 46 passed, 0 skipped, 0 failed |
| Chrome and Playwright | All checks passed with zero page errors, external app requests or demo model fallbacks |
| Catalog | 24 dogs, 24 cats, 15 states, 6,144 INT8 bytes, no re-embedding |
| MMAS | Maximum absolute progress or score residual 3.34 × 10⁻¹¹ or less. Exact spillover and both portfolio summaries matched |

## Care outcomes

For the [reference case](../contracts/mmas_golden_vectors.json) outside Klang Valley, RM 2,000 gross provided RM 1,840 for care. The optimizer distributed RM 25 tranches with a 20% cap per pet. The reference static strategy ranked by risk without a cap. These are simulated funding outcomes.

| Measure | MMAS | Static |
| --- | ---: | ---: |
| Completed milestones | 44 | 17 |
| High-risk milestones | 25 | 17 |
| Unique pets | 34 | 6 |
| Care-days | 1,338 | 681 |
| Stranded balance | RM 140 | RM 1,315 |
| Funding Gini | 0.5555 | 0.8731 |
| Overfunding | RM 0 | RM 0 |

After two simulated pledges in Chrome, MMAS completed 23 more goals than the static comparison. The board leader changed from Tempe to Rendang after the board pledge and persisted across reload. The runtime tests exercised all five routes, simultaneous gifts, rejected CSR traffic, explicit commits, pool top-ups and the RM 50,000 upper bound.

## Browser checks

Forced WASM on the installed ONNX files gave the following session times in the final run.

| Session | First inference | Median of five warm uploads |
| --- | ---: | ---: |
| Model 0 | 110.1 ms | 32.9 ms |
| Model 1 | 124.4 ms | 76.8 ms |

The first full analysis including model loading and setup took 2,028.5 ms. Warm analysis took 123.6 ms at the median. Measurements exclude image decoding and vary with machine load. Chrome automatically selected WASM on SwiftShader. The separate WebGPU integration run used SwiftShader with adapter metadata overridden to exercise real compute dispatches. Physical GPU performance was untested.

The synthetic invoice received 94.56% non-pet probability and produced no twin or certificate. Pet uploads set the species automatically. The suite verified English and Malay certificate text, 1080 × 1350 output, translated checkout DOM changes, five viewport widths in both languages, embedded rescuer tools and duplicate and bot checks. It independently recomputed the CSR JSON digest and checked the PNG dimensions. SHA-256 provides an integrity check only.

The installed adoption export contains only global calibration. Tests supplied regional knots separately to check both Mondrian routes and missing-region fallback. The matching convention and reproduction steps are in the [Worker notes](../worker/README.md) and [web guide](../web/README.md).
