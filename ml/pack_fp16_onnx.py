#!/usr/bin/env python3
"""
Pack vision_fp32.onnx into web/public/models/vision_fp16.onnx using weight-only
FP16 storage with FP32 compute (FP16 initializers -> Cast(FLOAT) -> FP32 ops).

Why: Dynamic INT8 quantization on MobileNetV3 depthwise convolutions causes
large Pawpularity drift (MAE ~8.5 pts), slows CPU ORT ~6x, and emits WebGPU-
unsupported ConvInteger ops. Weight-only FP16 halves model size (12.44 -> 6.25 MB)
while preserving ~0.02 Pawpularity MAE, 1.00000 embedding cosine fidelity, and
100% native WebGPU + WASM op compatibility.
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
import onnxruntime as ort
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_IN = ROOT / "notebooks" / "vision_fp32.onnx"
DEFAULT_OUT = ROOT / "web" / "public" / "models" / "vision_fp16.onnx"
PETS_DIR = ROOT / "web" / "public" / "pets"

IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(3, 1, 1)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(3, 1, 1)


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


def verify_parity(fp32_path: Path, fp16_path: Path) -> dict:
    imgs = []
    for p in sorted(PETS_DIR.glob("*.jpg")):
        with Image.open(p) as im:
            arr = np.asarray(im.convert("RGB").resize((224, 224), Image.Resampling.BILINEAR), np.float32) / 255.0
        imgs.append(((arr.transpose(2, 0, 1) - IMAGENET_MEAN) / IMAGENET_STD)[None, ...].astype(np.float32))
    assert imgs, f"No demo images found in {PETS_DIR}"

    s32 = ort.InferenceSession(str(fp32_path), providers=["CPUExecutionProvider"])
    s16 = ort.InferenceSession(str(fp16_path), providers=["CPUExecutionProvider"])
    _ = s32.run(None, {"image": imgs[0]})
    _ = s16.run(None, {"image": imgs[0]})

    paw_diffs, flg_diffs, emb_cos, sal_diffs, ms16 = [], [], [], [], []
    for x in imgs:
        p32, c32, e32, sal32 = s32.run(None, {"image": x})
        t0 = time.perf_counter()
        p16, c16, e16, sal16 = s16.run(None, {"image": x})
        ms16.append((time.perf_counter() - t0) * 1000.0)
        paw_diffs.append(abs(float(p32[0, 0] - p16[0, 0])) * 100.0)
        f32 = 1.0 / (1.0 + np.exp(-c32[0]))
        f16 = 1.0 / (1.0 + np.exp(-c16[0]))
        flg_diffs.append(float(np.mean(np.abs(f32 - f16))))
        emb_cos.append(float(np.sum(e32[0] * e16[0])))
        sal_diffs.append(float(np.mean(np.abs(sal32[0] - sal16[0]))))

    return {
        "fp32_mb": round(fp32_path.stat().st_size / 1048576.0, 2),
        "fp16_weights_mb": round(fp16_path.stat().st_size / 1048576.0, 2),
        "fp16_cpu_ms_p50": round(float(np.median(ms16)), 2),
        "paw_mae_pts": round(float(np.mean(paw_diffs)), 5),
        "flags_prob_mae": round(float(np.mean(flg_diffs)), 5),
        "emb_cosine": round(float(np.mean(emb_cos)), 6),
        "saliency_mae": round(float(np.mean(sal_diffs)), 5),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", type=Path, default=DEFAULT_IN)
    ap.add_argument("--dst", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args()
    ops = pack_fp16_weights(args.src, args.dst)
    stats = verify_parity(args.src, args.dst)
    stats["has_convinteger"] = "ConvInteger" in ops
    stats["op_count"] = len(ops)
    print(json.dumps(stats, indent=2))
    assert not stats["has_convinteger"], "Unexpected ConvInteger op"
    assert stats["fp16_weights_mb"] <= 12.0, "Model exceeds 12 MB contract cap"
    assert stats["paw_mae_pts"] < 0.1 and stats["emb_cosine"] > 0.9999
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
