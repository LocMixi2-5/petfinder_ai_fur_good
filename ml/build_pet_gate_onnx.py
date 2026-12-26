#!/usr/bin/env python3
"""
Build web/public/models/pet_gate_fp16.onnx (Model 0: Non-Pet OOD Gate & Auto-Species).

Uses Apache-2.0 ImageNet-1k pretrained `mobilenetv3_small_100` (~2.54M params)
with an in-graph softmax probability aggregation head over official ILSVRC2012
domestic dog classes (151..268 + dingo 273? -> strict 151..268) and domestic
cat classes (281..285):
    species_probs = [dog_prob, cat_prob, non_pet_prob]

Packed with weight-only FP16 initializers + FP32 compute (zero ConvInteger ops,
100% WebGPU + WASM compatible, ~2.5 MiB).
"""
from __future__ import annotations

import json
import os
import time
from pathlib import Path

# Keep HuggingFace / PyTorch caches on D: to avoid filling C:
CACHE_ROOT = Path(os.environ.get("TAJAEKOR_CACHE_DIR", r"D:\work\.hf_cache"))
os.environ.setdefault("HF_HOME", str(CACHE_ROOT / "hf"))
os.environ.setdefault("TORCH_HOME", str(CACHE_ROOT / "torch"))

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
import onnxruntime as ort
from PIL import Image, ImageDraw
import timm
import torch
import torch.nn as nn

ROOT = Path(__file__).resolve().parents[1]
CONTRACT_PATH = ROOT / "contracts" / "model_contract.json"
PETS_DIR = ROOT / "web" / "public" / "pets"
OUT_FP16 = ROOT / "web" / "public" / "models" / "pet_gate_fp16.onnx"

IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(3, 1, 1)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(3, 1, 1)

# Official ILSVRC2012 0-indexed synset ranges:
# Dogs: 151 (Chihuahua) .. 268 (Mexican hairless) inclusive (118 classes)
# Cats: 281 (tabby) .. 285 (Egyptian cat) inclusive (5 classes)
DOG_START, DOG_END = 151, 268
CAT_START, CAT_END = 281, 285


class PetOODGate(nn.Module):
    def __init__(self, backbone_name: str = "mobilenetv3_small_100") -> None:
        super().__init__()
        self.backbone = timm.create_model(backbone_name, pretrained=True)
        # Precomputed fixed [1000, 2] binary aggregation matrix for ONNX simplicity
        agg = torch.zeros((1000, 2), dtype=torch.float32)
        agg[DOG_START : DOG_END + 1, 0] = 1.0
        agg[CAT_START : CAT_END + 1, 1] = 1.0
        self.register_buffer("agg_mat", agg)

    def forward(self, image: torch.Tensor) -> torch.Tensor:
        logits = self.backbone(image)
        probs = torch.softmax(logits, dim=1)
        pet_pair = torch.matmul(probs, self.agg_mat)  # [B, 2] -> [dog, cat]
        pet_sum = torch.clamp(pet_pair.sum(dim=1, keepdim=True), min=0.0, max=1.0)
        non_pet = 1.0 - pet_sum
        return torch.cat([pet_pair, non_pet], dim=1)


def preprocess(im: Image.Image) -> np.ndarray:
    arr = np.asarray(im.convert("RGB").resize((224, 224), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
    chw = np.transpose(arr, (2, 0, 1))
    return ((chw - IMAGENET_MEAN) / IMAGENET_STD)[None, ...].astype(np.float32)


def pack_fp16_weights(src_path: Path, dst_path: Path) -> list[str]:
    model = onnx.load(str(src_path))
    new_inits = []
    cast_nodes = []
    for init in model.graph.initializer:
        arr = numpy_helper.to_array(init)
        if init.data_type == TensorProto.FLOAT and arr.size >= 64:
            arr16 = np.clip(arr, -65504.0, 65504.0).astype(np.float16)
            fp16_name = f"{init.name}__fp16"
            new_inits.append(numpy_helper.from_array(arr16, name=fp16_name))
            cast_nodes.append(
                helper.make_node("Cast", inputs=[fp16_name], outputs=[init.name], to=TensorProto.FLOAT)
            )
        else:
            new_inits.append(init)
    del model.graph.initializer[:]
    model.graph.initializer.extend(new_inits)
    old_nodes = list(model.graph.node)
    del model.graph.node[:]
    model.graph.node.extend(cast_nodes + old_nodes)
    onnx.checker.check_model(model)
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    onnx.save(model, str(dst_path))
    return sorted({n.op_type for n in model.graph.node})


def make_synthetic_non_pets() -> list[tuple[str, Image.Image]]:
    samples: list[tuple[str, Image.Image]] = []
    # 1. White document / invoice card with black text-like bars
    im = Image.new("RGB", (320, 320), (248, 246, 240))
    d = ImageDraw.Draw(im)
    d.rectangle([24, 24, 296, 68], fill=(30, 63, 53))
    for y in range(90, 290, 24):
        d.rectangle([30, y, 260 - (y % 40), y + 10], fill=(70, 70, 75))
    samples.append(("doc_invoice", im))

    # 2. QR-code style grid
    im = Image.new("RGB", (256, 256), (255, 255, 255))
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(42)
    for r in range(16):
        for c in range(16):
            if rng.random() > 0.5:
                d.rectangle([16 + c * 14, 16 + r * 14, 29 + c * 14, 29 + r * 14], fill=(15, 15, 15))
    samples.append(("qr_pattern", im))

    # 3. Color gradient / landscape stripes
    arr = np.zeros((256, 256, 3), dtype=np.uint8)
    arr[:128, :, 2] = 210
    arr[:128, :, 1] = 150
    arr[128:, :, 1] = 140
    arr[128:, :, 0] = 60
    samples.append(("sky_grass_blocks", Image.fromarray(arr)))

    # 4. Pure noise
    rng2 = np.random.default_rng(7)
    samples.append(("random_noise", Image.fromarray(rng2.integers(0, 255, (256, 256, 3), dtype=np.uint8))))

    # 5. Red stop-sign geometric graphic
    im = Image.new("RGB", (256, 256), (230, 235, 245))
    d = ImageDraw.Draw(im)
    d.polygon([(80, 28), (176, 28), (228, 80), (228, 176), (176, 228), (80, 228), (28, 176), (28, 80)], fill=(195, 32, 32))
    d.rectangle([58, 112, 198, 144], fill=(255, 255, 255))
    samples.append(("geometric_sign", im))

    return samples


def main() -> int:
    contract = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))
    cfg = contract["models"]["model_0_pet_ood_gate"]
    threshold = float(cfg["thresholds"]["accept_pet_prob_gte"])
    print(f"Exporting {cfg['backbone']} -> {OUT_FP16} (threshold pet_prob >= {threshold})")

    model = PetOODGate(cfg["backbone"]).eval()
    dummy = torch.randn(1, 3, 224, 224, dtype=torch.float32)

    tmp_fp32 = CACHE_ROOT / "pet_gate_fp32.onnx"
    tmp_fp32.parent.mkdir(parents=True, exist_ok=True)
    with torch.no_grad():
        torch.onnx.export(
            model,
            (dummy,),
            str(tmp_fp32),
            input_names=["image"],
            output_names=["species_probs"],
            opset_version=17,
            do_constant_folding=True,
            dynamo=False,
        )

    ops = pack_fp16_weights(tmp_fp32, OUT_FP16)
    size_mb = OUT_FP16.stat().st_size / 1048576.0
    print(f"Packed {OUT_FP16.name}: {size_mb:.2f} MiB | ops={len(ops)} ({', '.join(ops)}) | ConvInteger={'ConvInteger' in ops}")
    assert "ConvInteger" not in ops, "Unexpected ConvInteger op!"
    assert size_mb <= float(cfg["max_size_mb"]), f"Model {size_mb:.2f} MiB exceeds cap {cfg['max_size_mb']}"

    # Verify parity FP32 vs FP16 and benchmark on real catalog pets + non-pets
    s32 = ort.InferenceSession(str(tmp_fp32), providers=["CPUExecutionProvider"])
    s16 = ort.InferenceSession(str(OUT_FP16), providers=["CPUExecutionProvider"])
    _ = s16.run(None, {"image": np.zeros((1, 3, 224, 224), dtype=np.float32)})

    catalog = json.loads((ROOT / "web/public/models/twin_catalog.json").read_text(encoding="utf-8"))
    pet_results = []
    max_diff = 0.0
    latencies = []
    for pet in catalog:
        img_path = PETS_DIR / f"{pet['avatar_svg_seed']}.jpg"
        with Image.open(img_path) as im:
            x = preprocess(im)
        p32 = s32.run(None, {"image": x})[0][0]
        t0 = time.perf_counter()
        p16 = s16.run(None, {"image": x})[0][0]
        latencies.append((time.perf_counter() - t0) * 1000.0)
        max_diff = max(max_diff, float(np.max(np.abs(p32 - p16))))
        dog_p, cat_p, non_p = float(p16[0]), float(p16[1]), float(p16[2])
        pet_p = dog_p + cat_p
        pred_sp = "Dog" if dog_p >= cat_p else "Cat"
        pet_results.append((pet["pet_id"], pet["species"], pred_sp, pet_p, dog_p, cat_p))
        print(f"  PET {pet['pet_id']:12s} ({pet['species']:3s}) -> pred={pred_sp:3s} | pet_p={pet_p:.4f} (dog={dog_p:.3f}, cat={cat_p:.3f})")

    accepted = sum(1 for r in pet_results if r[3] >= threshold)
    sp_ok = sum(1 for r in pet_results if r[1] == r[2])
    min_pet_p = min(r[3] for r in pet_results)
    print(f"\nCatalog Pet Check: accepted={accepted}/{len(pet_results)} (min pet_prob={min_pet_p:.4f}) | species_acc={sp_ok}/{len(pet_results)} | p50={np.median(latencies):.2f} ms | fp32_vs_fp16_max_diff={max_diff:.6f}")

    # Test synthetic non-pets + existing UI screenshots if available
    non_pets = make_synthetic_non_pets()
    for p in sorted((ROOT / "demo_recording" / "outputs").glob("screenshot_*.png")):
        with Image.open(p) as im:
            non_pets.append((p.name, im.copy()))

    rejected = 0
    max_nonpet_pet_p = 0.0
    for name, im in non_pets:
        p16 = s16.run(None, {"image": preprocess(im)})[0][0]
        pet_p = float(p16[0] + p16[1])
        max_nonpet_pet_p = max(max_nonpet_pet_p, pet_p)
        ok = pet_p < threshold
        rejected += int(ok)
        print(f"  NON-PET {name:24s} -> pet_p={pet_p:.4f} | rejected={ok}")

    print(f"Non-Pet Check: rejected={rejected}/{len(non_pets)} (max pet_prob={max_nonpet_pet_p:.4f})")
    tmp_fp32.unlink(missing_ok=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
