# PawSpark: Zero-Server-Inference AI Micro-Fundraising & Rescuer Intelligence for PetFinder.my

**Live Demo (24/7):** https://pawspark.pawspark-worker.workers.dev | **GitHub (MIT):** https://github.com/LocMixi2-5/petfinder_ai_fur_good | **Kaggle Notebook:** `[KAGGLE_NOTEBOOK_URL]` | **Demo Video (2m 45s):** `[YOUTUBE_URL]`

## 1. The Shelter Attention Gap & PawSpark's Thesis

Across PetFinder.my's 14,993 historical Malaysian listings, **27.99%** of pets remain unadopted past 100 days (`AdoptionSpeed == 4`). Generic donation feeds reward cute puppies and urban listings while starving older animals and non-Klang-Valley rescuers of care funds—and shelters cannot afford GPU API bills that exceed funds raised.

**PawSpark** is a purely digital, dual-sided fundraising web app and drop-in rescuer widget deployed on **Cloudflare Workers with Static Assets**. Rather than relying on a passive "Donate Now" button, PawSpark converts pet owners' photos into Malaysian archival collectible **PawCards** paired with an AI-matched, hard-to-adopt **Rescue Twin**. Simultaneously, a single-script rescuer widget outputs calibrated adoption-delay risk, itemized care budgets, and exact TreeSHAP tips—guarded by a sub-2 ms edge fraud shield. Across **4 real trained models**, the full deployed bundle is **7.67 MiB** at **$0.00 marginal ML inference cost**.

## 2. Functionality & Dual-Sided User Experience

Uploaded pet photos never leave the user's browser:

- **PawCard Studio & Rescue Twin (Donors):** Users upload any fresh JPG/PNG/WebP locally. In **226 ms median warm WASM** in Chrome (auto-skipping slow software GPUs like SwiftShader; WebGPU also verified with identical predictions), **Model 1** predicts Pawpularity (1–100), 12 photo-composition probabilities, a toggleable **7×7 AI Attention** heatmap + smart-crop, and a 128-d L2 embedding. **Model 2** runs client-side INT8 cosine search across **24 CC0/CC-BY** Malaysian rescue profiles spanning **12 states**, ranking matches by `0.55 * similarity + 0.35 * unadopted_risk_p4 + 0.10 * unmet_care_ratio` with visible `55/35/10` pills so donors fund overlooked lookalikes instead of only popular puppies. An HTML5 Canvas renders an archival **1920×2400 HD** PawCard + Rescue Twin Certificate. Free previews are watermarked; simulated micro-sponsorship shares via **FPX (MY)**, **DuitNow QR**, or **Stripe Sandbox** unlock gold-foil HD PNG downloads. Every card and receipt shows a transparent **90% Shelter / 8% PetFinder Ops / 2% Gateway est.** split plus a `?ref=...` link adding a simulated **RM 2** brand-sponsor match on each visitor's first approved pledge.
- **Drop-In Rescuer Widget (`widget.js`):** Demonstrated on a synthetic PetFinder-style page (zero live scraping), **Model 3** runs pure-TypeScript LightGBM + Isotonic calibration + exact path-dependent TreeSHAP in-browser so shelter staff can check any draft listing's 100-day wait risk, itemized RM/USD care budget, and 3 plain-English improvement tips before posting.
- **Anti-Bot & Scam-Rescuer Shield:** **Model 4** executes on Cloudflare Workers with client-side 64-bit `dHash` photo fingerprinting (Hamming <= 6), 3-word shingle Jaccard overlap, and 30 req/min/IP rate limiting persisted in a SQLite Durable Object. Server-enforced counters govern `<0.35` approved, `0.35–0.70` challenged, and `>=0.70` blocked decisions so spoofed client telemetry cannot drain sponsor pools.
- **Impact & AI Drawer:** Displays live Durable Object ledger totals, all 4 models' footprints/metrics, and an interactive MAU unit-economics calculator.

## 3. Data Science, Leakage Audits & Modeling

**Leakage Audits:** On 9,912 Pawpularity images, an exact 7-chunk pigeonhole `dHash` scan isolated **47 near-duplicate clusters (126 images)** before splitting, guaranteeing **zero** cross-fold duplicates in 5-fold CV. On 14,993 Adoption listings, naive StratifiedKFold inflated ROC-AUC by **+0.0455** (`0.7471` → `0.7926`) via `RescuerID` leakage; all Model 3 evaluations enforce strict nested 5-fold `GroupKFold(groups=RescuerID)`.

**Model 1 — Cross-Family Multi-Teacher Edge Vision (`vision_fp16.onnx`, 6.74 MiB):** We trained two open-licensed teachers from complementary families—**ConvNeXt-Small** (Apache-2.0) and **Swin-Small** (MIT)—whose ensemble reached **18.0292 RMSE** and **0.9115** 12-flag Macro AUC at 224px. Via zero-leakage online fold-matched Multi-Teacher KD (`alpha=0.55`), Multi-Sample Dropout, Mixup, and Differential LR (fixed epochs, zero val peeking), we distilled this ~98M-param ensemble into a **3.37M-param ConvNeXt-Atto** (`convnext_atto.d2_in1k`, Apache-2.0) student. KD cut RMSE by **-0.939** (`19.7121` → **18.7727**), beating even our v1 50M-param single ConvNeXt-Small teacher (`18.8329`).

Our quantization ablation across 200 real PetFinder validation images caught a key edge pitfall: dynamic INT8 emitted WebGPU-unsupported `ConvInteger` ops, ran **3.8× slower** on CPU ORT (`40.83` vs `10.77 ms`), and added `0.844` Pawpularity MAE (`8.51` MAE on v1 MobileNetV3). **Weight-only FP16 storage + FP32 compute** halved size (`13.39` → **6.74 MiB**), achieved **0.00843** Pawpularity MAE, **0.00007** flag MAE, **1.000000** embedding cosine, **0** `ConvInteger` ops, and exact WASM/WebGPU parity in Chrome.

| Model (5-Fold Dup-Grouped CV) | RMSE | Spearman | 12-Flag AUC | Footprint |
|---|---:|---:|---:|---|
| 12-Flag LightGBM Metadata | 20.6033 | 0.023 | — | Metadata baseline |
| Teacher 1: ConvNeXt-Small | 18.6512 | 0.426 | 0.9012 | Server (49.5M) |
| Teacher 2: Swin-Small | 18.3805 | 0.429 | 0.9074 | Server (48.8M) |
| **Teacher Ensemble (T1+T2)** | **18.0292** | **0.457** | **0.9115** | Multi-family (~98M) |
| Student: ConvNeXt-Atto (No KD) | 19.7121 | 0.344 | 0.8883 | 13.39 MiB (FP32) |
| **Student: ConvNeXt-Atto (Multi-KD, FP16)** | **18.7727** | **0.388** | **0.8901** | **6.74 MiB (0.008 MAE; 1.000 cos)** |

**Model 2 — Rescue Twin Retrieval (`twin_index_int8.bin`, 3 KB):** On 2,933 held-out pets from disjoint rescuers, INT8 symmetric quantization achieved **0.999943** cosine fidelity, **95.87%** Same-Species P@5, **51.53%** Color P@5, and **47.20%** Breed P@5.

**Model 3 — Adoption-Delay & Exact TreeSHAP (`adoption_lgbm.json`, 754 KB, 160 trees):** With 20% sentiment dropout for zero-sentiment browser parity, Multimodal-30 lifted nested GroupKFold ROC-AUC from `0.7489` (Tabular-26) to **0.7646 (+/-0.0039)** with zero train-serve drop (`0.7646` zero-sentiment AUC; PR-AUC **0.5507**, Brier **0.1654**, Isotonic ECE **0.0096**, Ordinal QWK **0.4025**). TypeScript inference matches Python within **3.61e-16** max diff; exact TreeSHAP residual is **6.94e-15**. Subgroup audits confirm steady ROC-AUC across Dogs (`0.7706`), Cats (`0.7521`), Puppies/Kittens <=6m (`0.7368`; 21.9% base rate), Adults >6m (`0.7420`; 41.0% base rate), Selangor/KL (`0.7648`; ECE `0.0106`), and Other Malaysia States (`0.7460`; 35.1% base rate, n=2,434), while flagging regional calibration drift outside Selangor/KL (ECE `0.0361`).

**Model 4 — Fraud Shield v2 (`fraud_lgbm.json`, 182 KB, 100 trees):** Under 5-fold source-partitioned nested CV across 4 simulated attack regimes plus hard-negative active shelters, Model 4 reached **0.9996 ROC-AUC**, **0.9992 PR-AUC**, **0.0042 Brier** (`6.25e-17` JS parity), **0.83%** realized FPR at the frozen <=1% cutoff, and **0.22%** FPR at the `>=0.70` block policy. Block recall reaches **100%** (full bot), **99.83%** (spoofed rate burst), **96.78%** (referral sybil), and **96.44%** (stolen-photo scam; **98.67%** flagged `>=0.35`). Behavioral sessions are synthetic, while `dHash` distances are anchored to empirical PetFinder JPEG75+10% crop tests (`TPR@<=6 = 27.5%`, random `FPR@<=6 = 0.0%`).

## 4. Counterfactual Funding Impact & Malaysian Viability

**Experiment A** simulated **5 rescuer folds × 40 trials** (200 trials) under an identical 40-gift budget, net shelter caps, and real INT8 embeddings:

| Allocation Policy | Net Shelter Funds to `Speed == 4` | High-Risk Pets >= RM 25 |
|---|---:|---:|
| Naive Donate | 16.93% | 2.12% |
| Popularity Feed | 19.75% | 2.68% |
| Same-Species Cosine-Only | 26.81% | 3.66% |
| **PawSpark (55/35/10)** | **66.86% (+40.04 +/- 5.08 pp lift)** | **11.01% (5.2× Naive)** |

Tiers are purely digital (zero physical merchandise/shipping) and grounded in Malaysian NGO costs: **RM 10 ($2.25)** Shelter Meals Share, **RM 25 ($5.60)** Vax & Deworm Share, and **RM 50 ($11.25)** Spay/Neuter Share. Native FPX and DuitNow QR match Malaysian habits, while the visible 90/8/2 split sustains PetFinder.my transparently.

## 5. Operating Cost & Margin per 1,000 Active Users

Client-side inference (**7.67 MiB** cached bundle) plus `<2 ms` Worker fraud checks yield **$0.00 marginal ML cost**. Cloudflare Workers with Static Assets costs **$0.00** on the free tier and **<=$0.15 (~RM 0.67)** scaled per 1,000 MAU. **Experiment B** models monthly returns (RM 20.50 mean gift):

| Scenario (1,000 MAU) | Conv / Gifts | Gross | Shelter (90%) | Ops (8%) | Gateway (2%) | Net Surplus |
|---|---:|---:|---:|---:|---:|---:|
| Conservative | 1.5% / 15 | RM 307.50 | RM 276.75 | RM 24.60 | RM 6.15 | **RM 23.93** |
| Base | 3.0% / 30 | RM 615.00 | RM 553.50 | RM 49.20 | RM 12.30 | **RM 48.53** |
| Optimistic | 4.5% / 45 | RM 922.50 | RM 830.25 | RM 73.80 | RM 18.45 | **RM 73.13** |

Even at 1.5% conversion (98.5% free users), PetFinder.my nets **RM 23.93** surplus per 1,000 MAU after scaled hosting while sending **RM 276.75** directly to shelters.

## 6. Transparency, Limitations & Production Path

**Simulated Hooks & Licensing:** With zero scraping or live requests to `petfinder.my`, this deployment simulates FPX, DuitNow QR, Stripe Sandbox, the RM 2 sponsor match, 24 CC0/CC-BY demo profiles, and the synthetic listing demo. Code is MIT-licensed; documentation is CC BY 4.0.

**Honest Limitations:** (1) Model 3 shows regional calibration drift outside Selangor/KL (ECE `0.0361` vs `0.0106`); production should fit state-stratified calibrators. (2) Model 4's behavioral logs are synthetic alongside empirical `dHash` pools, so production rollout should start in shadow mode. (3) 64-bit `dHash` catches 27.5% of heavy JPEG75+10% crops (0.0% FPR); pairing `dHash` with Model 1's 128-d embeddings will catch heavier edits. Swapping the 24 demo profiles for PetFinder.my's verified shelter API and licensed Malaysian payment gateways completes zero-GPU production launch.
