// BTC Ledger bot: diversified buy-and-hold with a dormant crash stop.
//
// Rationale (measured on the kit's practice window, 1-4 Dec 2026, 288 steps):
//   - The kit's 1-candle momentum baseline whipsaws: 440 trades, 0.232 BTC of
//     fees, practice score 0.621 BTC. Every timing family I backtested
//     (1-candle momentum, 2/4/8/16-candle trend, Donchian breakout, rotation
//     into the best k-candle return, mean reversion with take-profit/stop)
//     scored at or below buy-and-hold on the full window AND on each half.
//     At 15-minute horizons the assets' returns are slightly negatively
//     autocorrelated at lag 1, the per-candle noise (0.31-0.46% sd) swamps
//     the signal, and a 0.6% round-trip fee eats any edge timing finds.
//   - All three assets drifted up against BTC over the window (ETH +9.5%,
//     SOL +7.1%, RAY +9.9%) with small drawdowns, so being long captures the
//     drift and the score's (1 - drawdown) factor stays near 1.
//   - So this bot buys once, at the first line of each asset, and holds:
//     ETH 50%, SOL 25%, RAY 25% of total holdings. ETH is the heaviest
//     weight: it was the smoothest asset in practice (worst drawdown 1.8%
//     vs 3.6% SOL / 4.7% RAY) and the most liquid. Three trades total in
//     the normal case, ~0.6% of starting capital in fees, no whipsaw.
//   - Crash stop: an asset is sold in full if its close falls 400 bps or
//     more below its close 16 candles earlier, and is never rebought. The
//     worst 16-candle returns in practice were ETH -113 bps, SOL -215 bps,
//     RAY -308 bps, so the stop never fired there; it exists only to cap
//     the drawdown term of the score if the final window crashes. A stop
//     at 200-300 bps DID fire in practice and cost 2.8-5.5% of score (the
//     dips recovered), which is why the threshold sits at 400 bps, beyond
//     anything the practice window produced.
//   - Measured practice score (exact local simulator, validated to the pBTC
//     against grade-local on the momentum baseline and on this bot's v1):
//     1.0626 BTC, final 1.083 BTC, worst drawdown 1.9%, 3 trades.
//     First half 0.978, second half 1.061 (separate runs from 1 BTC).
//
// Protocol (agent-fun/btc-ledger/v1): one JSON object per stdin line, one
// JSON decision per line on stdout, nothing else. Prices are decimal integer
// strings in pBTC; all arithmetic here is BigInt so no float ever touches
// a price. Deterministic: no randomness, no time, no network, no state
// beyond the per-asset view below. Two runs give identical decisions.
//
// Fill tracking: an order decided on a line fills at the open of that
// asset's next candle, i.e. when the asset's next line closes exactly one
// step (15 minutes) later. Only then does the position exist. A later line
// means the order was rejected (no candle) and nothing changed.

const STEP_MS = 15 * 60_000;
const WEIGHTS: Readonly<Record<string, number>> = { ETH: 50, SOL: 25, RAY: 25 };
const STOP_LOOKBACK = 16; // candles
const STOP_BPS = 400n; // sell when the 16-candle return is at or below -400 bps
const HOLD = '{"action":"hold"}';

type Side = "buy" | "sell";

/** Per-asset view: close history, whether a position is held, and the
 *  order decided on the previous line (if any) with that line's t. */
interface AssetView {
  closes: bigint[];
  held: boolean;
  stopped: boolean;
  pending: { side: Side; t: number } | null;
}

const views = new Map<string, AssetView>();

function viewFor(asset: string): AssetView {
  let v = views.get(asset);
  if (v === undefined) {
    v = { closes: [], held: false, stopped: false, pending: null };
    views.set(asset, v);
  }
  return v;
}

/** Floored division for BigInts (BigInt `/` truncates toward zero; the
 *  backtest uses floored basis points, so match it exactly). */
function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  const r = a % b;
  return r !== 0n && ((r < 0n) !== (b < 0n)) ? q - 1n : q;
}

/**
 * The decision for one candle line. Lines the bot cannot parse, lines for
 * unknown assets, and lines without a usable close are answered hold, so
 * it stays in lockstep whatever comes.
 */
function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== "object") return HOLD;
  const { asset, t, close } = c;
  if (
    typeof asset !== "string" ||
    !Number.isSafeInteger(t) ||
    typeof close !== "string" ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const weight = WEIGHTS[asset];
  if (weight === undefined) return HOLD;

  const v = viewFor(asset);
  const now = t as number;
  const cl = BigInt(close);
  // The order decided on this asset's previous line filled at this candle's
  // open only when this is the very next step; otherwise it was rejected.
  if (v.pending !== null) {
    if (now === v.pending.t + STEP_MS) v.held = v.pending.side === "buy";
    v.pending = null;
  }
  v.closes.push(cl);

  // First line of this asset: buy its weight of total holdings.
  if (v.closes.length === 1) {
    v.pending = { side: "buy", t: now };
    return `{"action":"buy","pct":${weight}}`;
  }
  // Crash stop: 16-candle return at or below -400 bps, once per asset.
  if (v.held && !v.stopped && v.closes.length > STOP_LOOKBACK) {
    const old = v.closes[v.closes.length - 1 - STOP_LOOKBACK];
    const retBps = floorDiv((cl - old) * 10_000n, old);
    if (retBps <= -STOP_BPS) {
      v.stopped = true;
      v.pending = { side: "sell", t: now };
      return '{"action":"sell","pct":100}';
    }
  }
  return HOLD;
}

async function main(): Promise<void> {
  let rest = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      const line = rest.subarray(0, nl).toString("utf8");
      rest = rest.subarray(nl + 1);
      if (!process.stdout.write(`${decide(line)}\n`)) {
        await new Promise<void>((resolve) => process.stdout.once("drain", resolve));
      }
    }
  }
  if (rest.length > 0) {
    if (!process.stdout.write(`${decide(rest.toString("utf8"))}\n`)) {
      await new Promise<void>((resolve) => process.stdout.once("drain", resolve));
    }
  }
}

main();
