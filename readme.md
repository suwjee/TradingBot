# TradingBot production release

<!--
Release-Tag: v2.18.2
Source-Main-Tree: 0b10484d47f9db20f5ebbb66f5769f3e77a145b7
-->

## Release summary

| Field | Value |
| --- | --- |
| Update branch | `production` |
| Release tag | [v2.18.2](https://github.com/suwjee/TradingBot/releases/tag/v2.18.2) |
| Snapshot prepared | `2026-12-09T01:09:30+03:30` |
| Chart package | `3.4.1` |
| Runtime files | 141 |

Start the workstation with [scripts/launch.bat](scripts/launch.bat) on Windows or [scripts/start.ps1](scripts/start.ps1) with PowerShell.

## Source and verification

- Source main tree `0b10484d47f9db20f5ebbb66f5769f3e77a145b7`. The production commit trailer `TradingBot-Main-Source` records the exact source commit.
- Previous production commit [`83aeea02b0947ee9c4f1a1af49d6bfb1396b2813`](https://github.com/suwjee/TradingBot/commit/83aeea02b0947ee9c4f1a1af49d6bfb1396b2813) created at `2026-12-09T01:02:09+03:30`.
- Run `git rev-parse HEAD` and `git log -1 --format=%cI` to identify this checkout. GitHub records publication time on the release page.

<details>
<summary>Machine-readable metadata and runtime SHA-256</summary>

```json
{
    "schemaVersion":  1,
    "branch":  "production",
    "releaseTag":  "v2.18.2",
    "preparedAt":  "2026-12-09T01:09:30+03:30",
    "chartVersion":  "3.4.1",
    "sourceMainTree":  "0b10484d47f9db20f5ebbb66f5769f3e77a145b7",
    "previousProduction":  {
                               "commit":  "83aeea02b0947ee9c4f1a1af49d6bfb1396b2813",
                               "committedAt":  "2026-12-09T01:02:09+03:30"
                           },
    "runtimeFileCount":  141,
    "sha256":  {
                   ".gitattributes":  "98e4c7f1e72998765aad6d9c62f42f22c9b3c8ec007638ae363be4e5e6019152",
                   "apps/chart/package.json":  "ccc67bd56221067690f27e5ca441af2f737a2147fe0020ffc9ed0c3f68b0b169",
                   "apps/chart/package-lock.json":  "70b1ee1b6b8155c7e5cce06f24852f463406aead4e657938f92e3b723eaeacaf",
                   "apps/chart/src/main.js":  "bf5e2485b87ed48d8d493feeb816a8352f1ed75f74d470562dc71ed5fa4be2d5",
                   "apps/chart/vite.config.js":  "e7b1a98abc53f57bc3d9418a3ce46d5cd52c7e9a84ae335df503612bf2353e43",
                   "engine/__init__.py":  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                   "engine/bridge/__init__.py":  "2bc59770b9d4313c0e6306287d074487b9e1672dbaf3ada9a8be381e7123f0b8",
                   "engine/bridge/cooking_catalog.json":  "03fca76e1677ffab4b450e872346bd98b939d1a09188a82b11b10e566e702fae",
                   "engine/bridge/cooking_conditions.py":  "10f658279faecf1db8039babc6ceb4c32012c0e9930a8053014ac2cbee077c8e",
                   "engine/bridge/cooking_outcomes.py":  "728d700ac37d1271b7e75713780de1efd66e4f96cb0ae45c4c78a3fe998b77b9",
                   "engine/bridge/live_pipeline.py":  "9b7f2cfa90834cca2e7be801a244a6f42a5fec3d8644f3b8218f0f21d55658b4",
                   "engine/bridge/trading_pipeline.py":  "63ef9881bd1bf9490c26e862a897cf40c8bc44a437c7b7458fab35abfd9bc40d",
                   "engine/buy_algorithm.py":  "a6b74258febf3fdc1337df7085da0e2d91902e1802871f501a0d16b41c66002a",
                   "engine/pipeline/__init__.py":  "d22a1b81495a6c97b5eccc4d921b1ba4b709bfbcd39be6ef34b9014690b9f460",
                   "engine/pipeline/a_zone_detector.py":  "a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593",
                   "engine/pipeline/blue_line_detector.py":  "0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5",
                   "engine/pipeline/core_utils.py":  "f0764f52943ed3a9b02e90183196f4cabcbcc99217480e063a271cb56c1d4fd0",
                   "engine/pipeline/direction_policy.py":  "a27ac63c2f066311c9381e2ead6fb44f0789f423a37b465da65c80e6329397ea",
                   "engine/pipeline/e_zone_detector.py":  "ead36fc2d30eb8969252814a4644bd92a6b75eb67e1a3d7644e28c4229fa2c43",
                   "engine/pipeline/lifecycle_engine.py":  "9bf7357462e15e329e5123752f52f82f79e3d0c9f09bc72e5252c63829a6a6ac",
                   "engine/pipeline/order_audit_engine.py":  "25a028c0fdec4e874a55cb35360205ad5fb6131642cfdcc63bd817a5ab454c73",
                   "engine/pipeline/PL_PH_detector.py":  "153a42a665c35deffa6c6d280905d5a5a8754e996e25b0c3ee37c6e774a7cc62",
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
