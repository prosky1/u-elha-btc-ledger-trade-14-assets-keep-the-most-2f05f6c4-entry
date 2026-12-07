// BTC Ledger bot: diversified buy-and-hold.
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
//     vs 3.6% SOL / 4.7% RAY) and the most liquid. Three trades total,
//     ~0.9% of starting capital in fees, no whipsaw.
//   - Expected practice score (exact local simulator, validated to the pBTC
//     against grade-local on the momentum baseline): 1.0626 BTC, final
//     1.083 BTC, worst drawdown 1.9%, 3 trades. First half 0.978, second
//     half 1.061 (separate runs from 1 BTC).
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
// means the order was rejected (no candle) and nothing changed. This bot
// only needs the tracking to know it holds each asset after the first buy.

const STEP_MS = 15 * 60_000;
const WEIGHTS: Readonly<Record<string, number>> = { ETH: 50, SOL: 25, RAY: 25 };

type Side = "buy" | "sell";

interface AssetState {
  seen: boolean;
  held: boolean;
  pending: { side: Side; t: number } | null;
}

const states = new Map<string, AssetState>();

function stateFor(asset: string): AssetState {
  let s = states.get(asset);
  if (s === undefined) {
    s = { seen: false, held: false, pending: null };
    states.set(asset, s);
  }
  return s;
}

function decide(line: string): string {
  let parsed: { asset?: unknown; t?: unknown };
  try {
    parsed = JSON.parse(line);
  } catch {
    return '{"action":"hold"}';
  }
  if (parsed === null || typeof parsed !== "object") return '{"action":"hold"}';
  const { asset, t } = parsed;
  if (typeof asset !== "string" || !Number.isSafeInteger(t)) return '{"action":"hold"}';
  const weight = WEIGHTS[asset];
  if (weight === undefined) return '{"action":"hold"}';

  const s = stateFor(asset);
  // Resolve the order decided on this asset's previous line.
  if (s.pending !== null) {
    if ((t as number) === s.pending.t + STEP_MS) s.held = s.pending.side === "buy";
    s.pending = null;
  }
  // First line of this asset: buy its weight of total holdings, then hold.
  if (!s.seen) {
    s.seen = true;
    s.pending = { side: "buy", t: t as number };
    return `{"action":"buy","pct":${weight}}`;
  }
  return '{"action":"hold"}';
}

async function main(): Promise<void> {
  let buf = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    buf = buf.length === 0 ? chunk : Buffer.concat([buf, chunk]);
    let nl = buf.indexOf(0x0a);
    while (nl !== -1) {
      const line = buf.subarray(0, nl).toString("utf8");
      buf = buf.subarray(nl + 1);
      if (!process.stdout.write(`${decide(line)}\n`)) {
        await new Promise<void>((resolve) => process.stdout.once("drain", resolve));
      }
      nl = buf.indexOf(0x0a);
    }
  }
  if (buf.length > 0) {
    if (!process.stdout.write(`${decide(buf.toString("utf8"))}\n`)) {
      await new Promise<void>((resolve) => process.stdout.once("drain", resolve));
    }
  }
}

main();
