---
title: TradingBot v2.21.3 calculation and workstation verification
document_role: evidence
lifecycle: historical
owner: release-engineering
created_at: 2026-12-21T00:44:15+03:30
last_modified_at: 2026-12-21T00:44:15+03:30
---

# TradingBot v2.21.3 engineering record

The comparison starts at [v2.21.2 main](https://github.com/suwjee/TradingBot/commit/bebd9c7a888c6995c308dd3b98f411cb0d4feadd). The December 20 measurements cover the Python Engine and bridge. The [architecture](../../docs/architecture/technical-architecture.md) describes the runtime contracts. The [test map](../../docs/development/project-test-map.md) gives the input cuts and execution procedure.

## Calculation changes

- Bounded market indexes share native prices while preserving local candle numbers in each reversal segment. Reaction retains the committed prefix and previews the mutable candle.
- S and E reuse verified stops and ordered inputs. An earlier creation cause or a changed ledger invalidates the affected Order search. Each branch checks ownership and keeps separate mutable causes.
- Order_B feedback reuses a result only when the market, physical Reaction streams, accepted stops, formations and behavior anchors still match. A skipped crossing cursor is discarded. The dedicated Live process also collects short-lived Python objects less frequently.

## What was compared

Five complete five-second histories ran in both directions. Each had a seed, one row inside a bucket, the next bucket boundary and a catch-up through the final native candle. Each horizon covered Apply across builds, Live across builds, and each build's Live against its own fresh Apply. Only the final top-level `timings` field was excluded. The comparison preserved numeric spelling, field order, array order and provenance.

| Direct comparison group | Passed |
| --- | ---: |
| Five histories, two directions, four horizons, four comparisons | 160 |
| Reversal boundaries, including the first subsequent Reaction | 36 |
| Consecutive updates, restart and historical repair | 212 |
| Timing replays against verified output | 82 |
| Total with zero differing bytes | 490 |

| Frozen input | Native rows | Calculation seconds | SHA-256 |
| --- | ---: | ---: | --- |
| FOREXCOM_XAUUSD through 2026-12-03 01-29-35 | 1,446,856 | 60 | `5b8efa835cc5bfaf6765e8015e5f653c452c9f077431912c84136dc9cd0d3f2f` |
| FXCM_USOIL through 2026-11-26 10-04-55 | 1,230,563 | 30 | `78ff994452063b196b068dc34908ee40253401eb609aef24a72f3695064e1693` |
| FOREXCOM_XAUUSD through 2026-12-19 01-29-35 | 531,947 | 30 | `101707b2c3b39bc52ddae0b4048f3ef140c0624065e2aec3e4f647b90c49d0b5` |
| FOREXCOM_XAUUSD through 2026-08-01 00-00-00 | 449,299 | 30 | `d199dce40a744d237875f6b7aae5cdfe0849b0b5591f49512dd1a9b394c3c861` |
| BINANCE_BTCUSDT through 2026-12-20 17-34-30 | 340,975 | 30 | `2e5569f7432073bd16e13a9536fd9fbb90cb24925f484e47314865409ff0d109` |

One additional XAUUSD file covering November 4 through December 7 contained 30,424,985 zero bytes. Input validation failed. Calculations on that file were not run.

## One-minute XAUUSD controls

Windows x64, CPython 3.15.0, all indicator stages, Bridge Output and extended primary. Elapsed time runs from worker start or delta submission to receipt of the complete payload. CPU is process time. Peak memory is the maximum cumulative working set of the worker. Values are baseline → candidate. The speed factor is the ratio of median elapsed times.

| Direction | Scenario | Pairs | Elapsed seconds | CPU seconds | Peak MiB | Reduction | Speed |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Bearish | Cold Apply | 3 | 120.95 → 101.35 | 114.81 → 96.69 | 1510 → 1373 | 16.21% | 1.19× |
| Bearish | Live seed | 2 | 121.57 → 63.92 | 113.97 → 62.63 | 2991 → 2449 | 47.42% | 1.90× |
| Bearish | Inside bucket | 2 | 29.20 → 12.18 | 28.05 → 12.01 | 3075 → 2458 | 58.29% | 2.40× |
| Bearish | Next bucket | 2 | 32.26 → 13.57 | 31.09 → 13.33 | 3075 → 2458 | 57.94% | 2.38× |
| Bearish | Catch-up | 2 | 31.69 → 13.39 | 30.55 → 13.20 | 3075 → 2458 | 57.73% | 2.37× |
| Bullish | Cold Apply | 2 | 89.51 → 69.23 | 82.38 → 66.18 | 1373 → 1372 | 22.66% | 1.29× |
| Bullish | Live seed | 2 | 81.89 → 51.79 | 76.02 → 50.78 | 2314 → 2018 | 36.76% | 1.58× |
| Bullish | Inside bucket | 2 | 23.13 → 8.55 | 21.09 → 8.47 | 2314 → 2032 | 63.05% | 2.71× |
| Bullish | Next bucket | 2 | 24.87 → 9.02 | 23.89 → 8.90 | 2314 → 2032 | 63.74% | 2.76× |
| Bullish | Catch-up | 2 | 21.42 → 8.76 | 19.72 → 8.59 | 2314 → 2032 | 59.12% | 2.45× |

The controls included both execution orders. The forward Live pair used a retained baseline. The reverse pair measured the baseline after the final Live build. An additional bearish cold pair followed inconsistent timings. Including the first concurrent run changes the bearish Apply medians to 128.55 → 134.75 seconds, a 4.82% slowdown. The other gold histories also showed variation across runs. Single-row updates on the largest input still exceeded five seconds. Network, provider, queue and browser latency were outside the timer.

The frozen source inventories cover 21 Python files. The final group changed only Live execution and internal metadata. Apply measurements from the previous group kept their original identity. Two extra cold checks used the final source.

| Inventory | SHA-256 of compact, sorted JSON mapping relative Engine paths to file digests |
| --- | --- |
| Baseline | `032b669da2b032dde12b4fa5e4e0fecb70bae7c1372371c38efc3bf407945285` |
| Retained Apply | `6470a2840b42c234fc9403f6c5d07120377ddccc5dbfb2191c7241c28b328c0e` |
| Final candidate | `7c9d1f56450358d363f29c1ea569486ab1fb2b6ef2ac060a7d170f4811a9cf21` |

## Workstation checks

Advanced Alert records each activation and displays the event time of every matched step. Saving or re-enabling a rule resets its progress without erasing its history. Local tests passed for 21 alert unit cases and 12 integration cases covering the alert UI, background monitoring, Live recovery and cache selection. See [alert behavior](../../docs/architecture/ui-ux-reference.md) and [persistent state](../../docs/operations/local-state.md).

The Windows launcher follows the main-source annotation of production tags. The launcher fixture passed version selection, update and local state protection checks. The [release procedure](../../../scripts/git/README.md) defines the separate candidate and publication checks.
