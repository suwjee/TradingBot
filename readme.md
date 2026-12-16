# TradingBot production release

<!--
Release-Tag: v2.20.4
Source-Main-Tree: cf85e2d07cbe889984f9dee61cf9a2803d979fd9
-->

## Release summary

| Field | Value |
| --- | --- |
| Update branch | `production` |
| Release tag | [v2.20.4](https://github.com/suwjee/TradingBot/releases/tag/v2.20.4) |
| Snapshot prepared | `2026-12-16T10:43:03+03:30` |
| Chart package | `3.4.1` |
| Runtime files | 146 |

Start the workstation with [scripts/launcher.bat](scripts/launcher.bat) on Windows or [scripts/start.ps1](scripts/start.ps1) with PowerShell.

## Source and verification

- Source main tree `cf85e2d07cbe889984f9dee61cf9a2803d979fd9`. The production commit trailer `TradingBot-Main-Source` records the exact source commit.
- Previous production commit [`b3a218b435325e37cc0693ed9d9df23ed930248d`](https://github.com/suwjee/TradingBot/commit/b3a218b435325e37cc0693ed9d9df23ed930248d) created at `2026-12-15T22:23:28+03:30`.
- Run `git rev-parse HEAD` and `git log -1 --format=%cI` to identify this checkout. GitHub records publication time on the release page.

<details>
<summary>Machine-readable metadata and runtime SHA-256</summary>

```json
{
    "schemaVersion":  1,
    "branch":  "production",
    "releaseTag":  "v2.20.4",
    "preparedAt":  "2026-12-16T10:43:03+03:30",
    "chartVersion":  "3.4.1",
    "sourceMainTree":  "cf85e2d07cbe889984f9dee61cf9a2803d979fd9",
    "previousProduction":  {
                               "commit":  "b3a218b435325e37cc0693ed9d9df23ed930248d",
                               "committedAt":  "2026-12-15T22:23:28+03:30"
                           },
    "runtimeFileCount":  146,
    "sha256":  {
                   ".gitattributes":  "98e4c7f1e72998765aad6d9c62f42f22c9b3c8ec007638ae363be4e5e6019152",
                   "apps/chart/package.json":  "ccc67bd56221067690f27e5ca441af2f737a2147fe0020ffc9ed0c3f68b0b169",
                   "apps/chart/package-lock.json":  "70b1ee1b6b8155c7e5cce06f24852f463406aead4e657938f92e3b723eaeacaf",
                   "apps/chart/src/main.js":  "258c83f45e28a088ce8a6fbcfa13b3b2432415146ab75b49a9a47f7a430154d6",
                   "apps/chart/vite.config.js":  "0c8d969e27f5cd2a0cccf1b92cb91377c634a50bd3ffe4a926329d649bd1290f",
                   "engine/__init__.py":  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                   "engine/bridge/__init__.py":  "2bc59770b9d4313c0e6306287d074487b9e1672dbaf3ada9a8be381e7123f0b8",
                   "engine/bridge/cooking_catalog.json":  "03fca76e1677ffab4b450e872346bd98b939d1a09188a82b11b10e566e702fae",
                   "engine/bridge/cooking_conditions.py":  "10f658279faecf1db8039babc6ceb4c32012c0e9930a8053014ac2cbee077c8e",
                   "engine/bridge/cooking_outcomes.py":  "728d700ac37d1271b7e75713780de1efd66e4f96cb0ae45c4c78a3fe998b77b9",
                   "engine/bridge/live_pipeline.py":  "33440a65dc3265565ddb81198b2a45b889dc3055d771ac312e3fb31ed9802dbd",
                   "engine/bridge/trading_pipeline.py":  "03167faada5159d7fdd08efd44c253d55b7e54be32f2df6216f748d80cf13bdc",
                   "engine/buy_algorithm.py":  "a6b74258febf3fdc1337df7085da0e2d91902e1802871f501a0d16b41c66002a",
                   "engine/pipeline/__init__.py":  "d22a1b81495a6c97b5eccc4d921b1ba4b709bfbcd39be6ef34b9014690b9f460",
                   "engine/pipeline/a_zone_detector.py":  "a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593",
                   "engine/pipeline/blue_line_detector.py":  "0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5",
                   "engine/pipeline/core_utils.py":  "f0764f52943ed3a9b02e90183196f4cabcbcc99217480e063a271cb56c1d4fd0",
                   "engine/pipeline/direction_policy.py":  "a27ac63c2f066311c9381e2ead6fb44f0789f423a37b465da65c80e6329397ea",
                   "engine/pipeline/e_zone_detector.py":  "80b30aed6bdd92a6e72d4597cc3a5420817f3b3874ff08ff84977c4d94e66f12",
                   "engine/pipeline/lifecycle_engine.py":  "a669b8f8308be470b29ea048e042dee04f75d2445ad6b4bcc10ff4390ac40114",
                   "engine/pipeline/order_audit_engine.py":  "4327eaeef19733c5194e240c307f9f23a5c190e1030b5eeeaf7390663400bc97",
                   "engine/pipeline/PL_PH_detector.py":  "4355e40daddb479827d4daa97e8b0078ef3d4964debb38daa67085442e6916c8",
                   "engine/pipeline/position_rules.py":  "cd3de201ac741b0930bcbcc94ac250167db0d33c09d0a3654016f10c7885d17f",
                   "engine/pipeline/reaction_engine.py":  "ce6a9665fd41443e36a7927a9ce2b746f982a736d97be511757226b363896d41",
                   "engine/pipeline/s_zone_detector.py":  "9341b76dade255860c1c529c83dee93711ba6e764755e2a87fa7c375ba69aaea",
                   "engine/pipeline/true_false.py":  "e4be32f9654d15fed33100c9ee40856ddf6996fa629386eca280eec0fbec9579",
                   "engine/sell_algorithm.py":  "26c7869e5a9cb017d133c9c766944e03977baddba94ff1a1eec38febc466eb6a",
                   "engine/styles/reaction-detector.css":  "e222faa3b2c6313e497951cdd631a0df09983a12e0148186911d38cfbe873a2a",
                   "scripts/launcher.bat":  "fd916309b69c6602f0c92781d27fd48e6c5e67e736b42dc214e12eaaee69b7b6",
                   "scripts/start.ps1":  "d498126d19dc4f682500d8fc982cce167562842da2c43b451e8155c23d58bd1b"
               }
}
```

</details>
