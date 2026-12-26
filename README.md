# TajaEkor — Finish Every Care Milestone ($0 ML Inference Fundraising & CSR Engine for PetFinder.my)

Open-source submission workspace for **PetFinder.my – AI Fur Good** (Kaggle Hackathon).

- **Live Demo (Cloudflare Workers + SQLite Durable Objects):** https://tajaekor.pawspark-worker.workers.dev
- **Bilingual UI:** English (`EN`) & Bahasa Melayu (`BM`)
- **Deployed ML Bundle:** **`10.39 MiB`** total across 5 models (`$0.00` marginal ML inference cost; zero pet images ever leave the user's browser)

## Why TajaEkor?

Static urgency-weighted rescue recommenders concentrate donations onto 1–2 "superstar" high-risk pets while stranding ~35–40% of donor funds in unfinished, unusable care goals. **TajaEkor** (*Taja* = sponsor + *Ekor* = Malay animal classifier) replaces static ranking with **MMAS (Milestone-Momentum + Cross-Milestone Anti-Starvation + Exact Spillover)** backed by a live Cloudflare Durable Object ledger, pairing **B2C Finish-Line Care Sponsorship & Pet Dedication Certificates** with a **B2B Malaysian Corporate CSR Matching Desk**.

## Architecture Overview (Contract `v2.0.0`)

1. **Model 0 — Non-Pet OOD Gate & Auto-Species (`pet_gate_fp16.onnx`, `2.68 MiB`):**
   MIT-licensed `edgenext_xx_small.in1k` (weight-only FP16 + FP32 compute, `0 ConvInteger`) rejecting non-pet uploads in-browser (`32.9 ms` warm WASM) and automatically detecting `Dog` vs `Cat`.
2. **Model 1 — Cross-Family Multi-Teacher Distilled Vision (`vision_fp16.onnx`, `6.74 MiB`):**
   `ConvNeXt-Small` + `Swin-Small` distilled online into Apache-2.0 `ConvNeXt-Atto` (`18.7727` 5-fold duplicate-grouped OOF RMSE, `0.8901` 12-flag Macro AUC; `76.8 ms` warm WASM) predicting Pawpularity, 12 composition cues, 7x7 spatial saliency smart-crop, and 128-d L2 embeddings.
3. **Model 2 — Live State-Aware MMAS & Rescue Twin Index (`twin_index_int8.bin`, `6.0 KiB`):**
   48 open-licensed (CC0/CC-BY) Malaysian rescue profiles spanning **all 15 Malaysian states** (`24 Dogs + 24 Cats`) with deterministic NGO-rate discrete care milestones (`Deworming RM 25`, `Starter Meals RM 45/60`, `Vaccination RM 60`, `Spay/Neuter RM 120/180`, `Vet Care RM 150/450`, `Long-Stay Boarding RM 65/95`). Live Durable Object feedback (`GET /api/v1/ledger/state`) re-ranks immediately after each completed milestone with exact spillover and `RM 0.00` overfunding waste.
4. **Model 3 — Adoption-Delay Risk & Exact TreeSHAP (`adoption_lgbm.json`, `754 KiB`):**
   Strict nested 5-fold `GroupKFold(groups=RescuerID)` LightGBM with 20% sentiment dropout (`0.7646` zero-sentiment browser ROC-AUC, `0.4025` Ordinal 5-class QWK) and Mondrian regional calibration support (`Selangor/KL` vs `Other Malaysia States`), powering the drop-in `<script src=".../widget.js">` rescuer widget.
5. **Model 4 — Adversarially Hardened Fraud Shield v2 (`fraud_lgbm.json`, `182 KiB` + 64-bit `dHash`):**
   `0.9996` ROC-AUC across 4 attack regimes (`full_bot`, `spoof_burst`, `ref_sybil`, `scam_photo`) vs hard-negative active shelter sessions; runs in `<2 ms` on Cloudflare Workers protecting both B2C pledge pools and B2B CSR allocations (`POST /api/v1/csr/allocate`).

## Repository Layout

- `contracts/` — Shared contract (`model_contract.json` v2.0.0) and golden MMAS parity test vectors (`mmas_golden_vectors.json`).
- `notebooks/` — Reproducible Kaggle Notebooks (`02_train_distill_export_all.ipynb` v3 with Fast Reuse mode, Mondrian calibration, OOD audit, and 10-baseline 200-seed counterfactual benchmark).
- `ml/` — Python MMAS reference (`mmas.py`), Model 0 ONNX builder, 48-pet 15-state curation scripts, and portrait attributions (`photo_attributions.txt`).
- `web/` — Vite + React + TypeScript bilingual (`EN | BM`) app: Finish-Line Care Board, Pet Dedication Studio, CSR Matching Desk (B2B), Rescuer Widget, and Fraud Shield.
- `worker/` — Cloudflare Workers edge API + SQLite Durable Object (`Ledger`) serving all 5 contract endpoints and static web assets from one origin.
- `tests/` & `audit/` — 46 unit/runtime tests, real-Chrome Playwright E2E + Google Translate DOM-mutation regression suite, and sprint verification audit.

## Compliance & Licenses

- **Code:** MIT License (see `LICENSE`).
- **Documentation & Writeup:** CC BY 4.0.
- **Zero Scraping & Zero Raw Data:** No raw PetFinder competition data is committed to this repository; notebooks read datasets directly from Kaggle input mounts. Zero live scraping or automated requests to `petfinder.my`. All checkout, CSR pools, and rescue demo profiles are clearly labeled simulations.
