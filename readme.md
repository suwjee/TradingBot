# TradingBot production release

<!--
Release-Tag: v2.16.0
Source-Main-Tree: f7911a3bbb47c39b2b133e3d336416c01fe8d14c
-->

## Release summary

| Field | Value |
| --- | --- |
| Update branch | `production` |
| Release tag | [v2.16.0](https://github.com/suwjee/TradingBot/releases/tag/v2.16.0) |
| Snapshot prepared | `2026-12-05T02:04:31+03:30` |
| Chart package | `3.4.1` |
| Runtime files | 137 |

Start the workstation with [scripts/launch.bat](scripts/launch.bat) on Windows or [scripts/start.ps1](scripts/start.ps1) with PowerShell.

## Source and verification

- Source main tree `f7911a3bbb47c39b2b133e3d336416c01fe8d14c`. The production commit trailer `TradingBot-Main-Source` records the exact source commit.
- Previous production commit [`c0303c60ca70360d863a49856038d010047fff4f`](https://github.com/suwjee/TradingBot/commit/c0303c60ca70360d863a49856038d010047fff4f) created at `2026-12-04T20:31:40+03:30`.
- Run `git rev-parse HEAD` and `git log -1 --format=%cI` to identify this checkout. GitHub records publication time on the release page.

<details>
<summary>Machine-readable metadata and runtime SHA-256</summary>

```json
{
    "schemaVersion":  1,
    "branch":  "production",
    "releaseTag":  "v2.16.0",
    "preparedAt":  "2026-12-05T02:04:31+03:30",
    "chartVersion":  "3.4.1",
    "sourceMainTree":  "f7911a3bbb47c39b2b133e3d336416c01fe8d14c",
    "previousProduction":  {
                               "commit":  "c0303c60ca70360d863a49856038d010047fff4f",
                               "committedAt":  "2026-12-04T20:31:40+03:30"
                           },
    "runtimeFileCount":  137,
    "sha256":  {
                   ".gitattributes":  "51fb2d6a51a9926cbeeaa6cbedb5ad529e4e76df4bf67ca41ebbda6414b74a73",
                   "apps/chart/package.json":  "1109691d82e5bd1a022a08329e58543b6467d36dce811ff449b32e325a4bdf03",
                   "apps/chart/package-lock.json":  "04adb55a455419915f860651c77eb6539d10cfab7a72a61f5b2eee9acf308335",
                   "apps/chart/src/main.js":  "ec4800992a304ec62699c70ef0a47fde1101f67605e9c61fe37558ab781bce56",
                   "apps/chart/vite.config.js":  "1d5e7c931ac55cd3513f474eef99174afd597a7a0680fa065a855d541b7cd6c5",
                   "engine/__init__.py":  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                   "engine/bridge/__init__.py":  "2bc59770b9d4313c0e6306287d074487b9e1672dbaf3ada9a8be381e7123f0b8",
                   "engine/bridge/cooking_catalog.json":  "03fca76e1677ffab4b450e872346bd98b939d1a09188a82b11b10e566e702fae",
                   "engine/bridge/cooking_conditions.py":  "10f658279faecf1db8039babc6ceb4c32012c0e9930a8053014ac2cbee077c8e",
                   "engine/bridge/cooking_outcomes.py":  "728d700ac37d1271b7e75713780de1efd66e4f96cb0ae45c4c78a3fe998b77b9",
                   "engine/bridge/live_pipeline.py":  "7937206271cda4f594c69e81d488be38153914dafd981d99b814afa0de150850",
                   "engine/bridge/trading_pipeline.py":  "6f74432f98e0ac5754b28ebce395c3140677259ca19f546dc873a8717986162f",
                   "engine/buy_algorithm.py":  "a6b74258febf3fdc1337df7085da0e2d91902e1802871f501a0d16b41c66002a",
                   "engine/pipeline/__init__.py":  "d22a1b81495a6c97b5eccc4d921b1ba4b709bfbcd39be6ef34b9014690b9f460",
                   "engine/pipeline/a_zone_detector.py":  "a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593",
                   "engine/pipeline/blue_line_detector.py":  "0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5",
                   "engine/pipeline/core_utils.py":  "f0764f52943ed3a9b02e90183196f4cabcbcc99217480e063a271cb56c1d4fd0",
                   "engine/pipeline/direction_policy.py":  "a27ac63c2f066311c9381e2ead6fb44f0789f423a37b465da65c80e6329397ea",
                   "engine/pipeline/e_zone_detector.py":  "70d5983bca61fd73d8f8f6d280513b621636321763ae2e521aaf6628f703e0ff",
                   "engine/pipeline/lifecycle_engine.py":  "9bf7357462e15e329e5123752f52f82f79e3d0c9f09bc72e5252c63829a6a6ac",
                   "engine/pipeline/order_audit_engine.py":  "7c79e9dc48b3930de1db1ad23f91932239767666ffc1dc6943eda91fbe758705",
                   "engine/pipeline/PL_PH_detector.py":  "4fcc4820ddd4d374440698d3fcc8fc827e618268b2e378581ac54b5e865b7e6f",
                   "engine/pipeline/position_rules.py":  "cd3de201ac741b0930bcbcc94ac250167db0d33c09d0a3654016f10c7885d17f",
                   "engine/pipeline/reaction_engine.py":  "0b37fbf91a0f2cdd65fec85eee6c39095e835bc928a98c657f1fe808e204b066",
                   "engine/pipeline/s_zone_detector.py":  "3da3424c2a292ee8fb0f08854462bce57f075721bb370c9619d3e795fd134b78",
                   "engine/pipeline/true_false.py":  "e4be32f9654d15fed33100c9ee40856ddf6996fa629386eca280eec0fbec9579",
                   "engine/sell_algorithm.py":  "26c7869e5a9cb017d133c9c766944e03977baddba94ff1a1eec38febc466eb6a",
                   "engine/styles/reaction-detector.css":  "e222faa3b2c6313e497951cdd631a0df09983a12e0148186911d38cfbe873a2a",
                   "scripts/launch.bat":  "fd916309b69c6602f0c92781d27fd48e6c5e67e736b42dc214e12eaaee69b7b6",
                   "scripts/start.ps1":  "2a3b5a48905db517805822bbc37450860062b4fcf1602168b8c6f9e17bfb7d31"
               }
}
```

</details>
