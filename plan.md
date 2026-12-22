# PetFinder.my - AI Fur Good: Execution Plan

- **Competition:** PetFinder.my - AI Fur Good (Kaggle Hackathon, Dec 15, 2026 – Feb 28, 2027 23:59 UTC)
- **Target Awards:** Main Track (1st \$20k / 2nd \$10k / 3rd \$5k) + Budget Deployment Award (\$5k) + Premium Feature Award (\$5k)
- **Operating Constraint:** \$0.00 dev budget; \$0.00/1,000-user inference cost; near-zero static/edge hosting (Cloudflare Pages + Workers Free Tier); MIT/Apache-2.0 code & model licenses; CC BY 4.0 documentation; zero live scraping of `petfinder.my`.

---

## 1. Product Architecture: Dual-Sided Zero-Server-Inference Fundraising Platform

### Surface A — Pet Owner & Donor Flow ("PawCard Studio & Rescue Twin")
1. User uploads any fresh pet photo in browser (runs locally via ONNX Runtime Web / WebGPU -> WASM fallback; <300ms; no cloud image upload).
2. **Model 1 (Distilled Multi-Task Vision ONNX)** outputs:
   - Pawpularity Engagement Score (0–100)
   - 12 photo-composition diagnostics (`Subject Focus`, `Eyes`, `Face`, `Near`, `Action`, `Accessory`, `Group`, `Collage`, `Human`, `Occlusion`, `Info`, `Blur`)
   - Attention-guided smart crop box & actionable photo tips
   - 128-d L2-normalized appearance embedding
3. **Model 2 (Client-Side Rescue Twin Matcher)** searches a compact quantized embedding index of rescue pets (derived from Adoption Prediction dataset / synthetic demo profiles, filterable by Malaysia state) weighted by **Model 3's unadopted-risk score (`P(AdoptionSpeed == 4)`)**, surfacing a high-need lookalike rescue pet.
4. **Monetization Hook:** Generates a live collectible **PawCard + Rescue Twin Certificate** via HTML5 Canvas (\$0 GPU cost). Free preview with watermark; micro-sponsorship tiers (**RM 10 / \$2.50** = 1 week of food, **RM 25 / \$5.50** = vaccination + deworming, **RM 50 / \$11** = spay/neuter care) unlock HD export + verified Care Impact badge via simulated FPX / DuitNow QR / Stripe sandbox checkout.
5. **Viral Loop:** Shareable referral card (`?ref=...`) unlocks simulated brand-sponsored micro-matching grants (RM 2 per verified pledge/share), guarded by **Model 4**.

### Surface B — Drop-in PetFinder.my Widget ("Smart Care Campaign Optimizer")
- Standalone `<script>` / iframe embed demonstrated on a PetFinder-style test listing page (using starter + synthetic profiles; zero live scraping).
- Shelter or individual rescuer inputs a fresh rescue photo + tabular listing fields (species, breed, age, vaccination/deworming/sterilization/health status, state, description).
- **Model 3 (Calibrated Adoption-Delay & Care-Need Model)** outputs:
  - Calibrated `P(Unadopted > 100 days)` (`AdoptionSpeed == 4`) and expected shelter stay tier
  - Exact SHAP-style local feature attributions (compiled LightGBM `pred_contrib` in JS/WASM) diagnosing why the listing risks slow adoption
  - Auto-itemized micro-funding goal in RM/USD derived directly from missing medical/care attributes (`Vaccinated`, `Dewormed`, `Sterilized`, `Health`, expected feeding days)
- **Risk-Aware Capital Allocator:** Routes Rescue Twin matches and sponsor-matched pools toward high-risk (`Speed == 4`), underfunded listings rather than letting already-popular puppies absorb all funds.

### Surface C — Anti-Bot & Scam-Rescuer Fraud Shield
- **Model 4** scores every sponsor-match claim, referral event, and new rescuer campaign submission in <2ms on Cloudflare Workers / client-side.
- Combines calibrated LightGBM behavioral/telemetry fraud classifier (burst rate, inter-arrival variance, session entropy, pledge velocity) with perceptual image hashing (`dHash`/`pHash`) to flag recycled/stolen pet photos across fake rescuer accounts.

---

## 2. Data Science & ML Pipeline (Public Kaggle Notebook — 30% Rubric Weight)

All training, validation, calibration, ablation, counterfactual simulation, and model export execute end-to-end inside a single reproducible **Public Kaggle Notebook** on Kaggle free GPU (T4x2 / P100), attaching the two official starter datasets:
1. `petfinder-pawpularity-score` (9,912 labeled pet photos + 12 binary flags + Pawpularity score)
2. `petfinder-adoption-prediction` (14,993 pet profiles + tabular + text + sentiment + image metadata + `RescuerID` + `AdoptionSpeed`)
3. Public bot/click-fraud benchmark dataset + documented synthetic donor/bot event generator (fixed seed, explicit assumptions)

### Validation & Scientific Rigor Standards
- **Model 1 (Vision Multi-Task + Distillation):**
  - Split: 5-fold StratifiedKFold on binned `Pawpularity`.
  - Baselines: (a) Tabular 12-flag Ridge/LightGBM only, (b) Teacher backbone (e.g., `convnext_small` / `eva02` Apache-2.0) vs Student (`mobilenetv3_large_100` / `convnext_atto` / `efficientvit` Apache-2.0) trained with joint RMSE + BCE (12 flags) + knowledge distillation loss.
  - Metrics: OOF RMSE, Spearman rho, Macro ROC-AUC across 12 composition flags, ONNX FP32 vs FP16 vs INT8 size/latency/RMSE Pareto table.
- **Model 2 (Rescue Twin Retrieval):**
  - 128-d L2-normalized embeddings quantized to INT8 (~1–2 MB index for demo catalog); validated via species/breed/color Precision@5 and Recall@5 on held-out profiles + client-side search latency benchmark (<5ms).
- **Model 3 (Adoption-Delay Risk & Care-Need Model):**
  - Split: Strict **5-fold `GroupKFold(groups=RescuerID)`** to prevent rescuer leakage (explicitly contrasted against naive StratifiedKFold to prove leakage prevention!).
  - Features: Tabular attributes + Malaysia state statistics (out-of-fold encoded) + compact TF-IDF SVD text/sentiment features + OOF Vision embeddings & Pawpularity score.
  - Baselines: Logistic Regression / tabular-only LightGBM -> Multimodal LightGBM -> Isotonic/Platt probability calibration.
  - Metrics: Quadratic Weighted Kappa (QWK), ROC-AUC & PR-AUC for `AdoptionSpeed == 4`, Brier score & Expected Calibration Error (ECE) pre/post calibration, subgroup error analysis (Dog vs Cat, Senior vs Puppy/Kitten, Klang Valley vs other states).
  - Counterfactual Allocation Simulation: Compare Naive "Donate Now" vs Popularity-Ranked vs Risk-Aware Rescue-Twin Allocator on funding coverage of `Speed == 4` pets, Gini fairness index, and total simulated RM raised.
- **Model 4 (Anti-Bot & Duplicate-Photo Fraud Shield):**
  - Split: Time/group-aware train/val split.
  - Metrics: PR-AUC, ROC-AUC, Recall at <=1% False Positive Rate (protecting legitimate donors), pHash collision/near-duplicate detection ROC on cropped/compressed pet photos.
- **Artifact Export:** Single export cell outputs compact web-ready bundle (`vision_int8.onnx`, `adoption_lgbm.json`, `fraud_lgbm.json`, `twin_index_int8.bin`, `metrics_summary.json`) totaling <15 MB.

---

## 3. Web App & Deployment Architecture (20% UX + 10% Cost + \$5k Budget Award)

- **Frontend:** Vite + React + TypeScript + Tailwind CSS (MIT license), `onnxruntime-web` (WebGPU with automatic WASM fallback), HTML5 Canvas PawCard renderer, responsive mobile-first design (Malaysia users are heavily mobile!).
- **Embeddable Widget:** Self-contained `<iframe / script>` PetFinder.my Listing Optimizer widget + simulated PetFinder listing demo page.
- **Edge Backend:** Cloudflare Pages (static hosting) + Cloudflare Workers + D1/KV (simulated checkout ledger, referral tracking, edge Model 4 bot filter, rate limiting).
- **Unit Economics Table (Verified in Notebook + Writeup):**
  - Marginal ML inference cost / 1,000 active users: **\$0.00**
  - Monthly hosting cost / 1,000 active users: **\$0.00** (Free Tier) / **<\$0.20** scaled estimate
  - Expected funds raised / 1,000 active users: Conservative (Low / Base / High conversion sensitivity table) showing net positive fundraising margin >95% before payment gateway fees.

---

## 4. 9-Week Execution Schedule (Dec 22, 2026 – Feb 28, 2027)

| Phase | Dates | Deliverable | Verification Gate |
|---|---|---|---|
| **Phase 1: Repo & Data Setup** | Dec 22 – Dec 27 | Project scaffold in `d:\work\petfinder_ai_fur_good`, EDA & leakage audit Notebook on Kaggle | Notebook runs end-to-end on Kaggle; baseline CV numbers locked |
| **Phase 2: Vision & Retrieval (Models 1 & 2)** | Dec 28 – Jan 07 | Teacher -> Student distilled multi-task vision model + ONNX INT8/FP16 export + Rescue Twin index | ONNX loads in browser <300ms; RMSE/AUC/size Pareto table verified |
| **Phase 3: Adoption Risk, Allocator & Fraud (Models 3 & 4)** | Jan 08 – Jan 18 | GroupKFold LightGBM + calibration + SHAP export + counterfactual simulation + bot/pHash detector | All 4 models exported <15 MB; zero-leakage CV & ablation tables complete |
| **Phase 4: Web App, PawCard Studio & PetFinder Widget** | Jan 19 – Feb 04 | Full live frontend + browser ONNX inference + Canvas PawCard + simulated FPX/DuitNow/Stripe + embeddable widget + Cloudflare Pages/Workers deploy | Fresh-photo & fresh-profile E2E tests pass on desktop + mobile; zero console/runtime errors |
| **Phase 5: Stress Test & Polish** | Feb 05 – Feb 14 | Edge-case testing (blurry/non-pet/huge images, slow CPU WASM fallback, bot-burst demo toggle, Malaysian RM/USD UX polish) | 100% uptime & reproducibility audit; clean public GitHub repo (no competition raw data committed) |
| **Phase 6: Writeup, Video & Submission** | Feb 15 – Feb 24 | <=1,500-word Kaggle Writeup + <=3-min fresh-input YouTube walkthrough + cover/screenshots + final Public Kaggle Notebook run | Final submission live 4 days ahead of Feb 28 deadline; stays online through Apr 30, 2027 |

---

## 5. Compliance Checklist (Hard Rules)
- [ ] Zero scraping or automated requests to live `petfinder.my`.
- [ ] Zero raw Competition Data files committed to public GitHub repository.
- [ ] Zero API keys or private credentials in Writeup, GitHub, or attached Notebook.
- [ ] OSI-approved license (`MIT` or `Apache-2.0`) in GitHub repo; `CC BY 4.0` for writeup/docs; all pretrained backbones verified Apache-2.0/MIT.
- [ ] Live demo stays online through April 30, 2027.
- [ ] Kaggle Writeup <= 1,500 words + YouTube video <= 3 minutes + attached end-to-end Public Kaggle Notebook + live project link + public GitHub link.
