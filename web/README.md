# PawSpark demo

From the repository root with Node 22.19 or later in the Node 22 line, run the following commands.

```sh
npm --prefix web ci
npm --prefix worker ci
npm --prefix tests ci
npm --prefix web run dev
```

Open the local Vite URL. The development and preview servers run the same request handlers as the Worker with process-local storage. Restarting Vite clears that ledger. The browser uses same-origin URLs, so no API token or live service is required.

## Try the flows

- **PawCard Studio** accepts local JPG, PNG or WebP images up to 15 MB and 48 megapixels. Toggle Smart crop, open Photo insights, change the rescue twin or filter by state. An approved simulated pledge unlocks a 1920 × 2400 PNG for that photo and twin. A copied referral URL contains a code only. No payment SDK, bank transfer, real card details or image upload is involved.
- **Rescuer Widget** updates the budget and risk while you edit the synthetic listing. Use Preview listing to review the public-facing details locally. Use Embed widget to copy a script tag pointing to this installation. For an iframe, point its `src` to `/?embed=rescuer` on the app origin.
- **Fraud Shield** compares the current photo to previously submitted fingerprints. Submit the same photo twice, then toggle Bot burst to simulate a high-velocity session with a single request. Duplicate history can affect pledges from the same IP for ten minutes. Impact shows this ledger’s totals, including approved test pledges.

## Models and assumptions

The source of truth is [contract 1.0.0](../contracts/model_contract.json). The app ships trained vision, adoption and fraud models and a matching Rescue Twin index. The 24 rescue profiles across 12 Malaysian states are fictional and all payments are simulated. The tests below verify execution and consistency. They do not measure predictive accuracy.

1. The contract’s `artifact_path` currently resolves to `/models/vision_fp16.onnx` with FP16 weights and FP32 compute. Preprocessing uses 224 × 224 RGB, NCHW and contract normalization. While downloading the model, the browser gives WebGPU up to 250 ms to return an explicitly non-fallback adapter. Software renderers, unavailable WebGPU and unknown adapters use the smaller WASM runtime. The app retries on WASM after WebGPU errors. The app labels the deterministic demo fallback if the weights are missing or inference fails.
2. Regenerate `twin_index_int8.bin` and `twin_catalog.json` together when changing the vision model. Each row is a signed 128-byte vector, with zero-based `emb_index` and a symmetric scale in the catalog. The browser ranks the local portraits by 55% cosine similarity, 35% adoption delay risk and 10% unmet care needs. The match badge shows cosine similarity.
3. The browser loads `adoption_lgbm.json` and `fraud_lgbm.json` on demand. Both trained exports use `demo: false`, contract feature order, tree counts for path-dependent Shapley contributions and piecewise linear isotonic calibration. The Worker bundles the fraud model and catalog. Rebuild it when either changes.
4. Fresh descriptions use zeroes for unavailable sentiment. The budget is per pet. Food days are a planning proxy of `round(30 + 90 × calibrated probability)`. Unknown care history creates a provisional line item. Tier USD values follow the contract directly and care budgets use its exchange rate.

## Build and verification

```sh
npm --prefix web run build
npm --prefix worker run build
cd worker
npx wrangler deploy --dry-run --outdir dist/dry-run
cd ..
npm --prefix tests test
cd tests
npx playwright install chromium --only-shell
npm run test:browser
```

Playwright starts an isolated Vite preview and compares the served ONNX bytes with the installed file. Forced WASM and automatic selection with Chromium’s SwiftShader software adapter must both run the real model using WASM, with zero WebGPU dispatches. A separate WebGPU integration check overrides only the adapter metadata in an isolated test page. It requires actual SwiftShader compute dispatches. All three runs reject demo fallback. The suite also decodes all 24 portraits, checks the 3,072-byte index and exercises the state filters without re-embedding. Timings cover the first photo and five warm uploads per run. `session.run` times the model call. Analysis also includes pixel preparation, postprocessing and fingerprinting, plus model loading and session setup on the first photo. Both timers exclude image decoding.

Keep `tests/demo-index.ts` for synthetic fixtures only. Running it would overwrite the trained index and catalog scales.

For hosting, serve `web/dist` at the origin root and route `/api/v1/*` on that origin to the [Worker](../worker/README.md). Use HTTPS or localhost for Web Crypto, clipboard and WebGPU. The standalone script can be included in the body of a host listing.

```html
<script src="https://your-app.example/widget.js" defer></script>
```

## Asset sources

The 18 additional Wikimedia Commons portraits have individual CC0 or CC BY credits in [asset-licenses.txt](public/asset-licenses.txt). The original six catalog portraits and the Studio sample are from [Unsplash](https://unsplash.com/license). All names, attributes and funding balances are fictional. Portrait sources include [Milo](https://images.unsplash.com/photo-1558788353-f76d92427f16), [Biscuit](https://images.unsplash.com/photo-1507146426996-ef05306b995a), [Sunny](https://images.unsplash.com/photo-1552053831-71594a27632d), [Tofu](https://images.unsplash.com/photo-1587300003388-59208cc962cb), [Ginger](https://images.unsplash.com/photo-1573865526739-10659fec78a5), [Luna](https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba) and [Pepper](https://images.unsplash.com/photo-1555685812-4b943f1cb0eb). See `asset-licenses.txt` and the generated `licenses.md` in the build for font and library notices.
