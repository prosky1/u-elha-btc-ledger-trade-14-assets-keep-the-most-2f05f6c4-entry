# Strategy: diversified buy-and-hold (ETH 50 / SOL 25 / RAY 25)

## What the bot does

1. On the first line it ever sees for each asset, it buys a fixed share of
   total holdings: **ETH 50%, SOL 25%, RAY 25%**.
2. Afterwards it holds. One exception (see below): a dormant crash stop
   sells an asset if its close falls 400 bps or more below its close 16
   candles earlier. That move never occurred for any asset in the practice
   window, so the stop never fired there; it exists only to cap the
   drawdown term of the score if the final window crashes.
3. It never rebuys after a stop. Three trades in the normal case.

## Why buy-and-hold, not timing

Measured on the kit's practice window (1–4 Dec 2026, 288 steps, exact
integer simulator validated to the pBTC against `grade-local` on the
momentum baseline):

| Strategy | Practice score | Final BTC | Worst DD | Trades |
|---|---:|---:|---:|---:|
| 1-candle momentum baseline | 0.621 | 0.788 | 21.2% | 440 |
| Buy & hold ETH | 1.069 | 1.089 | 1.8% | 1 |
| Buy & hold 50/25/25 (this bot) | **1.063** | 1.083 | 1.9% | 3 |
| Buy & hold 34/33/33 | 1.055 | 1.082 | 2.5% | 3 |
| 16-candle trend (best trend) | 1.046 | 1.072 | 2.5% | 3 |
| Mean reversion, best variant | 1.064 | 1.084 | 1.8% | 3 |
| Rotation into best k-return asset | 0.48–0.88 | — | 6–31% | 29–140 |
| Donchian breakout | 0.73–0.94 | — | 8–15% | 9–69 |

Every timing family scored at or below buy-and-hold on the full window
and on each half (first half / second half, separate runs from 1 BTC:
this bot 0.978 / 1.061). The reasons are structural, not a tuning failure:

- 15-minute returns are slightly **negatively** autocorrelated at lag 1
  (ETH −0.13, SOL −0.16), so 1-candle momentum trades exactly backwards
  and pays 0.6% per round trip for the privilege (the baseline burned
  0.232 BTC in fees).
- Per-candle noise is 0.31–0.46% (sd) against a +0.03% mean drift; no
  threshold I tested separated signal from noise out of sample (halves).
- All three assets drifted up against BTC (+7–10% over the window) with
  small drawdowns, so being long captures the drift while the score's
  (1 − drawdown) factor stays near 1.

## Why these weights

ETH is the heaviest weight because it was the smoothest asset in practice
(worst drawdown 1.8% vs 3.6% SOL / 4.7% RAY) and the most liquid. The
25/25 in SOL and RAY diversify single-asset blow-up risk: if one asset
fell 15% against BTC while the others were flat, a 100% ETH-style
concentration would score ~0.72, this split ~0.86. The cost of that
insurance on the practice window is 0.6% of score versus all-ETH.

## The crash stop

Per asset, the bot keeps the last 17 closes. If the latest close is at
least 400 bps below the close 16 candles earlier, it sells 100% of that
asset and never rebuys. Worst 16-candle returns in practice: ETH −113 bps,
SOL −215 bps, RAY −308 bps — the stop never fired. It only fires on a
move worse than anything in the practice window, where riding it down
would cost far more in final BTC and drawdown than the 0.3% exit fee and
the missed recovery from −4%.

## Implementation notes

- All price arithmetic is `BigInt`; no float ever touches a price.
  Thresholds are computed in basis points with integer division.
- Fill tracking: an order fills at the next candle's open, so the bot
  marks an asset held only when its next line closes exactly 15 minutes
  after the order's line; a later line means the order was rejected.
- Deterministic: no randomness, no clock, no network. Two runs produce
  identical decisions on every line.
