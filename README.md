# BTC Ledger: Trade 14 Assets, Keep the Most BTC

[![BTC Ledger](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/prosky1/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4-entry/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/prosky1/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4-entry/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A bot for the make.fun competition
[u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4):
it starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC
on 15-minute candles, scored on final BTC × (1 − worst drawdown).

## Strategy

Diversified buy-and-hold: on the first line of each asset it buys a fixed
share of total holdings — **ETH 50%, SOL 25%, RAY 25%** — then holds, with
one dormant crash stop (sell an asset if its close falls 400 bps below its
close 16 candles earlier; never fired in the practice window). See
[STRATEGY.md](STRATEGY.md) for the measured evidence: timing families
(momentum, trend, breakout, rotation, mean reversion) all scored at or
below buy-and-hold on the practice window and on each half, because
15-minute returns are slightly negatively autocorrelated and a 0.6%
round-trip fee eats any timing edge.

## Practice result (kit grade-local)

- **Score: 1.0626 BTC** (final 1.083 BTC, worst drawdown 1.9%, 3 trades)
- Kit momentum baseline for comparison: 0.621 BTC (440 trades)
- First half / second half: 0.978 / 1.061

## Run

`main.ts` (Node 22) reads one JSON candle per line on stdin and writes one
JSON decision per line on stdout. No dependencies, no network, deterministic.
