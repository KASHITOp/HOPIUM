import { describe, expect, it } from "vitest";
import { COST, evaluate, PREREG, verdict } from "./prereg";
import { parseOts } from "./proof";
import type { Prediction, RunLog } from "./types";

const H = 3600e3;
const iso = (ms: number) => new Date(ms).toISOString();
let id = 1;
function row(coin: Prediction["coin"], t: number, signal: Prediction["signal"] = "NO_CALL", move: number | null = null, price = 100): Prediction {
  const outcome = signal === "NO_CALL" ? (move === null ? null : "SAT_OUT")
    : move === null ? null : Math.abs(move) < 0.001 ? "FLAT" : (signal === "UP") === move > 0 ? "HIT" : "MISS";
  return { id: id++, coin, horizon: "12h", prob_up: 0.3, signal, price_at_call: price, candle_close_time: iso(t), inserted_at: iso(t + 2 * 60e3),
    target_time: iso(t + 12 * H), model_version: "v3", p_big_up: 0.3, p_big_down: 0.1, score: 0.2, threshold: 0.16, k: 0.01,
    price_at_target: move === null ? null : price * (1 + move), move, outcome, hit: outcome === "HIT" ? true : outcome === "MISS" ? false : null, graded_at: null } as Prediction;
}

/** Every hour from `from` for `hours`, all three coins; UP forecasts on BTC at every 24th hour with the given moves. */
function world(from: number, hours: number, moves: number[]) {
  const rows: Prediction[] = [];
  let k = 0;
  for (let h = 0; h < hours; h++) {
    const t = from + h * H;
    const btcPrice = 100 + h * 0.01;
    if (h % 24 === 0 && k < moves.length) rows.push(row("BTC", t, "UP", moves[k++]!, btcPrice));
    else rows.push(row("BTC", t, "NO_CALL", 0.002, btcPrice));
    rows.push(row("ETH", t, "NO_CALL", 0.002), row("SOL", t, "NO_CALL", 0.002));
  }
  return rows;
}

describe("pre-registered test", () => {
  const NOW = PREREG.start + 40 * 24 * H;
  it("counts only window forecasts, charges 0.3% per forecast and compares with always-UP on the same rows", () => {
    const before = [row("BTC", PREREG.start - 24 * H, "UP", 0.05)]; // outside the window: ignored
    const moves = Array.from({ length: 36 }, (_, i) => (i % 3 === 2 ? -0.01 : 0.02)); // 24 wins of +2%, 12 losses of -1%
    const rows = [...before, ...world(PREREG.start, 39 * 24, moves)];
    const e = evaluate(rows, [] as RunLog[], NOW);
    const by = Object.fromEntries(e.criteria.map((c) => [c.key, c]));
    expect(e.graded).toBe(36);
    expect(COST).toBeCloseTo(0.003);
    // mean net = (24*0.02 + 12*-0.01)/36 - 0.003 = 0.01 - 0.003
    expect(by.net!.value.startsWith("+0.700%")).toBe(true);
    // the model only forecast UP, so always-UP on the same rows is identical: not strictly better
    expect(by.up!.status).toBe("fail");
    expect(by.episodes!.value).toBe("36"); // 24h apart, no overlap
    expect(by.episodes!.status).toBe("short");
    expect(by.coverage!.status).toBe("fail"); // ledger counts missing slots after the rows end
    expect(e.earlyStop.checked).toBe(false);
  });

  it("reports full coverage and positive lower bound when every slot is published and forecasts win", () => {
    const moves = Array.from({ length: 36 }, () => 0.02);
    const rows = world(PREREG.start, 40 * 24, moves);
    const e = evaluate(rows, [], PREREG.start + 40 * 24 * H - 1);
    const by = Object.fromEntries(e.criteria.map((c) => [c.key, c]));
    expect(by.coverage!.value.startsWith("100.0%")).toBe(true);
    expect(by.coverage!.status).toBe("pass");
    expect(by.net!.status).toBe("pass");
    expect(by.dd!.status).toBe("pass");
  });

  it("excludes episodes already open at the window start and says how many", () => {
    const rows = [row("BTC", PREREG.start - 2 * H, "UP", 0.01), row("BTC", PREREG.start + 1 * H, "UP", 0.01), row("BTC", PREREG.start + 5 * H, "UP", 0.01),
      row("ETH", PREREG.start + 2 * H, "UP", 0.01)];
    const e = evaluate(rows, [], PREREG.start + 30 * H);
    const ep = e.criteria.find((c) => c.key === "episodes")!;
    expect(ep.value).toBe("1"); // only the ETH episode started inside the window
    expect(e.excludedEpisodes).toBe(1);
    expect(ep.note).toContain("1 excluded");
    expect(ep.note).toContain("2 window forecasts");
  });

  it("flags the early stop when the upper bound is below zero", () => {
    const moves = Array.from({ length: 40 }, () => -0.02);
    const rows = world(PREREG.start, 41 * 24, moves);
    const e = evaluate(rows, [], PREREG.earlyStop + 13 * H);
    expect(e.earlyStop.checked).toBe(true);
    expect(e.earlyStop.hi).toBeLessThan(0);
    expect(e.earlyStop.triggered).toBe(true);
  });

  it("verdict finds no edge when always-UP is right more often", () => {
    const rows = [...Array.from({ length: 20 }, (_, i) => row("BTC", PREREG.start + i * 24 * H, "DOWN", 0.01)),
      ...Array.from({ length: 20 }, (_, i) => row("ETH", PREREG.start + i * 24 * H, "UP", 0.01))];
    const v = verdict(rows);
    expect(v.model.hr.rate).toBeCloseTo(0.5);
    expect(v.up.hr.rate).toBe(1);
    expect(v.edge).toBe(false);
  });
});

describe("OpenTimestamps proof reader", () => {
  const head = [0x00, ...Array.from("OpenTimestamps").map((c) => c.charCodeAt(0)), 0x00, 0x00];
  it("sees pending calendar attestations", () => {
    const pend = [0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e];
    expect(parseOts(new Uint8Array([...head, ...pend, 3, 1, 2, 3, ...pend]))).toEqual({ state: "pending", blocks: [], calendars: 2 });
  });
  it("reads the Bitcoin block height", () => {
    // payload = varuint(926123): 926123 = 0x0E21AB -> 0xab|0x80, (0x0e21ab>>7)&0x7f|0x80, >>14
    const h = 926123, v = [(h & 0x7f) | 0x80, ((h >> 7) & 0x7f) | 0x80, h >> 14];
    const btc = [0x05, 0x88, 0x96, 0x0d, 0x73, 0xd7, 0x19, 0x01, v.length, ...v];
    expect(parseOts(new Uint8Array([...head, ...btc]))).toEqual({ state: "bitcoin", blocks: [h], calendars: 0 });
  });
  it("rejects files that are not proofs", () => expect(parseOts(new Uint8Array([1, 2, 3])).state).toBe("unreadable"));
});
