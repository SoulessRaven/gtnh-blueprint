// GregTech's pipes, cables and wires (GregTech, GT++, TecTech, beamline),
// from /blueprintmachines start pipes (scripts/build-catalog.mjs writes the data).
//
// In game a pipe keeps the connections saved in its tile entity (mConnections,
// one bit per side) and makes no new ones by itself (GregTech's default
// "GT6-style" connections), so the library decides them and writes them on
// export. The game keeps a connection only if the block on that side can take
// it (a cable into something that uses or makes power, a fluid pipe into a tank...).
import pipeData from "./generated/pipes.json";
import type { CatalogBlock } from "./catalog";
import type { Cell, Grid, Vec3 } from "./model";
import { machineOfCell, type PowerSides } from "./machines";
import { paintOf, paintsConnect, paintTile } from "./paint";

/** What a pipe carries, and so what it connects to. */
export type PipeKind =
  /** Bare wire (shocks; more loss than the cable of its material). */
  | "wire"
  /** Insulated wire. */
  | "cable"
  | "fluid" | "item"
  /** TecTech Laser Vacuum Pipe (laser energy between laser hatches). */
  | "laser"
  /** TecTech Optical Fiber Cable (data between data hatches). */
  | "optical"
  /** Beamline Beam Pipe (particle beams). */
  | "beam"
  /** Nanochip Vacuum Conveyor Pipe. */
  | "conveyor";

/** The six sides in Minecraft order; a pipe's connection bit for side i is 1 << i. */
export type Side = "down" | "up" | "north" | "south" | "west" | "east";
export const SIDES: Side[] = ["down", "up", "north", "south", "west", "east"];
const STEP: Vec3[] = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
const OPPOSITE = [1, 0, 3, 2, 5, 4];

interface PipeRow {
  key: string; display: string; kind: PipeKind; thickness: number; tier?: string; tooltip: string[];
  block: string; open: number; closed: number; paintOpen?: number; paintClosed?: number; tile?: number; untextured?: true;
  voltage?: number; amperage?: number; loss?: number;
  capacity?: number; heat?: number; gasProof?: boolean; channels?: number; restrictive?: true; stage?: number;
}
const data = pipeData as unknown as { tiles: string[]; pipes: PipeRow[] };

export interface PipeInfo {
  /** "gregtech:<mID>". */
  key: string;
  display: string;
  kind: PipeKind;
  /** Width of the pipe, 0..1 of a block (1: fills the block, like Quadruple and Nonuple fluid pipes). */
  thickness: number;
  tier?: string;
  /** Tooltip lines, formatting removed. */
  tooltip: string[];
  /** Cables and wires: max voltage (EU/t), max amperage, loss per block per amp. */
  voltage?: number; amperage?: number; loss?: number;
  /** Fluid pipes: L/s (per channel), heat limit (K), whether it holds gas, and how many fluids at once (1, 4 or 9). */
  capacity?: number; heat?: number; gasProof?: boolean; channels?: number;
  /** Item pipes: restrictive (items prefer other routes). */
  restrictive?: boolean;
  /** Earliest stage it can be made at (index into STAGES: 0 Stone, 1 Steam, 2 LV ...). */
  stage?: number;
}

const rows = new Map(data.pipes.map(r => [r.key, r]));
export const PIPES: PipeInfo[] = data.pipes.map(({ block: _b, open: _o, closed: _c, paintOpen: _po, paintClosed: _pc, tile: _t, untextured: _u, ...info }) => info);
const infoByKey = new Map(PIPES.map(p => [p.key, p]));
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const byName = new Map(PIPES.map(p => [norm(p.display), p]));

/** Kinds that carry power or data along wires: <Cable> places these, <Pipe> the rest. */
export const CABLE_KINDS: PipeKind[] = ["wire", "cable", "optical"];

/** A pipe by key ("gregtech:1246") or display name ("1x Tin Cable"). */
export function findPipe(pipe: string): PipeInfo | undefined {
  return infoByKey.get(pipe) ?? byName.get(norm(pipe));
}

/** Pipes whose name, key, kind or tier contains `text` (all words must match), optionally of some kinds, up to `limit` (default 50). */
export function searchPipes(text: string, opts: { kind?: PipeKind | PipeKind[]; limit?: number } = {}): PipeInfo[] {
  const words = norm(text).split(" ").filter(Boolean);
  const kinds = opts.kind === undefined ? undefined : ([] as PipeKind[]).concat(opts.kind);
  const out: PipeInfo[] = [];
  for (const p of PIPES) {
    if (kinds && !kinds.includes(p.kind)) continue;
    const hay = `${norm(p.display)} ${p.key} ${p.kind} ${(p.tier ?? "").toLowerCase()}`;
    if (words.every(w => hay.includes(w))) { out.push(p); if (out.length >= (opts.limit ?? 50)) break; }
  }
  return out;
}

/** What connects to what: wires and cables join each other; every other kind joins only its own. */
function group(kind: PipeKind): string {
  return kind === "wire" || kind === "cable" ? "energy" : kind;
}

/** On a pipe cell: what it carries and the sides its own placement asked to connect. */
export interface PipeState {
  group: string;
  /** Bit per side (1 << side index): sides the run itself connects (along the run, its ends, `connect`). */
  links: number;
}

const blockMemo = new Map<string, CatalogBlock>();
function pipeBlock(r: PipeRow): CatalogBlock {
  let b = blockMemo.get(r.key);
  if (!b) {
    const at = r.block.lastIndexOf("@");
    b = {
      name: r.block.slice(0, at), meta: Number(r.block.slice(at + 1)), display: r.display, shape: "pipe", mod: "gregtech",
      faces: [r.closed, r.closed, r.closed, r.closed, r.closed, r.closed], alpha: "cutout", tags: ["pipe"], color: "#808080",
      pipe: { thickness: r.thickness, open: r.open, closed: r.closed, paintOpen: r.paintOpen ?? r.open, paintClosed: r.paintClosed ?? r.closed },
    };
    blockMemo.set(r.key, b);
  }
  return b;
}

/** The cell key a pipe is counted under: "<block>#<mID>", as GregTech machines. */
export function pipeCellKey(key: string): string | undefined {
  const r = rows.get(key);
  return r ? `${r.block}#${key.slice(9)}` : undefined;
}

/** The block of a pipe cell key, for icons and the material list. */
export function pipeCatalogBlock(cellKey: string): CatalogBlock | undefined {
  const h = cellKey.indexOf("#");
  if (h < 0 || !cellKey.startsWith("gregtech:gt.blockmachines@")) return undefined;
  const r = rows.get(`gregtech:${cellKey.slice(h + 1)}`);
  return r ? pipeBlock(r) : undefined;
}

/** A pipe's cell, asking to connect on the sides in `links` (bits, 1 << side), painted with dye number `paint` (src/paint.ts). */
export function pipeCell(key: string, links = 0, paint?: number): Cell | undefined {
  const r = rows.get(key);
  if (!r) return undefined;
  let tile = r.tile === undefined ? undefined : data.tiles[r.tile].replace("mID:#", `mID:${key.slice(9)}`);
  if (tile && paint !== undefined) tile = paintTile(tile, paint);
  return {
    key: `${r.block}#${key.slice(9)}`, block: pipeBlock(r), meta: Number(r.block.slice(r.block.lastIndexOf("@") + 1)),
    ...(tile ? { tile } : {}), pipe: { group: group(r.kind), links }, ...(paint !== undefined ? { paint } : {}),
  };
}

/**
 * The sides a pipe connects on (bit per side, 1 << side), from what stands
 * around it in the finished build:
 *  - a pipe that carries the same thing: when either asked for that side
 *    (two runs side by side stay apart; a run that ends against another joins it);
 *  - a machine (anything with a tile entity: GregTech machines and hatches,
 *    other mods' machines), when this pipe asked for that side (the ends of a
 *    run, `connect`), and the machine takes pipes on the side it touches:
 *    a power cable or wire only where the machine takes power in or sends it
 *    out (MachineInfo.power: a generator on its front alone, a bus nowhere);
 *    other pipes not on a GregTech basic machine's front, and on a hatch or
 *    bus only there.
 *    Plain blocks and pipes of another kind never.
 * Paint (MetaPipeEntity.connectableColor): a painted pipe does not connect to
 * a painted GregTech block (pipe, machine, hatch) of another colour.
 */
export function pipeConnections(grid: Grid, at: Vec3, cell: Cell): number {
  const me = cell.pipe;
  if (!me) return 0;
  const paint = paintOf(cell);
  let bits = 0;
  for (let d = 0; d < 6; d++) {
    const s = STEP[d];
    const n = grid.get([at[0] + s[0], at[1] + s[1], at[2] + s[2]]);
    if (!n?.block) continue;
    if (!paintsConnect(paint, paintOf(n))) continue;
    const asked = (me.links >> d) & 1;
    if (n.pipe) {
      if (n.pipe.group === me.group && (asked || (n.pipe.links >> OPPOSITE[d]) & 1)) bits |= 1 << d;
    } else if (asked && (n.tile || n.block.tags.includes("machine")) && takesPipeOn(n, OPPOSITE[d], me.group)) bits |= 1 << d;
  }
  return bits;
}

/** Whether a machine cell takes a pipe of `group` on its side `side` (0 down ... 5 east), given its front. */
function takesPipeOn(n: Cell, side: number, group: string): boolean {
  const info = machineOfCell(n.key);
  if (group === "energy" && info?.power) return powerSide(info.power, n.tile, side);
  const rule = info?.front;
  if (!rule || !n.tile) return true;
  // A basic machine's front is mMainFacing (mFacing is its output side); others keep it in mFacing.
  const m = /mMainFacing:(\d+)/.exec(n.tile) ?? /mFacing:(\d+)/.exec(n.tile);
  if (!m) return true;
  const front = Number(m[1]) === side;
  return rule === "only" ? front : !front;
}

/** Whether a GregTech machine with power rule `rule` takes a cable on `side`. */
function powerSide(rule: PowerSides, tile: string | undefined, side: number): boolean {
  if (rule === "none") return false;
  const face = (re: RegExp) => { const m = tile ? re.exec(tile) : null; return m ? Number(m[1]) : -1; };
  // A basic machine's screen is mMainFacing (its mFacing is the output side).
  if (rule === "notmain") { const main = face(/mMainFacing:(\d+)/); return side !== (main >= 0 ? main : face(/mFacing:(\d+)/)); }
  const front = face(/mFacing:(\d+)/);
  if (front < 0) return true;
  const back = OPPOSITE[front];
  switch (rule) {
    case "front": return side === front;
    case "back": return side === back;
    case "notfront": return side !== front;
    case "flat": return side > 1 && side !== front && side !== back;
  }
}

/** A pipe's tile entity text with its connections filled in. */
export function pipeTile(tile: string, connections: number): string {
  return tile.replace(/mConnections:-?\d+b/, `mConnections:${connections}b`);
}

/** Bits for side names. */
export function sideBits(sides: readonly Side[] | undefined): number {
  let b = 0;
  for (const s of sides ?? []) { const i = SIDES.indexOf(s); if (i >= 0) b |= 1 << i; }
  return b;
}

/** The side index pointing from `a` to the neighbouring `b`, or -1. */
export function sideTowards(a: Vec3, b: Vec3): number {
  return STEP.findIndex(s => a[0] + s[0] === b[0] && a[1] + s[1] === b[1] && a[2] + s[2] === b[2]);
}
export { OPPOSITE as SIDE_OPPOSITE };
