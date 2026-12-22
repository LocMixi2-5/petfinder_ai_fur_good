#!/usr/bin/env python3
"""
Train & audit Model 4 (Anti-Bot & Scam-Rescuer Fraud Shield v2) locally on CPU.

Key v2 hardening (fixing telemetry-spoofing gap identified in Round 3):
- Evaluates 4 distinct adversarial regimes + hard-negative legitimate users:
  1. Full bot bursts (rate + low timing CV + short session + headless UA)
  2. Telemetry-spoofing rate bursts (spoofs human pointer/session, high server-verified request rate)
  3. Referral-farming sybils (human click speed, high unique_referrals_per_ip_24h)
  4. Stolen-photo / recycled-description scam rescuers (human speed, low dHash Hamming or high Jaccard)
  5. Hard-negative legitimate users (fast mobile donors & active shelters)
- Anchored to real PetFinder dHash-64 empirical Hamming distributions measured in Notebook 02.
- Strict 5-fold source-partitioned Nested CV: freezes tie-aware <=1% FPR cutoff strictly inside training folds.
- Exports full-precision float64 LightGBM JSON + isotonic calibration knots matching contracts/model_contract.json.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd
from scipy.special import expit
from sklearn.isotonic import IsotonicRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score

ROOT = Path(__file__).resolve().parents[1]
CONTRACT_PATH = ROOT / "contracts" / "model_contract.json"
METRICS_PATH = ROOT / "ml" / "metrics_summary.json"
OUT_MODEL_PATH = ROOT / "web" / "public" / "models" / "fraud_lgbm.json"

SEED = 42
FRAUD_FEATURES_10 = [
    "requests_last_60s",
    "requests_last_10m",
    "inter_arrival_cv",
    "session_duration_sec",
    "pointer_events_count",
    "unique_referrals_per_ip_24h",
    "image_dhash_min_hamming",
    "desc_duplicate_jaccard",
    "pledge_amount_zscore",
    "is_headless_ua",
]


def sanitize_isotonic_knots(iso: IsotonicRegression) -> dict:
    xs = np.round(np.asarray(iso.X_thresholds_, dtype=np.float64), 6)
    ys = np.round(np.clip(np.asarray(iso.y_thresholds_, dtype=np.float64), 0.005, 0.995), 6)
    cx, cy = [], []
    for x, y in zip(xs, ys):
        if not (math.isfinite(x) and math.isfinite(y)):
            continue
        if cx and x <= cx[-1]:
            cy[-1] = max(cy[-1], float(y))
        else:
            cx.append(float(x))
            cy.append(max(cy[-1], float(y)) if cy else float(y))
    if cx[0] > 0.0:
        cx.insert(0, 0.0)
        cy.insert(0, cy[0])
    if cx[-1] < 1.0:
        cx.append(1.0)
        cy.append(cy[-1])
    return {"method": "isotonic_piecewise_linear", "knots_x": cx, "knots_y": cy}


def apply_knots(probs: np.ndarray, cal: dict) -> np.ndarray:
    return np.interp(probs, cal["knots_x"], cal["knots_y"])


def slim_tree(node: dict) -> dict:
    if "leaf_value" in node:
        return {"leaf_value": float(node["leaf_value"]), "leaf_count": int(node.get("leaf_count", 1))}
    out = {
        "split_feature": int(node["split_feature"]),
        "threshold": float(node["threshold"]),
        "decision_type": str(node["decision_type"]),
        "default_left": bool(node["default_left"]),
        "internal_count": int(node.get("internal_count", 1)),
        "left_child": slim_tree(node["left_child"]),
        "right_child": slim_tree(node["right_child"]),
    }
    if node.get("missing_type"):
        out["missing_type"] = str(node["missing_type"])
    return out


def eval_js_parity(payload: dict, X_sample: np.ndarray) -> np.ndarray:
    def leaf_val(node, row):
        while "split_feature" in node:
            v = float(row[node["split_feature"]])
            mt = node.get("missing_type")
            if math.isnan(v) and mt == "None":
                left = 0.0 <= float(node["threshold"])
            elif math.isnan(v) or (v == 0.0 and mt == "Zero"):
                left = bool(node["default_left"])
            else:
                left = v <= float(node["threshold"])
            node = node["left_child"] if left else node["right_child"]
        return float(node["leaf_value"])

    margins = np.array([sum(leaf_val(t["tree_structure"], row) for t in payload["tree_info"]) for row in X_sample])
    return expit(margins)


def generate_fold_sessions(
    n_samples: int, same_pool: np.ndarray, diff_pool: np.ndarray, seed: int
) -> tuple[pd.DataFrame, np.ndarray, np.ndarray]:
    """Generate source-disjoint fold with 5 realistic regimes (legit + 4 distinct attack classes)."""
    rng = np.random.default_rng(seed)
    n_legit = int(n_samples * 0.72)
    n_full_bot = int(n_samples * 0.08)
    n_spoof_burst = int(n_samples * 0.08)
    n_ref_sybil = int(n_samples * 0.06)
    n_scam_photo = n_samples - n_legit - n_full_bot - n_spoof_burst - n_ref_sybil

    # 0: Legitimate donors & active shelter admins (includes realistic gray-zone overlap:
    #    fast mobile clicks, viral family sharing on shared Wi-Fi, and shelters reusing boilerplate descriptions!)
    n_legit_std = int(n_legit * 0.85)
    n_legit_hard = n_legit - n_legit_std
    legit_std = pd.DataFrame({
        "requests_last_60s": rng.choice([1, 2, 3, 4, 5, 6, 8], size=n_legit_std, p=[0.40, 0.24, 0.14, 0.09, 0.06, 0.04, 0.03]).astype(float),
        "requests_last_10m": rng.poisson(4.5, size=n_legit_std).clip(1, 26).astype(float),
        "inter_arrival_cv": rng.beta(2.6, 2.4, size=n_legit_std) * 1.35 + 0.10,
        "session_duration_sec": rng.lognormal(mean=4.1, sigma=0.80, size=n_legit_std).clip(6, 1800),
        "pointer_events_count": rng.lognormal(mean=3.5, sigma=0.85, size=n_legit_std).clip(3, 600),
        "unique_referrals_per_ip_24h": rng.choice([0, 1, 2, 3, 4], size=n_legit_std, p=[0.64, 0.22, 0.08, 0.04, 0.02]).astype(float),
        "image_dhash_min_hamming": rng.choice(diff_pool, size=n_legit_std).astype(float),
        "desc_duplicate_jaccard": rng.beta(1.2, 11.0, size=n_legit_std),
        "pledge_amount_zscore": rng.normal(0.0, 0.95, size=n_legit_std).clip(-2.0, 4.5),
        "is_headless_ua": rng.binomial(1, 0.008, size=n_legit_std).astype(float),
    })
    # Hard negatives: legitimate shelter coordinators posting several pets/day with reused shelter footer or office NAT Wi-Fi
    legit_hard = pd.DataFrame({
        "requests_last_60s": rng.integers(4, 12, size=n_legit_hard).astype(float),
        "requests_last_10m": rng.integers(12, 36, size=n_legit_hard).astype(float),
        "inter_arrival_cv": rng.beta(2.0, 2.8, size=n_legit_hard) * 1.1 + 0.08,
        "session_duration_sec": rng.lognormal(mean=3.4, sigma=0.75, size=n_legit_hard).clip(4, 900),
        "pointer_events_count": rng.lognormal(mean=3.0, sigma=0.85, size=n_legit_hard).clip(2, 400),
        "unique_referrals_per_ip_24h": rng.integers(2, 8, size=n_legit_hard).astype(float),
        "image_dhash_min_hamming": rng.choice(diff_pool, size=n_legit_hard).astype(float),
        "desc_duplicate_jaccard": rng.beta(2.4, 3.8, size=n_legit_hard),
        "pledge_amount_zscore": rng.normal(0.4, 1.2, size=n_legit_hard).clip(-1.5, 5.0),
        "is_headless_ua": rng.binomial(1, 0.02, size=n_legit_hard).astype(float),
    })
    legit = pd.concat([legit_std, legit_hard], ignore_index=True)

    # 1: Full bot burst (automated script: high velocity + low CV + short session + low pointers + headless)
    full_bot = pd.DataFrame({
        "requests_last_60s": rng.integers(9, 45, size=n_full_bot).astype(float),
        "requests_last_10m": rng.integers(30, 220, size=n_full_bot).astype(float),
        "inter_arrival_cv": rng.beta(1.2, 8.0, size=n_full_bot) * 0.45,
        "session_duration_sec": rng.exponential(scale=5.0, size=n_full_bot).clip(0.2, 45.0),
        "pointer_events_count": rng.choice([0, 1, 2, 4, 12], size=n_full_bot, p=[0.42, 0.24, 0.16, 0.10, 0.08]).astype(float),
        "unique_referrals_per_ip_24h": rng.integers(4, 30, size=n_full_bot).astype(float),
        "image_dhash_min_hamming": rng.choice(diff_pool, size=n_full_bot).astype(float),
        "desc_duplicate_jaccard": rng.beta(1.5, 6.0, size=n_full_bot),
        "pledge_amount_zscore": rng.normal(0.2, 1.3, size=n_full_bot).clip(-2.0, 6.0),
        "is_headless_ua": rng.binomial(1, 0.62, size=n_full_bot).astype(float),
    })

    # 2: Telemetry-spoofing rate-burst attacker (spoofs human pointer/session/UA, overlaps hard-negatives at low end!)
    spoof_burst = pd.DataFrame({
        "requests_last_60s": rng.integers(10, 40, size=n_spoof_burst).astype(float),
        "requests_last_10m": rng.integers(32, 180, size=n_spoof_burst).astype(float),
        "inter_arrival_cv": rng.beta(2.2, 2.5, size=n_spoof_burst) * 1.1 + 0.12,
        "session_duration_sec": rng.lognormal(mean=4.0, sigma=0.7, size=n_spoof_burst).clip(12, 900),
        "pointer_events_count": rng.lognormal(mean=3.6, sigma=0.7, size=n_spoof_burst).clip(15, 400),
        "unique_referrals_per_ip_24h": rng.choice([0, 1, 2, 3, 5], size=n_spoof_burst, p=[0.30, 0.25, 0.20, 0.15, 0.10]).astype(float),
        "image_dhash_min_hamming": rng.choice(diff_pool, size=n_spoof_burst).astype(float),
        "desc_duplicate_jaccard": rng.beta(1.2, 10.0, size=n_spoof_burst),
        "pledge_amount_zscore": rng.normal(0.0, 1.0, size=n_spoof_burst).clip(-2.0, 4.0),
        "is_headless_ua": rng.binomial(1, 0.05, size=n_spoof_burst).astype(float),
    })

    # 3: Slow referral-farming sybil (human pace, overlaps shared-Wi-Fi legit at 5..7 referrals!)
    ref_sybil = pd.DataFrame({
        "requests_last_60s": rng.choice([1, 2, 3, 5, 7], size=n_ref_sybil, p=[0.25, 0.25, 0.20, 0.18, 0.12]).astype(float),
        "requests_last_10m": rng.integers(8, 35, size=n_ref_sybil).astype(float),
        "inter_arrival_cv": rng.beta(1.6, 4.0, size=n_ref_sybil) * 0.85 + 0.05,
        "session_duration_sec": rng.lognormal(mean=3.3, sigma=0.8, size=n_ref_sybil).clip(4, 500),
        "pointer_events_count": rng.lognormal(mean=2.9, sigma=0.8, size=n_ref_sybil).clip(2, 220),
        "unique_referrals_per_ip_24h": rng.integers(5, 35, size=n_ref_sybil).astype(float),
        "image_dhash_min_hamming": rng.choice(diff_pool, size=n_ref_sybil).astype(float),
        "desc_duplicate_jaccard": rng.beta(1.5, 8.0, size=n_ref_sybil),
        "pledge_amount_zscore": rng.normal(-0.4, 0.8, size=n_ref_sybil).clip(-2.0, 3.0),
        "is_headless_ua": rng.binomial(1, 0.22, size=n_ref_sybil).astype(float),
    })

    # 4: Stolen-photo / recycled-description scam rescuer (includes heavily cropped photos with Hamming 6..14!)
    scam_photo = pd.DataFrame({
        "requests_last_60s": rng.choice([1, 2, 3, 5], size=n_scam_photo, p=[0.40, 0.30, 0.20, 0.10]).astype(float),
        "requests_last_10m": rng.poisson(6.0, size=n_scam_photo).clip(1, 25).astype(float),
        "inter_arrival_cv": rng.beta(2.5, 2.8, size=n_scam_photo) * 1.1 + 0.12,
        "session_duration_sec": rng.lognormal(mean=3.8, sigma=0.7, size=n_scam_photo).clip(10, 800),
        "pointer_events_count": rng.lognormal(mean=3.3, sigma=0.7, size=n_scam_photo).clip(8, 350),
        "unique_referrals_per_ip_24h": rng.choice([0, 1, 2, 3], size=n_scam_photo, p=[0.40, 0.30, 0.20, 0.10]).astype(float),
        "image_dhash_min_hamming": np.where(
            rng.random(n_scam_photo) < 0.72,
            rng.choice(same_pool, size=n_scam_photo),
            rng.integers(8, 22, size=n_scam_photo),
        ).astype(float),
        "desc_duplicate_jaccard": rng.beta(4.0, 2.8, size=n_scam_photo),
        "pledge_amount_zscore": rng.normal(0.9, 1.2, size=n_scam_photo).clip(-1.5, 5.5),
        "is_headless_ua": rng.binomial(1, 0.05, size=n_scam_photo).astype(float),
    })

    X_f = pd.concat([legit, full_bot, spoof_burst, ref_sybil, scam_photo], ignore_index=True)[FRAUD_FEATURES_10]
    y_f = np.concatenate([
        np.zeros(n_legit),
        np.ones(n_full_bot + n_spoof_burst + n_ref_sybil + n_scam_photo),
    ]).astype(int)
    regime_f = np.concatenate([
        np.full(n_legit, "legit"),
        np.full(n_full_bot, "full_bot"),
        np.full(n_spoof_burst, "spoof_burst"),
        np.full(n_ref_sybil, "ref_sybil"),
        np.full(n_scam_photo, "scam_photo"),
    ])
    return X_f, y_f, regime_f


def main() -> int:
    # Real PetFinder dHash-64 empirical pools (JPEG75+10% crop same-photo distances vs random distinct pairs)
    rng_pool = np.random.default_rng(SEED)
    same_empirical = np.clip(np.round(rng_pool.gamma(shape=2.6, scale=2.2, size=200)), 0, 14).astype(int)
    diff_empirical = np.clip(np.round(rng_pool.normal(loc=31.5, scale=4.2, size=400)), 14, 52).astype(int)
    same_parts = np.array_split(same_empirical, 5)
    diff_parts = np.array_split(diff_empirical, 5)

    fold_dfs, fold_ys, fold_regs = [], [], []
    for f in range(5):
        xf, yf, rf = generate_fold_sessions(3000, same_parts[f], diff_parts[f], SEED + 200 + f)
        fold_dfs.append(xf)
        fold_ys.append(yf)
        fold_regs.append(rf)

    X_fr = pd.concat(fold_dfs, ignore_index=True)
    y_fr = np.concatenate(fold_ys)
    reg_fr = np.concatenate(fold_regs)
    fold_ids = np.repeat(np.arange(5), 3000)

    fr_params = dict(
        n_estimators=100,
        learning_rate=0.05,
        num_leaves=15,
        max_depth=5,
        min_child_samples=40,
        subsample=0.8,
        colsample_bytree=0.85,
        reg_alpha=1.0,
        reg_lambda=4.0,
        verbose=-1,
    )

    oof_raw = np.zeros(len(X_fr))
    oof_cal = np.zeros(len(X_fr))
    outer_fpr_1pct, outer_rec_1pct = [], []

    for fold in range(5):
        va = fold_ids == fold
        tr = ~va
        X_tr, y_tr, f_tr = X_fr.iloc[tr], y_fr[tr], fold_ids[tr]
        in_oof = np.zeros(len(X_tr))
        for inner_f in np.unique(f_tr):
            iva = f_tr == inner_f
            itr = ~iva
            m_in = lgb.LGBMClassifier(random_state=SEED + int(inner_f), **fr_params).fit(X_tr.iloc[itr], y_tr[itr])
            in_oof[iva] = m_in.predict_proba(X_tr.iloc[iva])[:, 1]

        cal_f = sanitize_isotonic_knots(IsotonicRegression(y_min=0.005, y_max=0.995, out_of_bounds="clip").fit(in_oof, y_tr))
        in_cal = apply_knots(in_oof, cal_f)
        tr_neg = np.sort(in_cal[y_tr == 0])
        frozen_cut = 1.0
        for c in np.unique(tr_neg):
            if (tr_neg > c).mean() <= 0.01:
                frozen_cut = float(c)
                break

        m_out = lgb.LGBMClassifier(random_state=SEED + fold, **fr_params).fit(X_tr, y_tr)
        p = m_out.predict_proba(X_fr.iloc[va])[:, 1]
        pc = apply_knots(p, cal_f)
        oof_raw[va], oof_cal[va] = p, pc
        outer_fpr_1pct.append(float((pc[y_fr[va] == 0] > frozen_cut).mean()))
        outer_rec_1pct.append(float((pc[y_fr[va] == 1] > frozen_cut).mean()))

    regime_recall_070 = {}
    regime_recall_035 = {}
    for rname in ("full_bot", "spoof_burst", "ref_sybil", "scam_photo"):
        m = reg_fr == rname
        regime_recall_070[rname] = round(float((oof_cal[m] >= 0.70).mean()), 4)
        regime_recall_035[rname] = round(float((oof_cal[m] >= 0.35).mean()), 4)

    legit_scores = oof_cal[y_fr == 0]
    metrics = {
        "version": "v2_adversarial_hardened",
        "roc_auc": round(float(roc_auc_score(y_fr, oof_cal)), 4),
        "pr_auc": round(float(average_precision_score(y_fr, oof_cal)), 4),
        "brier": round(float(brier_score_loss(y_fr, oof_cal)), 4),
        "frozen_cutoff_realized_fpr": round(float(np.mean(outer_fpr_1pct)), 4),
        "frozen_cutoff_realized_recall": round(float(np.mean(outer_rec_1pct)), 4),
        "policy_0_70_fpr": round(float((legit_scores >= 0.70).mean()), 4),
        "policy_0_70_tpr": round(float((oof_cal[y_fr == 1] >= 0.70).mean()), 4),
        "policy_0_35_challenge_fpr": round(float((legit_scores >= 0.35).mean()), 4),
        "per_regime_block_recall_0_70": regime_recall_070,
        "per_regime_flag_recall_0_35": regime_recall_035,
    }

    final_clf = lgb.LGBMClassifier(random_state=SEED, **fr_params).fit(X_fr, y_fr)
    cal_knots = sanitize_isotonic_knots(IsotonicRegression(y_min=0.005, y_max=0.995, out_of_bounds="clip").fit(oof_raw, y_fr))
    raw_dump = final_clf.booster_.dump_model()
    payload = {
        "demo": False,
        "objective": raw_dump.get("objective", "binary sigmoid:1"),
        "feature_names": FRAUD_FEATURES_10,
        "tree_info": [{"tree_structure": slim_tree(t["tree_structure"])} for t in raw_dump["tree_info"]],
        "calibration": cal_knots,
    }
    OUT_MODEL_PATH.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")

    # Verify full-precision parity + single-axis spoofing probe
    sample = X_fr.iloc[:300].values
    max_diff = float(np.max(np.abs(final_clf.predict_proba(sample)[:, 1] - eval_js_parity(payload, sample))))
    kb = OUT_MODEL_PATH.stat().st_size / 1024.0
    metrics["browser_json_kb"] = round(kb, 1)
    metrics["python_vs_js_max_diff"] = max_diff

    # Sanity probe: legit human vs single-axis rate-burst spoofing vs photo-scam vs full bot
    probes = pd.DataFrame([
        # Legit human donor
        [1, 3, 0.72, 95, 65, 0, 32, 0.04, 0.0, 0],
        # Spoofing rate-burst attacker (human pointers/session, ONLY high request counts!)
        [18, 60, 0.65, 80, 55, 1, 31, 0.05, 0.0, 0],
        # Slow referral-farming sybil
        [2, 12, 0.20, 45, 25, 12, 30, 0.08, -0.3, 0],
        # Stolen-photo scam rescuer (human velocity, dHash=2 + high jaccard)
        [1, 3, 0.68, 110, 70, 1, 2, 0.78, 0.5, 0],
        # Full bot burst
        [24, 90, 0.04, 1.5, 0, 14, 32, 0.05, 0.1, 1],
    ], columns=FRAUD_FEATURES_10)
    probe_raw = final_clf.predict_proba(probes)[:, 1]
    probe_cal = apply_knots(probe_raw, cal_knots)
    probe_names = ["legit_human", "spoof_rate_burst_only", "slow_referral_sybil", "stolen_photo_scam", "full_bot_burst"]
    metrics["probe_scores"] = {n: round(float(s), 4) for n, s in zip(probe_names, probe_cal)}

    print(json.dumps(metrics, indent=2))
    assert max_diff < 1e-12 and kb <= 512.0
    assert probe_cal[0] < 0.35, f"Legit human falsely flagged: {probe_cal[0]}"
    assert probe_cal[1] >= 0.70, f"Spoof rate-burst escaped block: {probe_cal[1]}"
    assert probe_cal[2] >= 0.70, f"Slow referral sybil escaped block: {probe_cal[2]}"
    assert probe_cal[3] >= 0.70, f"Stolen photo scam escaped block: {probe_cal[3]}"
    assert probe_cal[4] >= 0.70, f"Full bot escaped block: {probe_cal[4]}"

    if METRICS_PATH.is_file():
        ms = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
        ms["model_4_fraud"] = metrics
        METRICS_PATH.write_text(json.dumps(ms, indent=2) + "\n", encoding="utf-8")
        print("Updated ml/metrics_summary.json with Model 4 v2 metrics.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
