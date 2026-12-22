# PawSpark — Zero-Server-Inference Digital Fundraising for PetFinder.my

Open-source submission workspace for **PetFinder.my - AI Fur Good** (Kaggle Hackathon).

PawSpark is a dual-sided digital fundraising platform and drop-in PetFinder.my widget powered by **four browser- and edge-executed ML models** (ONNX Runtime Web / WebGPU + WASM fallback + compact LightGBM JSON trees), delivering **\$0.00 marginal inference cost** and near-zero static/edge hosting on Cloudflare Pages + Workers.

## Architecture Overview

1. **Model 1 — Distilled Multi-Task Vision ONNX (`vision_int8.onnx`):**
   Predicts PetFinder Pawpularity score (0–100), 12 interpretable photo-composition diagnostics, attention-guided smart crop hints, and a 128-d appearance embedding directly in the browser (<300 ms).
2. **Model 2 — Client-Side Rescue Twin Matcher (`twin_index_int8.bin`):**
   Matches uploaded pet photos to high-need, hard-to-adopt rescue pets (`P(Unadopted > 100d)` weighted), generating shareable HTML5 Canvas **PawCards** that convert micro-sponsorships (RM 10 / 25 / 50) directly into itemized shelter care milestones.
3. **Model 3 — Calibrated Adoption-Delay & Care-Need Model (`adoption_lgbm.json`):**
   Trained with strict `GroupKFold(groups=RescuerID)` to prevent rescuer leakage; predicts calibrated `P(AdoptionSpeed == 4)`, local SHAP-style feature attributions, and transparent micro-funding care budgets inside an embeddable PetFinder.my rescuer widget.
4. **Model 4 — Anti-Bot & Scam-Rescuer Shield (`fraud_lgbm.json` + `dHash`):**
   Runs in <2 ms on Cloudflare Workers / client-side to filter bot abuse of sponsor-matched pools and detect recycled pet photos across fake rescuer listings.

## Repository Layout

- `contracts/` — Shared model I/O schema (`model_contract.json`) binding ML exports to Web/Worker runtime.
- `notebooks/` — End-to-end reproducible Kaggle Notebooks (EDA, CV baselines, training, calibration, counterfactual simulation, ONNX/JSON export).
- `ml/` — Python training, distillation, calibration, and export utilities.
- `web/` — Mobile-first Vite + React + TypeScript web app (`onnxruntime-web`, Canvas PawCard Studio, PetFinder embeddable widget demo).
- `worker/` — Cloudflare Workers edge API (simulated FPX/DuitNow/Stripe pledge ledger, referral tracking, edge Model 4 anti-bot guard).
- `tests/` & `audit/` — Automated E2E tests, edge-case stress tests, and statistical/rubric audits.

## Compliance & Licenses

- **Code:** MIT License (see `LICENSE`).
- **Documentation & Writeup:** CC BY 4.0.
- **Data Rule:** No raw PetFinder competition data is committed to this repository; notebooks read datasets directly from Kaggle input mounts. Zero live scraping or requests to `petfinder.my`.
