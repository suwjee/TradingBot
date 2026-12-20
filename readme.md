# TradingBot production release

<!--
Release-Tag: v2.21.3
Source-Main-Tree: 6b19e8745065cb164f531dc5c39d35739b5df0e5
-->

## Release summary

| Field | Value |
| --- | --- |
| Update branch | `production` |
| Release tag | [v2.21.3](https://github.com/suwjee/TradingBot/releases/tag/v2.21.3) |
| Snapshot prepared | `2026-12-21T00:48:05+03:30` |
| Chart package | `3.4.1` |
| Runtime files | 153 |

Start the workstation with [scripts/launcher.bat](scripts/launcher.bat) on Windows or [scripts/start.ps1](scripts/start.ps1) with PowerShell.

## Source and verification

- Source main tree `6b19e8745065cb164f531dc5c39d35739b5df0e5`. The production commit trailer `TradingBot-Main-Source` records the exact source commit.
- Previous production commit [`9446b8367b37a88c85bce1e2bd1ae96856db0e0d`](https://github.com/suwjee/TradingBot/commit/9446b8367b37a88c85bce1e2bd1ae96856db0e0d) created at `2026-12-20T13:55:30+03:30`.
- Run `git rev-parse HEAD` and `git log -1 --format=%cI` to identify this checkout. GitHub records publication time on the release page.

<details>
<summary>Machine-readable metadata and runtime SHA-256</summary>

```json
{
    "schemaVersion":  1,
    "branch":  "production",
    "releaseTag":  "v2.21.3",
    "preparedAt":  "2026-12-21T00:48:05+03:30",
    "chartVersion":  "3.4.1",
    "sourceMainTree":  "6b19e8745065cb164f531dc5c39d35739b5df0e5",
    "previousProduction":  {
                               "commit":  "9446b8367b37a88c85bce1e2bd1ae96856db0e0d",
                               "committedAt":  "2026-12-20T13:55:30+03:30"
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
                   "engine/bridge/live_pipeline.py":  "64fab7acf03d03afe6e3b4aa026d75ab0f280336a07dd802e1f68cf4fdc6fa8f",
                   "engine/bridge/trading_pipeline.py":  "4956f58c7284c81253c6bda9c81ca36d523f4d5728d6a03c101b2494f3ee4d89",
                   "engine/buy_algorithm.py":  "a6b74258febf3fdc1337df7085da0e2d91902e1802871f501a0d16b41c66002a",
                   "engine/pipeline/__init__.py":  "d22a1b81495a6c97b5eccc4d921b1ba4b709bfbcd39be6ef34b9014690b9f460",
                   "engine/pipeline/a_zone_detector.py":  "a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593",
                   "engine/pipeline/blue_line_detector.py":  "0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5",
                   "engine/pipeline/core_utils.py":  "f0764f52943ed3a9b02e90183196f4cabcbcc99217480e063a271cb56c1d4fd0",
                   "engine/pipeline/direction_policy.py":  "a27ac63c2f066311c9381e2ead6fb44f0789f423a37b465da65c80e6329397ea",
                   "engine/pipeline/e_zone_detector.py":  "185cf1f70b444eff68fa9b446fb8eb606338427ffce8d7a24f998fe628cff286",
                   "engine/pipeline/lifecycle_engine.py":  "f201842e2b2ca747f7cc5ba101e6c93a4b4b53b10f684e4d09354c235814aabd",
                   "engine/pipeline/order_audit_engine.py":  "e8205333be001d808000cf962dc89c9cb32d516bfcadd2c4c3311f8bc8af7c00",
                   "engine/pipeline/PL_PH_detector.py":  "193115ae6a0792959ac392e309c4759be024f9272d71e88dc1445a599d16ef89",
                   "engine/pipeline/position_rules.py":  "cd3de201ac741b0930bcbcc94ac250167db0d33c09d0a3654016f10c7885d17f",
                   "engine/pipeline/reaction_engine.py":  "8ee4d58dbdd84b35f225b76e0b49c002df3d1efea8defb1fb6ba5be076a1389f",
                   "engine/pipeline/s_zone_detector.py":  "2f7e26cbb9c47517e7324f550b03bbe390a68c7a27362a73e77186ff9c01abe1",
                   "engine/pipeline/true_false.py":  "e4be32f9654d15fed33100c9ee40856ddf6996fa629386eca280eec0fbec9579",
                   "engine/sell_algorithm.py":  "26c7869e5a9cb017d133c9c766944e03977baddba94ff1a1eec38febc466eb6a",
                   "engine/styles/reaction-detector.css":  "0222b22c17323ae8fab8651d0d8020e36fba6b799b29db18eac274148d3f535a",
                   "scripts/launcher.bat":  "fd916309b69c6602f0c92781d27fd48e6c5e67e736b42dc214e12eaaee69b7b6",
                   "scripts/start.ps1":  "f4dbe0709cab599e5ff5225b08ef3185b012b844c0da4e5c1599294960d3c494"
               }
}
```

</details>
