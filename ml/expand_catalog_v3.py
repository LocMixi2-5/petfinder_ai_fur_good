#!/usr/bin/env python3
"""
Expand the TajaEkor rescue catalog from 24 -> 48 visually audited, open-licensed
(CC0 / CC-BY) Malaysian pet portraits spanning ALL 15 PetFinder Malaysian states
(24 Dogs + 24 Cats), preserving the existing 24 pet_ids verbatim in indices 0..23.

After running this script, run `python ml/build_demo_twin_index.py` to embed all
48 pets with real vision_fp16.onnx, score unadopted_risk_p4 with adoption_lgbm.json,
validate with pet_gate_fp16.onnx, and populate deterministic discrete care milestones.
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRATCH_V3 = Path(
    r"C:\Users\Admin\.gemini\antigravity\brain\c2dc97d0-b84c-4c0d-a6a6-b53e582ca05f\scratch\pet_curation_v3"
)
PETS_DIR = ROOT / "web" / "public" / "pets"
CATALOG_PATH = ROOT / "web" / "public" / "models" / "twin_catalog.json"
ATTR_PATH = ROOT / "ml" / "photo_attributions.txt"

# Visually audited crisp distinct portraits from pet_curation_v3/sheet_dog.jpg
# Tuple: (src_idx, pet_id, display_name, breed_label, age_m, state_id, state_name, rescuer, vax, dew, ster, health, start_raised_myr)
NEW_DOGS_V3 = [
    (0,  "cendol",   "Cendol",   "Black & White Senior Mix",   66, 41367, "Kelantan",        "Shelter",            2, 2, 2, 2, 70),
    (3,  "dodol",    "Dodol",    "Cream Kampung Shepherd Mix", 34, 41334, "Perlis",          "Individual Rescuer", 2, 1, 2, 1, 45),
    (4,  "laksa",    "Laksa",    "Grey & White Terrier Mix",   46, 41415, "Labuan",          "Shelter",            2, 2, 2, 1, 130),
    (5,  "sambal",   "Sambal",   "Tan & White Terrier Mix",    32, 41335, "Pahang",          "Shelter",            2, 1, 2, 1, 105),
    (7,  "rendang",  "Rendang",  "Copper Wirehair Mix",        58, 41325, "Kedah",           "Shelter",            2, 2, 2, 2, 15),
    (8,  "ondeh",    "Ondeh",    "White Kampung Terrier",      26, 41361, "Terengganu",      "Individual Rescuer", 1, 2, 2, 1, 70),
    (9,  "durian",   "Durian",   "Yellow Labrador Mix",        52, 41345, "Sabah",           "Shelter",            2, 2, 2, 1, 125),
    (10, "manggis",  "Manggis",  "Silky Brown Terrier Mix",    40, 41342, "Sarawak",         "Shelter",            2, 1, 2, 1, 50),
    (12, "rambutan", "Rambutan", "Golden Kampung Hound",       64, 41330, "Perak",           "Shelter",            2, 2, 2, 2, 135),
    (13, "keropok",  "Keropok",  "Black & Tan Dachshund Mix",  48, 41324, "Melaka",          "Individual Rescuer", 1, 1, 2, 1, 45),
    (18, "tapai",    "Tapai",    "White Maltese Mix",          12, 41332, "Negeri Sembilan", "Individual Rescuer", 2, 1, 2, 1, 40),
    (20, "pulut",    "Pulut",    "Black Kampung Puppy",         6, 41336, "Johor",           "Shelter",            2, 2, 2, 1, 15),
]

# Visually audited crisp distinct portraits from pet_curation_v3/sheet_cat.jpg
NEW_CATS_V3 = [
    (0,  "pisang",   "Pisang",   "Black & White Tabby",        42, 41367, "Kelantan",        "Shelter",            2, 2, 2, 1, 55),
    (2,  "kelapa",   "Kelapa",   "Brown Tabby Kitten",          5, 41334, "Perlis",          "Individual Rescuer", 2, 2, 2, 1, 15),
    (3,  "mutiara",  "Mutiara",  "White Odd-Eyed Shorthair",   26, 41415, "Labuan",          "Individual Rescuer", 2, 1, 2, 1, 90),
    (4,  "nangka",   "Nangka",   "Calico Kampung Kitten",       6, 41342, "Sarawak",         "Individual Rescuer", 2, 2, 2, 1, 60),
    (5,  "tempe",    "Tempe",    "Striped Street Kitten",       7, 41324, "Melaka",          "Shelter",            2, 1, 2, 1, 35),
    (8,  "apam",     "Apam",     "Deep Ginger Tabby",          38, 41332, "Negeri Sembilan", "Shelter",            2, 2, 2, 1, 115),
    (11, "timah",    "Timah",    "Silver Shorthair Tabby",     32, 41330, "Perak",           "Individual Rescuer", 1, 2, 2, 1, 55),
    (12, "langsat",  "Langsat",  "Grey Street Tabby",          56, 41345, "Sabah",           "Shelter",            2, 2, 2, 2, 110),
    (16, "kicap",    "Kicap",    "Marmalade Kampung Cat",      46, 41327, "Pulau Pinang",    "Shelter",            2, 1, 2, 1, 95),
    (17, "serai",    "Serai",    "Seal-Point Siamese Mix",     24, 41401, "Kuala Lumpur",    "Individual Rescuer", 1, 1, 2, 1, 35),
    (19, "halia",    "Halia",    "Green-Eyed Street Tabby",    54, 41335, "Pahang",          "Shelter",            2, 2, 2, 1, 120),
    (24, "limau",    "Limau",    "Dilute Calico Street Cat",   48, 41326, "Selangor",        "Shelter",            2, 2, 2, 2, 55),
]


def main() -> int:
    dogs_meta = json.loads((SCRATCH_V3 / "candidates_dog.json").read_text(encoding="utf-8"))
    cats_meta = json.loads((SCRATCH_V3 / "candidates_cat.json").read_text(encoding="utf-8"))

    existing = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    new_ids = {r[1] for r in NEW_DOGS_V3} | {r[1] for r in NEW_CATS_V3}
    # Preserve the existing 24 pets cleanly at indices 0..23 (idempotent if re-run)
    base24 = [p for p in existing if p["pet_id"] not in new_ids]
    assert len(base24) == 24, f"Expected 24 base pets, got {len(base24)}"

    existing_attrs = ATTR_PATH.read_text(encoding="utf-8").splitlines()
    # Keep header + existing v2 lines, strip any previous v3 block for idempotency
    marker = "# --- TajaEkor v3 Expansion (24 Additional Portraits Across All 15 Malaysian States) ---"
    if marker in existing_attrs:
        existing_attrs = existing_attrs[: existing_attrs.index(marker)]
    while existing_attrs and not existing_attrs[-1].strip():
        existing_attrs.pop()

    v3_attr_lines = ["", marker]
    catalog = list(base24)

    for species, rows, meta_list in (("Dog", NEW_DOGS_V3, dogs_meta), ("Cat", NEW_CATS_V3, cats_meta)):
        for src_idx, slug, name, breed, age_m, state_id, state_name, rescuer, vax, dew, ster, health, raised in rows:
            m = meta_list[src_idx]
            src_file = Path(m["file"])
            dst_file = PETS_DIR / f"{slug}.jpg"
            shutil.copy2(src_file, dst_file)
            v3_attr_lines.append(
                f"- web/public/pets/{slug}.jpg ({species} '{name}') | License: {m['license']} | "
                f"Author: {m['artist']} | Source: {m['desc_url']}"
            )
            catalog.append({
                "pet_id": slug,
                "display_name": name,
                "species": species,
                "breed_label": breed,
                "age_months": age_m,
                "state_id": state_id,
                "state_name": state_name,
                "rescuer_type": rescuer,
                "vaccinated": vax,
                "dewormed": dew,
                "sterilized": ster,
                "health": health,
                "unadopted_risk_p4": 0.45,
                "care_goal_myr": 350,
                "care_raised_myr": int(raised),
                "pawpularity_score": float(m["paw"]),
                "emb_index": len(catalog),
                "emb_scale": 0.002,
                "avatar_svg_seed": slug,
            })

    CATALOG_PATH.write_text(json.dumps(catalog, indent=2) + "\n", encoding="utf-8")
    ATTR_PATH.write_text("\n".join(existing_attrs + v3_attr_lines) + "\n", encoding="utf-8")
    n_dogs = sum(1 for p in catalog if p["species"] == "Dog")
    n_cats = sum(1 for p in catalog if p["species"] == "Cat")
    n_states = len({p["state_name"] for p in catalog})
    print(f"Expanded catalog to {len(catalog)} pets ({n_dogs} Dogs + {n_cats} Cats) across {n_states}/15 Malaysian states.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
