import Link from "next/link";
import { evaluate, PREREG, verdict, type Status } from "@/lib/prereg";
import { floorPct } from "@/lib/report";
import type { Prediction, RunLog } from "@/lib/types";

const pct = (x: number, d = 3) => (Number.isFinite(x) ? `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(d)}%` : "n/a");
const TONE: Record<Status, string> = { pass: "text-green", fail: "text-red", short: "text-faded" };
const WORD: Record<Status, string> = { pass: "on track", fail: "failing", short: "too early" };

/** One line, all-time stored grades: forecast hit rate vs always-UP and mean net per forecast after the 0.2% fee. */
export function VerdictLine({ rows }: { rows: Prediction[] }) {
  const v = verdict(rows);
  if (!v.model.hr.n) return <p className="mt-4 text-[14px] text-faded">Verdict so far: no graded forecasts yet.</p>;
  return (
    <p className="mt-4 border-l-2 border-ink pl-3 text-[14px] leading-6 text-ink">
      <strong>Verdict so far: {v.edge ? "the numbers point to an edge, still interim." : "no evidence of an edge."}</strong>{" "}
      Forecasts were right {floorPct(v.model.hr.rate)} of the time ({v.model.hr.hits} of {v.model.hr.n}); always betting UP at the same
      moments would have been right {floorPct(v.up.hr.rate)}. Mean net per forecast after 0.2% fees: {pct(v.model.meanNet)}
      {v.boot ? <> (95% range {pct(v.boot.lo)} to {pct(v.boot.hi)})</> : null}, vs {pct(v.up.meanNet)} for always-UP.{" "}
      <span className="text-faded">All forecasts since launch, stored grades.</span>
    </p>
  );
}

export function PreregPanel({ rows, runs, now = Date.now() }: { rows: Prediction[]; runs: RunLog[]; now?: number }) {
  const e = evaluate(rows, runs, now);
  const es = e.earlyStop;
  return (
    <section id="prereg" className="border-b border-rule py-8" aria-labelledby="prereg-h">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="prereg-h" className="display text-[40px] text-ink">Pre-registered test</h2>
        <span className="text-[12px] text-faded">day {Math.floor(e.day)} of {e.days} · interim, decided on 4 June 2027</span>
      </div>
      <p className="mt-2 max-w-3xl text-[13px] leading-6 text-ink">
        Fixed in a committed, OpenTimestamps-stamped file (committed 16 hours into the window; those hours count): v3 passes only if all six hold for forecasts from 4 December 2026 to
        4 June 2027, with 0.2% fees plus 0.1% slippage taken off each one. If it fails, v3 is frozen and a post-mortem is published.{" "}
        <Link className="ink-link" href="/how-it-works#preregistration">Rules and stamp</Link>
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b-2 border-ink text-left">
              <th className="label py-2 font-normal">criterion</th><th className="label font-normal">needs</th>
              <th className="label font-normal">now</th><th className="label text-right font-normal">status</th>
            </tr>
          </thead>
          <tbody>
            {e.criteria.map((c) => (
              <tr key={c.key} className="border-b border-dashed border-rule align-top">
                <td className="py-2 pr-3 text-ink">{c.label}{c.note ? <div className="text-[11px] text-faded">{c.note}</div> : null}</td>
                <td className="pr-3 text-faded">{c.target}</td>
                <td className="pr-3 text-ink">{c.value}</td>
                <td className={`text-right ${TONE[c.status]}`}>{WORD[c.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12px] leading-5 text-faded">
        Early stop, checked once on 4 March 2027: if the upper end of the 95% range for mean net per forecast is below 0, the test
        ends as a fail.{" "}
        {Number.isFinite(es.hi) ? <>Upper end now: <span className={es.hi < 0 ? "text-red" : "text-ink"}>{pct(es.hi)}</span> ({es.n} forecasts).</> : <>Not computed yet ({es.n} graded forecasts, needs 30).</>}{" "}
        {es.checked ? (es.triggered ? "Early stop triggered." : "Early stop not triggered.") : null}
        {" "}&quot;On track&quot; and &quot;failing&quot; describe the numbers so far, not the outcome. {e.graded} graded forecasts in the window.
      </p>
      <p className="sr-only">Pre-registration commit {PREREG.commit}</p>
    </section>
  );
}
