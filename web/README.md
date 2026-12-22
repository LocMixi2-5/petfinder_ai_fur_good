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

The source of truth is [contract 1.0.0](../contracts/model_contract.json). All six rescue profiles and both shipped LightGBM fixtures are synthetic. The scores demonstrate the interface and carry no measured predictive accuracy.

1. Put the trained `vision_int8.onnx` in `web/public/models/` and reload. Rebuild for static hosting. Vision preprocessing is RGB, 224 × 224, NCHW with contract normalization. ORT loads on demand and retries on WASM if WebGPU fails. Without weights the deterministic fallback uses brightness, edge statistics and 8 × 8 luminance and chroma features. The UI identifies the engine, including an error fallback. This demo has no pet detector.
2. Replace `twin_index_int8.bin` and `twin_catalog.json` together. The index has one signed 128-byte vector per row, with zero-based `emb_index` and a symmetric scale in the catalog. The demo portraits are `/pets/<avatar_svg_seed>.jpg`. When only the new ONNX model is installed, the browser re-embeds the bundled demo portraits once per session. For subsequent model changes regenerate the matching index. Ranking uses the 55/35/10 formula. The match badge displays cosine similarity, separate from the ranking score.
3. Replace `adoption_lgbm.json` and `fraud_lgbm.json` with binary LightGBM dumps using `feature_names` in contract order, `tree_info[].tree_structure`, and `calibration` containing `method`, `knots_x` and `knots_y`. Preserve split and leaf counts for path-dependent Shapley contributions. Remove the demo flag or set it to false. Rebuild the Worker when the fraud model or catalog changes. The browser fetches both JSON models locally when needed.
4. Fresh descriptions use zeroes for unavailable sentiment. The budget is per pet. Food days are a planning proxy of `round(30 + 90 × calibrated probability)`. Unknown care history creates a provisional line item. Tier USD values follow the contract directly and care budgets use its exchange rate.

## Build and verification

```sh
npm --prefix web run build
npm --prefix worker run build
npm --prefix tests test
cd tests
npx playwright install chromium --only-shell
npm run test:browser
```

The browser suite starts an isolated Vite preview of the build. It exercises the shipped fixtures, tests a real ONNX session with an in-memory graph and attempts software WebGPU where available. To regenerate **only the synthetic index** from the demo portraits, run `npx tsx demo-index.ts` from `tests/`. That utility replaces the index, catalog scales and demo index fingerprint.

For hosting, serve `web/dist` at the origin root and route `/api/v1/*` on that origin to the [Worker](../worker/README.md). Use HTTPS or localhost for Web Crypto, clipboard and WebGPU. The standalone script can be included in the body of a host listing.

```html
<script src="https://your-app.example/widget.js" defer></script>
```

## Asset sources

The pet photos are local stock portraits from [Unsplash](https://unsplash.com/license). All names, attributes and funding balances are fictional. Portrait sources include [Milo](https://images.unsplash.com/photo-1558788353-f76d92427f16), [Biscuit](https://images.unsplash.com/photo-1507146426996-ef05306b995a), [Sunny](https://images.unsplash.com/photo-1552053831-71594a27632d), [Tofu](https://images.unsplash.com/photo-1587300003388-59208cc962cb), [Ginger](https://images.unsplash.com/photo-1573865526739-10659fec78a5), [Luna](https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba) and [Pepper](https://images.unsplash.com/photo-1555685812-4b943f1cb0eb). See `asset-licenses.txt` and the generated `licenses.md` in the build for font and library notices.
