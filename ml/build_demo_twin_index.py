#!/usr/bin/env python3
"""
Build web/public/models/twin_index_int8.bin and update twin_catalog.json
using trained vision_fp16.onnx, adoption_lgbm.json (with Mondrian regional
calibration when present), pet_gate_fp16.onnx, and TajaEkor discrete care
milestones from ml/mmas.py (Contract v2.0.0).

Zero raw PetFinder competition images are touched or copied: this script only
embeds clean CC0/CC-BY public demo portraits stored in web/public/pets/.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ml"))
from mmas import build_pet_milestones, state_region

CONTRACT_PATH = ROOT / "contracts" / "model_contract.json"
PETS_DIR = ROOT / "web" / "public" / "pets"

IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(3, 1, 1)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(3, 1, 1)


def preprocess_image(path: Path) -> np.ndarray:
    with Image.open(path) as im:
        rgb = im.convert("RGB").resize((224, 224), Image.Resampling.BILINEAR)
        arr = np.asarray(rgb, dtype=np.float32) / 255.0
    chw = np.transpose(arr, (2, 0, 1))
    norm = (chw - IMAGENET_MEAN) / IMAGENET_STD
    return norm[None, ...].astype(np.float32)


def sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-x))


def eval_lgbm_json(model: dict, order: list[str], features: dict[str, float]) -> float:
    assert model["feature_names"] == order, "Feature order mismatch"
    vals = [float(features[k]) for k in order]

    def leaf(node: dict) -> float:
        while "split_feature" in node:
            v = vals[node["split_feature"]]
            mt = node.get("missing_type")
            if math.isnan(v) and mt == "None":
                left = 0.0 <= float(node["threshold"])
            elif math.isnan(v) or (v == 0.0 and mt == "Zero"):
                left = bool(node["default_left"])
            else:
                left = v <= float(node["threshold"])
            node = node["left_child"] if left else node["right_child"]
        return float(node["leaf_value"])

    margin = sum(leaf(t["tree_structure"]) for t in model["tree_info"])
    raw = float(1.0 / (1.0 + math.exp(-margin)))

    reg_cal = model.get("regional_calibration")
    if reg_cal and "regions" in reg_cal:
        kv_ids = set(reg_cal.get("klang_valley_state_ids", [41326, 41401]))
        reg_key = "klang_valley" if int(features["State"]) in kv_ids else "other_states"
        knots = reg_cal["regions"].get(reg_key)
        if knots:
            return float(np.interp(raw, knots["knots_x"], knots["knots_y"]))

    cal = model.get("calibration")
    if cal:
        return float(np.interp(raw, cal["knots_x"], cal["knots_y"]))
    return raw


def main() -> int:
    contract = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))
    onnx_path = ROOT / contract["models"]["model_1_vision_onnx"]["artifact_path"]
    gate_path = ROOT / contract["models"]["model_0_pet_ood_gate"]["artifact_path"]
    adopt_path = ROOT / contract["models"]["model_3_adoption_risk_lgbm"]["artifact_path"]
    catalog_path = ROOT / contract["models"]["model_2_rescue_twin_index"]["metadata_path"]
    index_path = ROOT / contract["models"]["model_2_rescue_twin_index"]["binary_path"]

    if not onnx_path.is_file():
        raise FileNotFoundError(f"Missing {onnx_path}. Pack vision_fp16.onnx first.")
    if not adopt_path.is_file():
        raise FileNotFoundError(f"Missing {adopt_path}. Export adoption_lgbm.json first.")

    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    gate_sess = ort.InferenceSession(str(gate_path), providers=["CPUExecutionProvider"]) if gate_path.is_file() else None
    adopt_model = json.loads(adopt_path.read_text(encoding="utf-8"))
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    flag_names = contract["models"]["model_1_vision_onnx"]["outputs"]["composition_logits"]["flag_names"]
    feature_order = contract["models"]["model_3_adoption_risk_lgbm"]["feature_order"]
    idx_blur = flag_names.index("Blur")
    idx_eyes = flag_names.index("Eyes")
    idx_face = flag_names.index("Face")

    quant_rows = []
    gate_pass = 0
    for i, pet in enumerate(catalog):
        img_path = PETS_DIR / f"{pet['avatar_svg_seed']}.jpg"
        if not img_path.is_file():
            raise FileNotFoundError(f"Missing demo portrait {img_path}")
        x = preprocess_image(img_path)
        paw, comp_logits, emb, _ = sess.run(None, {"image": x})
        paw_score = float(np.clip(paw[0, 0] * 100.0, 1.0, 100.0))
        probs = sigmoid(comp_logits[0])
        vec = emb[0].astype(np.float32)
        vec = vec / max(float(np.linalg.norm(vec)), 1e-8)

        scale = max(float(np.max(np.abs(vec))) / 127.0, 1e-8)
        qvec = np.clip(np.round(vec / scale), -127, 127).astype(np.int8)
        quant_rows.append(qvec)

        gate_note = ""
        if gate_sess is not None:
            gp = gate_sess.run(None, {"image": x})[0][0]
            pet_p = float(gp[0] + gp[1])
            gate_pass += int(pet_p >= 0.25)
            gate_note = f" | gate={pet_p:.2f}"

        is_dog = 1 if pet["species"] == "Dog" else 2
        feats = {
            "Type": is_dog,
            "Age": float(pet["age_months"]),
            "Breed1": 307.0 if is_dog == 1 else 266.0,
            "Breed2": 0.0,
            "Gender": 1.0,
            "Color1": 2.0,
            "Color2": 0.0,
            "Color3": 0.0,
            "MaturitySize": 2.0,
            "FurLength": 1.0,
            "Vaccinated": float(pet["vaccinated"]),
            "Dewormed": float(pet["dewormed"]),
            "Sterilized": float(pet["sterilized"]),
            "Health": float(pet["health"]),
            "Quantity": 1.0,
            "Fee": 0.0,
            "State": float(pet["state_id"]),
            "VideoAmt": 0.0,
            "PhotoAmt": 2.0,
            "desc_char_len": 220.0,
            "desc_word_count": 38.0,
            "desc_sentiment_score": 0.0,
            "desc_sentiment_magnitude": 0.0,
            "is_free": 1.0,
            "is_mixed_breed": 1.0,
            "medical_unmet_count": float(
                int(pet["vaccinated"] != 1) + int(pet["dewormed"] != 1) + int(pet["sterilized"] != 1)
            ),
            "pawpularity_est": paw_score,
            "blur_prob": float(probs[idx_blur]),
            "eyes_prob": float(probs[idx_eyes]),
            "face_prob": float(probs[idx_face]),
        }
        p4 = eval_lgbm_json(adopt_model, feature_order, feats)
        milestones = build_pet_milestones(
            pet["species"], pet["vaccinated"], pet["dewormed"], pet["sterilized"], pet["health"], p4
        )
        goal_myr = int(sum(m["cost_myr"] for m in milestones))
        raised_myr = int(min(max(0, int(pet.get("care_raised_myr", 0))), max(0, goal_myr - 15)))

        pet["region"] = state_region(int(pet["state_id"]))
        pet["pawpularity_score"] = round(paw_score, 1)
        pet["unadopted_risk_p4"] = round(p4, 4)
        pet["milestones"] = milestones
        pet["care_goal_myr"] = goal_myr
        pet["care_raised_myr"] = raised_myr
        pet["emb_index"] = i
        pet["emb_scale"] = scale
        print(
            f"  {pet['pet_id']:12s} ({pet['state_name'][:10]:10s}) | paw={paw_score:5.1f} | p4={p4:.3f} | "
            f"ms={len(milestones)} goal=RM{goal_myr:3d} raised=RM{raised_myr:3d}{gate_note}"
        )

    flat = np.concatenate(quant_rows, axis=0).astype(np.int8)
    index_path.write_bytes(flat.tobytes())
    catalog_path.write_text(json.dumps(catalog, indent=2) + "\n", encoding="utf-8")
    states = sorted({p["state_name"] for p in catalog})
    print(
        f"\nWrote {index_path.name} ({len(flat)} bytes) and updated {catalog_path.name} "
        f"({len(catalog)} pets across {len(states)} Malaysian states, gate_pass={gate_pass}/{len(catalog)})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
