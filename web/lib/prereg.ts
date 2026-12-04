/**
 * Pre-registered test (PREREGISTRATION.md, stamped commit faea64d). Pure: live rows in, interim numbers out.
 * Display only: nothing here changes a stored grade, the model or the threshold. Tested in prereg.test.ts.
 */
import { baselines, blockBootstrap, BOOT, clusterEpisodes, meanNetStat, type Item } from "./evidence";
import { ledger, summary } from "./coverage";
import { FEE_ROUND_TRIP, netReturn } from "./grading";
import { book, referenceCandidates } from "./portfolio";
import { sharpe } from "./stats";
import type { Prediction, RunLog } from "./types";

const D = 86400e3;
export const PREREG = {
  version: "prereg-v1",
  commit: "faea64d1426710d989b382f879a99f0eb896d491",
  file: "PREREGISTRATION.md",
  proof: "ml/ops/witness/prereg-v1.txt.ots",
  start: Date.UTC(2026, 11, 4),
  end: Date.UTC(2027, 5, 4),
  earlyStop: Date.UTC(2027, 2, 4),
  fee: 0.002,
  slippage: 0.001, // round trip
  minEpisodes: 120,
  maxDD: 0.2,
  minCoverage: 0.98,
} as const;
export const COST = PREREG.fee + PREREG.slippage;

export type Status = "pass" | "fail" | "short"; // short = not enough data yet to say
export interface Criterion { key: string; label: string; target: string; value: string; status: Status; note?: string }

const inWindow = (r: Prediction, end: number = PREREG.end) => {
  const t = Date.parse(r.candle_close_time);
  return t >= PREREG.start && t < end;
};
const fmtPct = (x: number, d = 2) => (Number.isFinite(x) ? `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(d)}%` : "n/a");

function items(rows: Prediction[], cost = COST): Item[] {
  return rows
    .filter((r) => r.signal !== "NO_CALL" && r.outcome !== null && r.move !== null)
    .map((r) => ({ hour: Math.floor(Date.parse(r.candle_close_time) / 3600e3), hit: r.outcome === "HIT" ? true : r.outcome === "MISS" ? false : null, net: netReturn(r.signal, r.move!, cost) }));
}

/** Strategy (paper book, window forecasts, 0.3% round trip) vs BTC hold, daily at 00:00 UTC. */
export function dailySharpes(win: Prediction[], now: number) {
  const b = book(referenceCandidates(win), "long_short", 1000, { fee: PREREG.fee, slippage: PREREG.slippage / 2 });
  const last = Math.min(Math.floor(now / D) * D, PREREG.end);
  const days: number[] = [];
  for (let d = PREREG.start; d <= last; d += D) days.push(d);
  const eqAt = (d: number) => { let v = 1000; for (const p of b.curve) if (p.t <= d) v = p.v; return v; };
  const eq = days.map(eqAt);
  const btc = new Map(win.filter((r) => r.coin === "BTC").map((r) => [Date.parse(r.candle_close_time), r.price_at_call]));
  const sRet: number[] = [], bRet: number[] = [];
  for (let i = 1; i < days.length; i++) {
    sRet.push(eq[i]! / eq[i - 1]! - 1);
    const p0 = btc.get(days[i - 1]!), p1 = btc.get(days[i]!);
    if (p0 && p1) bRet.push(p1 / p0 - 1);
  }
  return { strategy: sharpe(sRet), btc: sharpe(bRet), days: sRet.length, maxDD: b.maxDD, trades: b.trades.length, value: b.value };
}

export function evaluate(all: Prediction[], runs: RunLog[], now = Date.now()) {
  const win = all.filter((r) => inWindow(r));
  const graded = win.filter((r) => r.signal !== "NO_CALL" && r.outcome !== null && r.move !== null);
  const it = items(win);
  const boot = graded.length >= BOOT.minCalls ? blockBootstrap(it, meanNetStat) : null;
  const meanNet = meanNetStat(it);
  const up = baselines(all, win, COST).find((b) => b.name === "always UP")!;
  const allEps = clusterEpisodes(all).episodes;
  const eps = allEps.filter((e) => inWindow(e.first) && e.first.outcome !== null && e.first.outcome !== "SAT_OUT");
  // Clarification 2026-12-04: episodes already open at the window start (first forecast before it) never count.
  const winIds = new Set(win.map((r) => r.id));
  const carried = allEps.filter((e) => Date.parse(e.first.candle_close_time) < PREREG.start && e.members.some((m) => winIds.has(m)));
  const carriedForecasts = carried.reduce((n, e) => n + e.members.filter((m) => winIds.has(m)).length, 0);
  const sh = dailySharpes(win, now);
  const cov = summary(ledger(all, runs, now).filter((s) => inWindow({ candle_close_time: s.close } as Prediction)));
  const enoughDays = sh.days >= 14;

  const criteria: Criterion[] = [
    { key: "episodes", label: "independent episodes", target: `≥ ${PREREG.minEpisodes}`, value: `${eps.length}`,
      status: eps.length >= PREREG.minEpisodes ? "pass" : "short",
      note: carried.length ? `${carried.length} excluded: already open at the window start (${carriedForecasts} window forecasts joined them; those still count per forecast)` : undefined },
    { key: "net", label: "mean net per forecast, 95% lower bound", target: "> 0", status: !boot ? "short" : boot.lo > 0 && meanNet > 0 ? "pass" : "fail",
      value: boot ? `${fmtPct(meanNet, 3)}, lower ${fmtPct(boot.lo, 3)}` : graded.length ? `${fmtPct(meanNet, 3)} (n = ${graded.length})` : "no graded forecasts",
      note: boot ? undefined : `bootstrap after ${BOOT.minCalls} graded forecasts` },
    { key: "up", label: "beats always-UP, net per forecast", target: "model > always-UP", status: !graded.length ? "short" : meanNet > up.meanNet ? "pass" : "fail",
      value: graded.length ? `${fmtPct(meanNet, 3)} vs ${fmtPct(up.meanNet, 3)}` : "no graded forecasts" },
    { key: "sharpe", label: "Sharpe vs buy-and-hold BTC", target: "strategy > BTC", status: !enoughDays ? "short" : Number.isFinite(sh.strategy) && (!Number.isFinite(sh.btc) || sh.strategy > sh.btc) ? "pass" : "fail",
      value: sh.days >= 2 ? `${Number.isFinite(sh.strategy) ? sh.strategy.toFixed(2) : "n/a"} vs ${Number.isFinite(sh.btc) ? sh.btc.toFixed(2) : "n/a"}` : "first days",
      note: enoughDays ? `${sh.days} daily returns` : `${sh.days} of 14 days before it is shown as a status` },
    { key: "dd", label: "max paper drawdown", target: "< 20%", value: `${(sh.maxDD * 100).toFixed(1)}%`, status: sh.maxDD >= PREREG.maxDD ? "fail" : sh.trades ? "pass" : "short" },
    { key: "coverage", label: "coverage", target: "≥ 98%", status: cov.pct === null ? "short" : cov.pct >= PREREG.minCoverage ? "pass" : "fail",
      value: cov.pct === null ? "n/a" : `${(Math.floor(cov.pct * 1000) / 10).toFixed(1)}% (${cov.published} of ${cov.expected})` },
  ];

  // Early stop: forecasts with reference close before 2027-03-04, upper bound of mean net per forecast.
  const esItems = items(win.filter((r) => inWindow(r, PREREG.earlyStop)));
  const esBoot = esItems.length >= BOOT.minCalls ? blockBootstrap(esItems, meanNetStat) : null;
  const earlyStop = { due: PREREG.earlyStop + 12 * 3600e3, checked: now >= PREREG.earlyStop + 12 * 3600e3, hi: esBoot?.hi ?? NaN,
    triggered: esBoot ? esBoot.hi < 0 : false, n: esItems.length };

  const day = Math.max(0, Math.min(PREREG.end, now) - PREREG.start) / D;
  return { criteria, excludedEpisodes: carried.length, earlyStop, graded: graded.length, day, days: (PREREG.end - PREREG.start) / D, done: now >= PREREG.end + 12 * 3600e3 };
}

/** Homepage verdict, all-time stored grades with the published 0.2% round-trip fee (same as /receipts baselines). */
export function verdict(all: Prediction[]) {
  const [model, up] = baselines(all, all, FEE_ROUND_TRIP);
  const boot = model!.hr.n + model!.hr.flat >= BOOT.minCalls ? blockBootstrap(items(all, FEE_ROUND_TRIP), meanNetStat) : null;
  const edge = !!boot && boot.lo > 0 && model!.hr.rate > up!.hr.rate && model!.meanNet > up!.meanNet;
  return { model: model!, up: up!, boot, edge };
}
