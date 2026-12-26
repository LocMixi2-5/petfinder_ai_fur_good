#!/usr/bin/env python3
"""
TajaEkor MMAS Core Reference Module
(Milestone-Momentum + Cross-Milestone Anti-Starvation + Exact Spillover).

Single source of truth matching contracts/model_contract.json v2.0.0.
Used by catalog generation, local parity tests, and Kaggle benchmark validation.
"""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CONTRACT_PATH = ROOT / "contracts" / "model_contract.json"

DEFAULT_MMAS_PARAMS = {
    "alpha_risk": 0.42,
    "beta_progress": 0.25,
    "gamma_completion_fraction": 0.20,
    "delta_finish_bonus": 0.22,
    "lambda_anti_starve": 1.25,
    "eta_visual_sim_dedication": 0.18,
    "eta_visual_sim_board": 0.0,
}

KLANG_VALLEY_STATE_IDS = {41326, 41401}


def state_region(state_id: int) -> str:
    return "klang_valley" if int(state_id) in KLANG_VALLEY_STATE_IDS else "other_states"


def build_pet_milestones(
    species: str,
    vaccinated: int,
    dewormed: int,
    sterilized: int,
    health: int,
    unadopted_risk_p4: float,
) -> list[dict[str, Any]]:
    """Deterministic discrete Malaysian NGO care milestones (sum == care_goal_myr)."""
    is_dog = str(species) == "Dog"
    ms: list[dict[str, Any]] = []
    if int(dewormed) != 1:
        ms.append({"id": "deworming", "label": "Deworming Treatment", "cost_myr": 25, "care_days": 14})
    ms.append({
        "id": "meals",
        "label": "Starter Shelter Meals",
        "cost_myr": 60 if is_dog else 45,
        "care_days": 21,
    })
    if int(vaccinated) != 1:
        ms.append({"id": "vaccination", "label": "Core Vaccination Dose", "cost_myr": 60, "care_days": 30})
    if int(sterilized) != 1:
        ms.append({
            "id": "spay_neuter",
            "label": "Subsidized Spay / Neuter (TNR)",
            "cost_myr": 180 if is_dog else 120,
            "care_days": 60,
        })
    if int(health) == 2:
        ms.append({"id": "vet_care", "label": "Veterinary Injury Care", "cost_myr": 150, "care_days": 45})
    elif int(health) == 3:
        ms.append({"id": "vet_care", "label": "Veterinary Injury Care", "cost_myr": 450, "care_days": 90})
    if float(unadopted_risk_p4) >= 0.35:
        ms.append({
            "id": "shelter_boarding",
            "label": "Long-Stay Shelter Food & Care",
            "cost_myr": 95 if is_dog else 65,
            "care_days": 30,
        })
    return ms


def milestone_state(milestones: list[dict[str, Any]], raised_myr: float) -> dict[str, Any]:
    """Compute discrete milestone progress, stranded half-funded balance, and overfunding."""
    total_goal = float(sum(m["cost_myr"] for m in milestones))
    rem = max(0.0, float(raised_myr))
    completed = 0
    completed_days = 0
    active_idx = None
    active_ms = None
    active_paid = 0.0
    active_rem = 0.0
    active_prog = 0.0

    for idx, m in enumerate(milestones):
        cost = float(m["cost_myr"])
        if rem + 1e-9 >= cost:
            rem -= cost
            completed += 1
            completed_days += int(m["care_days"])
        else:
            active_idx = idx
            active_ms = m
            active_paid = max(0.0, rem)
            active_rem = max(0.0, cost - active_paid)
            active_prog = active_paid / cost if cost > 0 else 1.0
            rem = 0.0
            break

    overfunded = max(0.0, float(raised_myr) - total_goal)
    stranded = active_paid if active_ms is not None else 0.0
    return {
        "completed_count": completed,
        "completed_care_days": completed_days,
        "total_goal_myr": total_goal,
        "remaining_total_myr": max(0.0, total_goal - float(raised_myr)),
        "active_index": active_idx,
        "active_milestone": active_ms,
        "active_paid_myr": round(active_paid, 6),
        "active_remaining_myr": round(active_rem, 6),
        "active_progress": active_prog,
        "stranded_myr": round(stranded, 6),
        "overfunded_myr": round(overfunded, 6),
    }


def mmas_score(
    unadopted_risk_p4: float,
    ms_state: dict[str, Any],
    net_gift_myr: float,
    cosine_sim: float = 0.0,
    eta_visual_sim: float = 0.0,
    params: dict[str, float] | None = None,
) -> float:
    if ms_state["active_milestone"] is None:
        return -1e9
    p = params or DEFAULT_MMAS_PARAMS
    r = max(1e-6, float(ms_state["active_remaining_myr"]))
    completion_frac = min(1.0, float(net_gift_myr) / r)
    finish_bonus = 1.0 if float(net_gift_myr) + 1e-9 >= r else 0.0
    base = (
        p["alpha_risk"] * float(unadopted_risk_p4)
        + p["beta_progress"] * float(ms_state["active_progress"])
        + p["gamma_completion_fraction"] * completion_frac
        + p["delta_finish_bonus"] * finish_bonus
    )
    anti_starve = 1.0 / (1.0 + p["lambda_anti_starve"] * int(ms_state["completed_count"]))
    return base * anti_starve + float(eta_visual_sim) * max(0.0, float(cosine_sim))


def gini(values: list[float]) -> float:
    arr = sorted(max(0.0, float(v)) for v in values)
    n = len(arr)
    tot = sum(arr)
    if n == 0 or tot <= 1e-12:
        return 0.0
    weighted = sum((2 * (i + 1) - n - 1) * v for i, v in enumerate(arr))
    return weighted / (n * tot)


def apply_gift_with_spillover(
    pets: list[dict[str, Any]],
    raised_map: dict[str, float],
    first_pet_id: str | None,
    net_gift_myr: float,
    eta_visual_sim: float = 0.0,
    sim_by_pet: dict[str, float] | None = None,
    eligible_ids: set[str] | None = None,
    max_total_add_by_pet: dict[str, float] | None = None,
    added_so_far_by_pet: dict[str, float] | None = None,
    params: dict[str, float] | None = None,
) -> list[dict[str, Any]]:
    """Apply net_gift_myr across discrete milestones with exact spillover and RM 0 overfunding."""
    pet_by_id = {p["pet_id"]: p for p in pets}
    sims = sim_by_pet or {}
    added_so_far = added_so_far_by_pet if added_so_far_by_pet is not None else {}
    remaining_gift = round(float(net_gift_myr), 6)
    allocations: list[dict[str, Any]] = []

    def can_receive(pid: str) -> float:
        if eligible_ids is not None and pid not in eligible_ids:
            return 0.0
        pet = pet_by_id[pid]
        st = milestone_state(pet["milestones"], raised_map[pid])
        room = st["remaining_total_myr"]
        if max_total_add_by_pet is not None and pid in max_total_add_by_pet:
            cap_room = max(0.0, max_total_add_by_pet[pid] - added_so_far.get(pid, 0.0))
            room = min(room, cap_room)
        return max(0.0, room)

    current_pid = first_pet_id if (first_pet_id and can_receive(first_pet_id) > 1e-6) else None
    guard = 0
    while remaining_gift > 1e-6 and guard < 64:
        guard += 1
        if current_pid is None or can_receive(current_pid) <= 1e-6:
            best_pid = None
            best_sc = -1e18
            for pet in pets:
                pid = pet["pet_id"]
                if can_receive(pid) <= 1e-6:
                    continue
                st = milestone_state(pet["milestones"], raised_map[pid])
                sc = mmas_score(
                    pet["unadopted_risk_p4"],
                    st,
                    remaining_gift,
                    cosine_sim=sims.get(pid, 0.0),
                    eta_visual_sim=eta_visual_sim,
                    params=params,
                )
                if sc > best_sc:
                    best_sc = sc
                    best_pid = pid
            if best_pid is None:
                break
            current_pid = best_pid

        pet = pet_by_id[current_pid]
        room = can_receive(current_pid)
        st = milestone_state(pet["milestones"], raised_map[current_pid])
        active = st["active_milestone"]
        if active is None or room <= 1e-6:
            current_pid = None
            continue

        need_active = float(st["active_remaining_myr"])
        chunk = min(remaining_gift, need_active, room)
        if chunk <= 1e-6:
            current_pid = None
            continue

        raised_map[current_pid] = round(raised_map[current_pid] + chunk, 6)
        added_so_far[current_pid] = round(added_so_far.get(current_pid, 0.0) + chunk, 6)
        remaining_gift = round(remaining_gift - chunk, 6)
        completed_now = (chunk + 1e-6) >= need_active

        allocations.append({
            "pet_id": current_pid,
            "display_name": pet["display_name"],
            "state_name": pet["state_name"],
            "milestone_id": active["id"],
            "milestone_label": active["label"],
            "applied_myr": round(chunk, 2),
            "completed_now": bool(completed_now),
            "new_pet_raised_myr": round(raised_map[current_pid], 2),
        })

        # After finishing a milestone, re-rank via MMAS for any spillover remainder
        if completed_now or can_receive(current_pid) <= 1e-6:
            current_pid = None

    return allocations


if __name__ == "__main__":
    cat_path = ROOT / "web" / "public" / "models" / "twin_catalog.json"
    pets = json.loads(cat_path.read_text(encoding="utf-8"))
    for p in pets:
        if "milestones" not in p:
            p["milestones"] = build_pet_milestones(
                p["species"], p["vaccinated"], p["dewormed"], p["sterilized"], p["health"], p["unadopted_risk_p4"]
            )
    raised = {p["pet_id"]: float(p["care_raised_myr"]) for p in pets}
    allocs = apply_gift_with_spillover(pets, raised, None, 22.5)
    print("Sample MMAS allocation (RM 22.50 net):", json.dumps(allocs, indent=2))
