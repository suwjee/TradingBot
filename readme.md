# TradingBot production release

<!--
Release-Tag: v2.12.3
Source-Main-Tree: 327825b9ef44ca02605b2c40842e0ea887d4bdf2
-->

## Release summary

| Field | Value |
| --- | --- |
| Update branch | `production` |
| Release tag | [v2.12.3](https://github.com/suwjee/TradingBot/releases/tag/v2.12.3) |
| Snapshot prepared | `2026-12-01T06:23:10+03:30` |
| Chart package | `3.4.1` |
| Runtime files | 124 |

Start the workstation with [scripts/launch.bat](scripts/launch.bat) on Windows or [scripts/start.ps1](scripts/start.ps1) with PowerShell.

## Source and verification

- Source main tree `327825b9ef44ca02605b2c40842e0ea887d4bdf2`. The production commit trailer `TradingBot-Main-Source` records the exact source commit.
- Previous production commit [`92fac5381d0f5824a0af7572e48a0f31e2673f4b`](https://github.com/suwjee/TradingBot/commit/92fac5381d0f5824a0af7572e48a0f31e2673f4b) created at `2026-12-01T06:15:32+03:30`.
- Run `git rev-parse HEAD` and `git log -1 --format=%cI` to identify this checkout. GitHub records publication time on the release page.

<details>
<summary>Machine-readable metadata and runtime SHA-256</summary>

```json
{
    "schemaVersion":  1,
    "branch":  "production",
    "releaseTag":  "v2.12.3",
    "preparedAt":  "2026-12-01T06:23:10+03:30",
    "chartVersion":  "3.4.1",
    "sourceMainTree":  "327825b9ef44ca02605b2c40842e0ea887d4bdf2",
    "previousProduction":  {
                               "commit":  "92fac5381d0f5824a0af7572e48a0f31e2673f4b",
                               "committedAt":  "2026-12-01T06:15:32+03:30"
                           },
    "runtimeFileCount":  124,
    "sha256":  {
                   ".gitattributes":  "51fb2d6a51a9926cbeeaa6cbedb5ad529e4e76df4bf67ca41ebbda6414b74a73",
                   "apps/chart/package.json":  "1109691d82e5bd1a022a08329e58543b6467d36dce811ff449b32e325a4bdf03",
                   "apps/chart/package-lock.json":  "04adb55a455419915f860651c77eb6539d10cfab7a72a61f5b2eee9acf308335",
                   "apps/chart/src/main.js":  "5ee39184d5df8b69cf1add1ad4d4b7a2b7a2537e9c5848ec1cd0667bf9dfa30f",
                   "apps/chart/vite.config.js":  "c5a3e946ecbd4f8a550cf836e81bce22f26a63b30fd92f7f5aa677dde597a736",
                   "engine/__init__.py":  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                   "engine/bridge/__init__.py":  "2bc59770b9d4313c0e6306287d074487b9e1672dbaf3ada9a8be381e7123f0b8",
                   "engine/bridge/live_pipeline.py":  "682ac1ced42c41bdab93c7f18c070b089d0fb414ea3d532a4e4e38028eb6c455",
                   "engine/bridge/trading_pipeline.py":  "80bf0a30ea52afc8a410636595a85d2f71e2057ec6eb3ee675aec8ff880f70d6",
                   "engine/buy_algorithm.py":  "a6b74258febf3fdc1337df7085da0e2d91902e1802871f501a0d16b41c66002a",
                   "engine/pipeline/__init__.py":  "d22a1b81495a6c97b5eccc4d921b1ba4b709bfbcd39be6ef34b9014690b9f460",
                   "engine/pipeline/a_zone_detector.py":  "a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593",
                   "engine/pipeline/blue_line_detector.py":  "0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5",
                   "engine/pipeline/core_utils.py":  "f0764f52943ed3a9b02e90183196f4cabcbcc99217480e063a271cb56c1d4fd0",
                   "engine/pipeline/direction_policy.py":  "a27ac63c2f066311c9381e2ead6fb44f0789f423a37b465da65c80e6329397ea",
                   "engine/pipeline/e_zone_detector.py":  "e05301a5812657f599c58e24525486e14e92910203004a1193c411d8a90d9f96",
                   "engine/pipeline/lifecycle_engine.py":  "304848d425630ac4bce8f8e6e976d36312e1b16dac148a226efec4cf84f4f3f2",
                   "engine/pipeline/order_audit_engine.py":  "a7912855fb8ee9bf9447cc5304cf805752bbb1d939015457fea868faaf5d3b8d",
                   "engine/pipeline/PL_PH_detector.py":  "4fcc4820ddd4d374440698d3fcc8fc827e618268b2e378581ac54b5e865b7e6f",
                   "engine/pipeline/position_rules.py":  "fb6795f7e7ca0bf428c2a26fa408bd809000062baccdadbd2d8ffec93367966a",
                   "engine/pipeline/reaction_engine.py":  "0b37fbf91a0f2cdd65fec85eee6c39095e835bc928a98c657f1fe808e204b066",
                   "engine/pipeline/s_zone_detector.py":  "3da3424c2a292ee8fb0f08854462bce57f075721bb370c9619d3e795fd134b78",
                   "engine/pipeline/true_false.py":  "e4be32f9654d15fed33100c9ee40856ddf6996fa629386eca280eec0fbec9579",
                   "engine/sell_algorithm.py":  "26c7869e5a9cb017d133c9c766944e03977baddba94ff1a1eec38febc466eb6a",
                   "engine/styles/reaction-detector.css":  "e222faa3b2c6313e497951cdd631a0df09983a12e0148186911d38cfbe873a2a",
                   "scripts/launch.bat":  "fd916309b69c6602f0c92781d27fd48e6c5e67e736b42dc214e12eaaee69b7b6",
                   "scripts/start.ps1":  "6fe67ed469f98b0abc4457cf388c3d5309b7bdf06d0dc4ff4b3b79b50864e31d"
               }
}
```

</details>
