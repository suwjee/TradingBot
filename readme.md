# TradingBot production release

<!--
Release-Tag: v2.21.2
Source-Main-Tree: 14778e60306e384c748a07941ca9437677999a41
-->

## Release summary

| Field | Value |
| --- | --- |
| Update branch | `production` |
| Release tag | [v2.21.2](https://github.com/suwjee/TradingBot/releases/tag/v2.21.2) |
| Snapshot prepared | `2026-12-20T13:54:42+03:30` |
| Chart package | `3.4.1` |
| Runtime files | 153 |

Start the workstation with [scripts/launcher.bat](scripts/launcher.bat) on Windows or [scripts/start.ps1](scripts/start.ps1) with PowerShell.

## Source and verification

- Source main tree `14778e60306e384c748a07941ca9437677999a41`. The production commit trailer `TradingBot-Main-Source` records the exact source commit.
- Previous production commit [`1ec544ded95e06b28594185f4446cbb79a1a22d6`](https://github.com/suwjee/TradingBot/commit/1ec544ded95e06b28594185f4446cbb79a1a22d6) created at `2026-12-20T13:29:02+03:30`.
- Run `git rev-parse HEAD` and `git log -1 --format=%cI` to identify this checkout. GitHub records publication time on the release page.

<details>
<summary>Machine-readable metadata and runtime SHA-256</summary>

```json
{
    "schemaVersion":  1,
    "branch":  "production",
    "releaseTag":  "v2.21.2",
    "preparedAt":  "2026-12-20T13:54:42+03:30",
    "chartVersion":  "3.4.1",
    "sourceMainTree":  "14778e60306e384c748a07941ca9437677999a41",
    "previousProduction":  {
                               "commit":  "1ec544ded95e06b28594185f4446cbb79a1a22d6",
                               "committedAt":  "2026-12-20T13:29:02+03:30"
                           },
    "runtimeFileCount":  153,
    "sha256":  {
                   ".gitattributes":  "98e4c7f1e72998765aad6d9c62f42f22c9b3c8ec007638ae363be4e5e6019152",
                   "apps/chart/package.json":  "a5164e168538226701baa4a05274a228239af46cc8986ce0fcc24125dfd67252",
                   "apps/chart/package-lock.json":  "b06a6782219dab71d586d6fc7f03383664e42a8fcd1be21c72d56aba834b61be",
                   "apps/chart/src/main.js":  "f7ad244aeb834022aa45c74e0d9edcea6323b3c09da9621dab5801ce8b4831cc",
                   "apps/chart/vite.config.js":  "1833297f86612c0c71e69046e5eb68d51070a4553e95e8bd1cef7bcaeb24ee2e",
                   "engine/__init__.py":  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                   "engine/bridge/__init__.py":  "2bc59770b9d4313c0e6306287d074487b9e1672dbaf3ada9a8be381e7123f0b8",
                   "engine/bridge/cooking_catalog.json":  "03fca76e1677ffab4b450e872346bd98b939d1a09188a82b11b10e566e702fae",
                   "engine/bridge/cooking_conditions.py":  "10f658279faecf1db8039babc6ceb4c32012c0e9930a8053014ac2cbee077c8e",
                   "engine/bridge/cooking_outcomes.py":  "728d700ac37d1271b7e75713780de1efd66e4f96cb0ae45c4c78a3fe998b77b9",
                   "engine/bridge/live_pipeline.py":  "c3ae1bab0952b651c5efc80614b1f9b363e8ff5d50ecb00ce5386a495450fe9a",
                   "engine/bridge/trading_pipeline.py":  "9a56e62fb69b0b1bcb675f53950c963090893f98e6e796e3510c34a3e9f85fc4",
                   "engine/buy_algorithm.py":  "a6b74258febf3fdc1337df7085da0e2d91902e1802871f501a0d16b41c66002a",
                   "engine/pipeline/__init__.py":  "d22a1b81495a6c97b5eccc4d921b1ba4b709bfbcd39be6ef34b9014690b9f460",
                   "engine/pipeline/a_zone_detector.py":  "a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593",
                   "engine/pipeline/blue_line_detector.py":  "0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5",
                   "engine/pipeline/core_utils.py":  "f0764f52943ed3a9b02e90183196f4cabcbcc99217480e063a271cb56c1d4fd0",
                   "engine/pipeline/direction_policy.py":  "a27ac63c2f066311c9381e2ead6fb44f0789f423a37b465da65c80e6329397ea",
                   "engine/pipeline/e_zone_detector.py":  "6f5424bf623e64dc3cc92b845eca15f17cced399b2444be3c93f2a81dd9cfc31",
                   "engine/pipeline/lifecycle_engine.py":  "8ea5ee478c1f1aa88eb79452e86deee846e3b5a7530628476734b45b7eff5032",
                   "engine/pipeline/order_audit_engine.py":  "91274b5fbab780ae454f352ce50b6c155a5faf879e538b2db6077a2ba4dc2836",
                   "engine/pipeline/PL_PH_detector.py":  "34779142d84b8732325a0912a7b71ea701bd7a88f54016735a99fc1513d06f8c",
                   "engine/pipeline/position_rules.py":  "cd3de201ac741b0930bcbcc94ac250167db0d33c09d0a3654016f10c7885d17f",
                   "engine/pipeline/reaction_engine.py":  "0bb68874ccb650fe46deb75ab495bdeabb491bd203d02cedaeaa3e090bc03890",
                   "engine/pipeline/s_zone_detector.py":  "9341b76dade255860c1c529c83dee93711ba6e764755e2a87fa7c375ba69aaea",
                   "engine/pipeline/true_false.py":  "e4be32f9654d15fed33100c9ee40856ddf6996fa629386eca280eec0fbec9579",
                   "engine/sell_algorithm.py":  "26c7869e5a9cb017d133c9c766944e03977baddba94ff1a1eec38febc466eb6a",
                   "engine/styles/reaction-detector.css":  "0222b22c17323ae8fab8651d0d8020e36fba6b799b29db18eac274148d3f535a",
                   "scripts/launcher.bat":  "fd916309b69c6602f0c92781d27fd48e6c5e67e736b42dc214e12eaaee69b7b6",
                   "scripts/start.ps1":  "03dec4d5ae1c4605aef917fa890fac991e838a67405d5ba5eb48d50006a91e6e"
               }
}
```

</details>
