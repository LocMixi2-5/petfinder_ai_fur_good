#!/usr/bin/env python3
"""
Generate contracts/mmas_golden_vectors.json from the live 48-pet catalog and ml/mmas.py
so web/src/core/ and worker/src/ TypeScript implementations can unit-test exact
<1e-9 parity for discrete milestones, MMAS scoring, spillover, and CSR allocation.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ml"))
from mmas import (
    DEFAULT_MMAS_PARAMS,
    apply_gift_with_spillover,
    gini,
    milestone_state,
    mmas_score,
)

CATALOG_PATH = ROOT / "web" / "public" / "models" / "twin_catalog.json"
OUT_PATH = ROOT / "contracts" / "mmas_golden_vectors.json"


def summarize_portfolio(pets: list[dict], start_raised: dict[str, float], end_raised: dict[str, float]) -> dict:
    completed_new = 0
    hr_completed_new = 0
    care_days_new = 0
    unique_supported = 0
    hr_supported = 0
    deltas = []
    stranded_end = 0.0
    overfunded_end = 0.0

    for p in pets:
        pid = p["pet_id"]
        s0 = milestone_state(p["milestones"], start_raised[pid])
        s1 = milestone_state(p["milestones"], end_raised[pid])
        d_ms = s1["completed_count"] - s0["completed_count"]
        d_days = s1["completed_care_days"] - s0["completed_care_days"]
        d_rm = end_raised[pid] - start_raised[pid]
        deltas.append(d_rm)
        if d_rm > 1e-6:
            unique_supported += 1
            if p["unadopted_risk_p4"] >= 0.40:
                hr_supported += 1
        completed_new += d_ms
        if p["unadopted_risk_p4"] >= 0.40:
            hr_completed_new += d_ms
        care_days_new += d_days
        stranded_end += s1["stranded_myr"]
        overfunded_end += s1["overfunded_myr"]

    return {
        "completed_milestones": int(completed_new),
        "high_risk_milestones": int(hr_completed_new),
        "unique_pets_supported": int(unique_supported),
        "high_risk_pets_supported": int(hr_supported),
        "care_days_funded": int(care_days_new),
        "gini": round(gini(deltas), 4),
        "stranded_myr": round(stranded_end, 2),
        "overfunded_myr": round(overfunded_end, 2),
    }


def simulate_csr_comparison(
    pets: list[dict],
    budget_myr: float = 2000.0,
    region_filter: str = "other_states",
    max_share_per_pet: float = 0.20,
) -> dict:
    net_budget = round(budget_myr * 0.92, 2)
    eligible = [p for p in pets if region_filter == "all" or p["region"] == region_filter]
    eligible_ids = {p["pet_id"] for p in eligible}
    start_raised = {p["pet_id"]: float(p["care_raised_myr"]) for p in pets}
    max_add = {p["pet_id"]: round(net_budget * max_share_per_pet, 2) for p in eligible}

    # 1. MMAS optimizer (RM 25 micro-tranches with exact spillover)
    mmas_raised = dict(start_raised)
    added_mmas: dict[str, float] = {}
    rem = net_budget
    mmas_allocs = []
    while rem > 1e-6:
        tranche = min(25.0, rem)
        step = apply_gift_with_spillover(
            pets,
            mmas_raised,
            None,
            tranche,
            eta_visual_sim=0.0,
            eligible_ids=eligible_ids,
            max_total_add_by_pet=max_add,
            added_so_far_by_pet=added_mmas,
        )
        if not step:
            break
        mmas_allocs.extend(step)
        rem = round(rem - sum(a["applied_myr"] for a in step), 6)

    # 2. Static 65/35 baseline on SAME eligible pets & SAME net budget (no visual photo -> risk-weighted top-1 until full)
    static_raised = dict(start_raised)
    rem_s = net_budget
    # Rank by static urgency + proxy neutral similarity 0.5 (or pure static risk)
    ranked_static = sorted(eligible, key=lambda p: (p["unadopted_risk_p4"], p["pet_id"]), reverse=True)
    for p in ranked_static:
        if rem_s <= 1e-6:
            break
        pid = p["pet_id"]
        room = max(0.0, float(p["care_goal_myr"]) - static_raised[pid])
        chunk = min(rem_s, room)
        static_raised[pid] = round(static_raised[pid] + chunk, 6)
        rem_s = round(rem_s - chunk, 6)

    mmas_stats = summarize_portfolio(eligible, start_raised, mmas_raised)
    static_stats = summarize_portfolio(eligible, start_raised, static_raised)
    return {
        "budget_myr": budget_myr,
        "net_shelter_92pct_myr": net_budget,
        "region_filter": region_filter,
        "max_share_per_pet": max_share_per_pet,
        "eligible_pets_count": len(eligible),
        "mmas": mmas_stats,
        "baseline_static": static_stats,
        "extra_milestones": mmas_stats["completed_milestones"] - static_stats["completed_milestones"],
    }


def main() -> int:
    pets = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    by_id = {p["pet_id"]: p for p in pets}

    # Vector 1: milestone_state + mmas_score checks on 5 representative pets
    probe_ids = ["rambutan", "sambal", "rendang", "tehtarik", "biscuit"]
    score_checks = []
    for pid in probe_ids:
        p = by_id[pid]
        st = milestone_state(p["milestones"], p["care_raised_myr"])
        sc_board_225 = mmas_score(p["unadopted_risk_p4"], st, 22.5, cosine_sim=0.0, eta_visual_sim=0.0)
        sc_ded_225 = mmas_score(p["unadopted_risk_p4"], st, 22.5, cosine_sim=0.65, eta_visual_sim=0.18)
        score_checks.append({
            "pet_id": pid,
            "raised_myr": p["care_raised_myr"],
            "completed_count": st["completed_count"],
            "active_milestone_id": st["active_milestone"]["id"] if st["active_milestone"] else None,
            "active_remaining_myr": st["active_remaining_myr"],
            "active_progress": round(st["active_progress"], 10),
            "mmas_score_board_22_5": round(sc_board_225, 10),
            "mmas_score_dedication_sim065_22_5": round(sc_ded_225, 10),
        })

    # Vector 2: exact spillover test starting on 'rambutan' (needs RM 10 to finish Vaccination) with RM 22.50 net gift
    raised_copy = {p["pet_id"]: float(p["care_raised_myr"]) for p in pets}
    spill_allocs = apply_gift_with_spillover(pets, raised_copy, "rambutan", 22.5, eta_visual_sim=0.0)

    # Vector 3: CSR portfolio comparison (RM 2,000, outside Klang Valley)
    csr_bench = simulate_csr_comparison(pets, budget_myr=2000.0, region_filter="other_states", max_share_per_pet=0.20)

    payload = {
        "contract_version": "2.0.0",
        "params": DEFAULT_MMAS_PARAMS,
        "catalog_count": len(pets),
        "score_checks": score_checks,
        "spillover_rambutan_22_5_net": spill_allocs,
        "csr_benchmark_2000_other_states": csr_bench,
    }
    OUT_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(payload, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
