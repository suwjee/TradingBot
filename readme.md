# TradingBot production release

<!--
Release-Tag: v2.19.0
Source-Main-Tree: 9bc522de4072a69baf45bc5217bc3cfb482e7aaf
-->

## Release summary

| Field | Value |
| --- | --- |
| Update branch | `production` |
| Release tag | [v2.19.0](https://github.com/suwjee/TradingBot/releases/tag/v2.19.0) |
| Snapshot prepared | `2026-12-11T09:32:22+03:30` |
| Chart package | `3.4.1` |
| Runtime files | 141 |

Start the workstation with [scripts/launch.bat](scripts/launch.bat) on Windows or [scripts/start.ps1](scripts/start.ps1) with PowerShell.

## Source and verification

- Source main tree `9bc522de4072a69baf45bc5217bc3cfb482e7aaf`. The production commit trailer `TradingBot-Main-Source` records the exact source commit.
- Previous production commit [`b4dd4a07d0d371705153eea6f7f83b07885ac6c2`](https://github.com/suwjee/TradingBot/commit/b4dd4a07d0d371705153eea6f7f83b07885ac6c2) created at `2026-12-09T19:16:22+03:30`.
- Run `git rev-parse HEAD` and `git log -1 --format=%cI` to identify this checkout. GitHub records publication time on the release page.

<details>
<summary>Machine-readable metadata and runtime SHA-256</summary>

```json
{
    "schemaVersion":  1,
    "branch":  "production",
    "releaseTag":  "v2.19.0",
    "preparedAt":  "2026-12-11T09:32:22+03:30",
    "chartVersion":  "3.4.1",
    "sourceMainTree":  "9bc522de4072a69baf45bc5217bc3cfb482e7aaf",
    "previousProduction":  {
                               "commit":  "b4dd4a07d0d371705153eea6f7f83b07885ac6c2",
                               "committedAt":  "2026-12-09T19:16:22+03:30"
                           },
    "runtimeFileCount":  141,
    "sha256":  {
                   ".gitattributes":  "98e4c7f1e72998765aad6d9c62f42f22c9b3c8ec007638ae363be4e5e6019152",
                   "apps/chart/package.json":  "ccc67bd56221067690f27e5ca441af2f737a2147fe0020ffc9ed0c3f68b0b169",
                   "apps/chart/package-lock.json":  "70b1ee1b6b8155c7e5cce06f24852f463406aead4e657938f92e3b723eaeacaf",
                   "apps/chart/src/main.js":  "c717d3415112bd1b63349c54e4753b697db01a6bcaa654e0d09333cddf6315fc",
                   "apps/chart/vite.config.js":  "e7b1a98abc53f57bc3d9418a3ce46d5cd52c7e9a84ae335df503612bf2353e43",
                   "engine/__init__.py":  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                   "engine/bridge/__init__.py":  "2bc59770b9d4313c0e6306287d074487b9e1672dbaf3ada9a8be381e7123f0b8",
                   "engine/bridge/cooking_catalog.json":  "03fca76e1677ffab4b450e872346bd98b939d1a09188a82b11b10e566e702fae",
                   "engine/bridge/cooking_conditions.py":  "10f658279faecf1db8039babc6ceb4c32012c0e9930a8053014ac2cbee077c8e",
                   "engine/bridge/cooking_outcomes.py":  "728d700ac37d1271b7e75713780de1efd66e4f96cb0ae45c4c78a3fe998b77b9",
                   "engine/bridge/live_pipeline.py":  "b6b576e830a467357a086c26984845e4ec117a8a46d0f8a20928e41028f5feed",
                   "engine/bridge/trading_pipeline.py":  "b324efb0d88190e0b386adb972be5413b779b97481ac3310a404c81b0dd50f1c",
                   "engine/buy_algorithm.py":  "a6b74258febf3fdc1337df7085da0e2d91902e1802871f501a0d16b41c66002a",
                   "engine/pipeline/__init__.py":  "d22a1b81495a6c97b5eccc4d921b1ba4b709bfbcd39be6ef34b9014690b9f460",
                   "engine/pipeline/a_zone_detector.py":  "a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593",
                   "engine/pipeline/blue_line_detector.py":  "0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5",
                   "engine/pipeline/core_utils.py":  "f0764f52943ed3a9b02e90183196f4cabcbcc99217480e063a271cb56c1d4fd0",
                   "engine/pipeline/direction_policy.py":  "a27ac63c2f066311c9381e2ead6fb44f0789f423a37b465da65c80e6329397ea",
                   "engine/pipeline/e_zone_detector.py":  "fdf5bf27b293f6b3ede88b109503d12531290fcd335e2b796a1d4776a533b754",
                   "engine/pipeline/lifecycle_engine.py":  "cd470d24ea145b68ffb98eb46ea46f67d13f74d5f7dea0b1f8ff02fec6f33379",
                   "engine/pipeline/order_audit_engine.py":  "ce136ad157d9a425f55cfcec66fa2b5dc5704b674bafcef469b9120e93bc8d23",
                   "engine/pipeline/PL_PH_detector.py":  "3aff48b8474f8a655c5118a25d389777d4872be821c032da226c2f6f794fc402",
                   "engine/pipeline/position_rules.py":  "cd3de201ac741b0930bcbcc94ac250167db0d33c09d0a3654016f10c7885d17f",
                   "engine/pipeline/reaction_engine.py":  "73114121f36fda0c0b9e1df8bc1eafc487c6ca12cb8728260869b53abdf869dc",
                   "engine/pipeline/s_zone_detector.py":  "9341b76dade255860c1c529c83dee93711ba6e764755e2a87fa7c375ba69aaea",
                   "engine/pipeline/true_false.py":  "e4be32f9654d15fed33100c9ee40856ddf6996fa629386eca280eec0fbec9579",
                   "engine/sell_algorithm.py":  "26c7869e5a9cb017d133c9c766944e03977baddba94ff1a1eec38febc466eb6a",
                   "engine/styles/reaction-detector.css":  "e222faa3b2c6313e497951cdd631a0df09983a12e0148186911d38cfbe873a2a",
                   "scripts/launch.bat":  "fd916309b69c6602f0c92781d27fd48e6c5e67e736b42dc214e12eaaee69b7b6",
                   "scripts/start.ps1":  "d8ec54d67521b65f7ed452055b588a3ddaa93a514c5ac04d2f675c45bf5a57b6"
               }
}
```

</details>
