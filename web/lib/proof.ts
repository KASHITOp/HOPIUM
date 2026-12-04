/**
 * Reads an OpenTimestamps proof (.ots) and reports what it attests. Pure parser + one fetch of the committed
 * proof from the public repo (the hourly witness job runs `ots upgrade`, which adds the Bitcoin attestation
 * a few hours after submission). This only reads the proof; full verification is `ots verify` (see the page).
 */
import { PREREG } from "./prereg";

const BTC_TAG = [0x05, 0x88, 0x96, 0x0d, 0x73, 0xd7, 0x19, 0x01];
const PENDING_TAG = [0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e];

function findAll(b: Uint8Array, tag: number[]): number[] {
  const out: number[] = [];
  outer: for (let i = 0; i + tag.length <= b.length; i++) {
    for (let j = 0; j < tag.length; j++) if (b[i + j] !== tag[j]) continue outer;
    out.push(i + tag.length);
  }
  return out;
}

function varuint(b: Uint8Array, at: number): [number, number] {
  let v = 0, shift = 0, i = at;
  for (; i < b.length; i++) {
    v += (b[i]! & 0x7f) * 2 ** shift;
    shift += 7;
    if (!(b[i]! & 0x80)) return [v, i + 1];
  }
  return [NaN, i];
}

export interface ProofStatus { state: "bitcoin" | "pending" | "missing" | "unreadable"; blocks: number[]; calendars: number }

export function parseOts(b: Uint8Array): ProofStatus {
  const header = [0x00, 0x4f, 0x70, 0x65, 0x6e, 0x54, 0x69, 0x6d, 0x65, 0x73, 0x74, 0x61, 0x6d, 0x70, 0x73]; // "\0OpenTimestamps"
  if (header.some((x, i) => b[i] !== x)) return { state: "unreadable", blocks: [], calendars: 0 };
  const blocks = findAll(b, BTC_TAG).map((at) => varuint(b, varuint(b, at)[1])[0]).filter(Number.isFinite);
  const calendars = findAll(b, PENDING_TAG).length;
  return { state: blocks.length ? "bitcoin" : calendars ? "pending" : "unreadable", blocks: [...new Set(blocks)].sort((x, y) => x - y), calendars };
}

export const REPO = "https://github.com/KASHITOp/HOPIUM";
export async function preregProof(): Promise<ProofStatus & { error?: string }> {
  try {
    const r = await fetch(`https://raw.githubusercontent.com/KASHITOp/HOPIUM/main/${PREREG.proof}`, { cache: "no-store" });
    if (r.status === 404) return { state: "missing", blocks: [], calendars: 0 };
    if (!r.ok) return { state: "unreadable", blocks: [], calendars: 0, error: `HTTP ${r.status}` };
    return parseOts(new Uint8Array(await r.arrayBuffer()));
  } catch (e) {
    return { state: "unreadable", blocks: [], calendars: 0, error: (e as Error).name };
  }
}
