# TajaEkor

Use Node 22.19 or later in the Node 22 line. From the repository root, run

```sh
npm --prefix web ci
npm --prefix worker ci
npm --prefix tests ci
npm --prefix web run dev
```

The Vite development and preview servers use the [Worker handlers](../worker/src/api.ts) with process-local storage. Restarting Vite clears those balances. For the SQLite-backed local version, build the web app and run `npm --prefix worker run dev`. All profiles, payments, corporate campaigns and referral credits are simulated.

## Try the flows

- The **Finish-Line Care Board** ranks open milestones for RM 22.50 net care. Filter the 48 profiles by state, region, species and active milestone. Sponsor a pet to see how the balance changes the order. A receipt lists every affected goal.
- **Pet Dedication Studio** processes a JPG, PNG or WebP on the device (up to 15 MB and 48 megapixels). Model 0 accepts dog + cat probability at least 0.25. Only accepted photos reach Model 1, which uses the identical normalized NCHW tensor. The models run on verified hardware WebGPU or WASM. Model or inference errors halt analysis. Neither synthetic predictions nor portrait re-embedding are used. The 6,144-byte INT8 index provides cosine similarity for MMAS with visual weight 0.18. An approved simulated pledge unlocks a 1080 × 1350 certificate. A partial gift receives a contribution certificate.
- **CSR Matching Desk** compares two strategies on the same starting balances. The default preview uses RM 2,000 outside Klang Valley. In the fresh catalog MMAS finishes 44 milestones versus 17 for the static strategy. Prior gifts change the results. Recording a top-up adds only to the shared pool. See [Worker notes](../worker/README.md) for assumptions and receipt verification.
- **Rescuer Widget** estimates the chance of waiting over 100 days. It uses regional isotonic knots when installed and global knots otherwise. Sentiment inputs default to zero. The per-pet food budget uses a planning estimate of 30 + 90 × calibrated probability, rounded to days. TreeSHAP contributions explain model predictions in log-odds.
- **Fraud Shield** checks a 64-bit photo fingerprint and short word-group digests. Try the normal checkout before registering a duplicate. Repeated submissions may affect fraud scores for ten minutes.

Use the EN / BM control to switch languages. To embed the helper on a listing page, set the script origin to this installation. Use `data-lang="ms"` for Bahasa Melayu.

```html
<script src="https://your-app.example/widget.js" data-lang="en" defer></script>
```

## Verification

```sh
npm --prefix web run build
npm --prefix worker run build
npm --prefix tests test
npm --prefix tests run test:browser
```

Playwright uses installed Google Chrome (or `CHROME_PATH`) and the built Worker in local workerd with a fresh SQLite Durable Object. The suite compares the served files with installed weights. It measures each model's session run separately from cold loading and preprocessing. The software adapter test requires automatic WASM selection. An isolated WebGPU integration test overrides adapter metadata on SwiftShader and requires real compute dispatches. It does not measure physical GPU performance.

The [v2 contract](../contracts/model_contract.json) and [reference vectors](../contracts/mmas_golden_vectors.json) define the API and numerical checks. The legacy synthetic fixture generator is isolated under tests and only writes to its own temporary directory.

## Asset sources

The 42 additional Wikimedia Commons portraits have individual CC0 or CC BY credits in [asset-licenses.txt](public/asset-licenses.txt). The original six catalog portraits and the Studio sample are from [Unsplash](https://unsplash.com/license). All names, attributes and funding balances are fictional. Portrait sources include [Milo](https://images.unsplash.com/photo-1558788353-f76d92427f16), [Biscuit](https://images.unsplash.com/photo-1507146426996-ef05306b995a), [Sunny](https://images.unsplash.com/photo-1552053831-71594a27632d), [Tofu](https://images.unsplash.com/photo-1587300003388-59208cc962cb), [Ginger](https://images.unsplash.com/photo-1573865526739-10659fec78a5), [Luna](https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba) and [Pepper](https://images.unsplash.com/photo-1555685812-4b943f1cb0eb). See `asset-licenses.txt` and the generated `licenses.md` in the build for font and library notices.
