// Logistics Pipes, for <LogisticsPipe> (scripts/extract-lp.py reads the jar;
// build-catalog writes generated/lp.json).
//
// Every Logistics Pipe is the same block (LogisticsPipes:logisticsPipeBlock);
// its tile entity says which pipe it is by "pipeId", the pipe item's numeric id
// (a fresh GTNH 2.9.2 world's; itemids.ts rewrites it for the world picked with
// "Target world"). Nothing else needs saving: LP finds its neighbours, makes
// a new router and starts its modules empty when the pipe loads.
//
// Connections are worked out in game, so they are only drawn here: a pipe joins
// the Logistics Pipes next to it and any block with a tile entity (a chest,
// barrel, drawer, tank, machine...). The Unrouted Transport Pipe joins only
// pipes. The Request Table is a full block that joins like a pipe.
import lpData from "./generated/lp.json";
import type { CatalogBlock } from "./catalog";
import type { Cell, Grid, Vec3 } from "./model";
import { defaultItemId } from "./itemids";

/** item (logistics pipes), fluid (fluid logistics pipes), transport (unrouted), table (the Request Table). */
export type LogisticsPipeKind = "item" | "fluid" | "transport" | "table";
interface Row { name: string; display: string; item: string; id: number; kind: LogisticsPipeKind; center?: number; body?: number; faces?: number[]; stage?: number }
const data = lpData as unknown as { block: string; tile: string; thickness: number; pipes: Row[] };
for (const p of data.pipes) defaultItemId(p.item, p.id);

/** A Logistics Pipe: its name (as `pipe` takes it), item key, kind and earliest stage. */
export interface LogisticsPipeInfo { name: string; display: string; item: string; kind: LogisticsPipeKind; stage?: number }
export const LOGISTICS_PIPES: LogisticsPipeInfo[] = data.pipes.map(p => ({
  name: p.name, display: p.display, item: `${p.item}@0`, kind: p.kind, ...(p.stage !== undefined ? { stage: p.stage } : {}),
}));

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const byName = new Map<string, number>();
data.pipes.forEach((p, i) => {
  for (const k of [p.name, p.display, p.display.replace(/^Logistics /, ""), p.display.replace(/ Logistics Pipe$/, ""), p.item, `${p.item}@0`])
    if (!byName.has(norm(k))) byName.set(norm(k), i);
});
/** A pipe index by display name ("Basic Logistics Pipe", "Provider Logistics Pipe Mk2", "Logistics Chassis Mk3"), short name ("Provider"), class name or item key. */
export function lpIndex(name: string): number | undefined { return byName.get(norm(name)); }
export function findLogisticsPipe(name: string): LogisticsPipeInfo | undefined {
  const i = lpIndex(name);
  return i === undefined ? undefined : LOGISTICS_PIPES[i];
}

const blocks = new Map<number, CatalogBlock>();
function lpBlock(i: number): CatalogBlock {
  let b = blocks.get(i);
  if (!b) {
    const r = data.pipes[i];
    const t = r.center ?? 0;
    b = {
      name: data.block, meta: 0, display: r.display, shape: r.kind === "table" ? "cube" : "lp", mod: "LogisticsPipes",
      faces: r.faces ?? [t, t, t, t, t, t], alpha: r.kind === "table" ? "opaque" : "cutout", tags: ["logistics", "machine"], color: "#404040",
    };
    blocks.set(i, b);
  }
  return b;
}

/** A Logistics Pipe cell. */
export function lpCell(i: number): Cell {
  const r = data.pipes[i];
  return { key: `${r.item}@0`, block: lpBlock(i), meta: 0, tile: `{id:"${data.tile}",pipeId:${r.id}}`, lp: i };
}

/** The catalog block for a pipe's item key (material list icons). */
export function lpItemBlock(key: string): CatalogBlock | undefined {
  const i = data.pipes.findIndex(p => `${p.item}@0` === key);
  return i < 0 ? undefined : lpBlock(i);
}

const STEP: Vec3[] = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];

/** Sides (bit 1 << side) a Logistics Pipe joins: other Logistics Pipes, and blocks with a tile entity (not cables or pipes of other mods). */
export function lpConnections(grid: Grid, at: Vec3, cell: Cell): number {
  if (cell.lp === undefined) return 0;
  const transport = data.pipes[cell.lp].kind === "transport";
  let bits = 0;
  for (let d = 0; d < 6; d++) {
    const s = STEP[d];
    const n = grid.get([at[0] + s[0], at[1] + s[1], at[2] + s[2]]);
    if (!n) continue;
    if (n.lp !== undefined || (!transport && n.tile !== undefined && !n.me && !n.pipe)) bits |= 1 << d;
  }
  return bits;
}

export type LPBox = [number, number, number, number, number, number];
/** What to draw: the centre (the pipe's mark on its open faces) and a body arm toward each connection. */
export function lpBoxes(grid: Grid, at: Vec3, cell: Cell): { box: LPBox; tex: number[]; hide?: (side: number) => boolean }[] {
  const r = data.pipes[cell.lp!];
  const conn = lpConnections(grid, at, cell);
  const lo = (1 - data.thickness) / 2, hi = 1 - lo;
  const c = r.center!, b = r.body!;
  const out: { box: LPBox; tex: number[]; hide?: (side: number) => boolean }[] = [
    { box: [lo, lo, lo, hi, hi, hi], tex: [c, c, c, c, c, c], hide: side => ((conn >> side) & 1) === 1 },
  ];
  const ARM: LPBox[] = [
    [lo, 0, lo, hi, lo, hi], [lo, hi, lo, hi, 1, hi], [lo, lo, 0, hi, hi, lo],
    [lo, lo, hi, hi, hi, 1], [0, lo, lo, lo, hi, hi], [hi, lo, lo, 1, hi, hi],
  ];
  const INNER = [1, 0, 3, 2, 5, 4];
  for (let d = 0; d < 6; d++) if ((conn >> d) & 1) out.push({ box: ARM[d], tex: [b, b, b, b, b, b], hide: side => side === INNER[d] });
  return out;
}
