// AE2 cables and parts (Applied Energistics 2 rv3 and AE2 Fluid Crafting), for
// <MECable> and <MEPart> (scripts/extract-ae2.py reads the jars; build-catalog
// writes generated/ae2.json).
//
// In game one block, the cable bus (appliedenergistics2:tile.BlockCableBus),
// holds a cable in its centre and up to six parts, one on each side. Its tile
// entity keeps each as an item stack: "def:<side>" the stack ({id, Count,
// Damage}; side 0 down ... 5 east, 6 the centre cable) and "extra:<side>" the
// part's own settings (left empty: the part starts with its defaults). An item
// stack stores the numeric item id, which Forge gives out per world: cells
// hold a fresh GTNH 2.9.2 world's (AE2's parts are item 4632), and itemids.ts
// rewrites them at export for the world picked with "Target world".
//
// Cables join by themselves: a cable joins the cable next to it when their
// colours match or either is Fluix, and joins any AE2 machine next to it (a
// drive, an interface block, a GregTech ME hatch on its front...). A part on a
// side takes that side: the cable runs into the part, not past it.
import aeData from "./generated/ae2.json";
import type { CatalogBlock } from "./catalog";
import type { Cell, Grid, Vec3 } from "./model";
import { meBlockKind } from "./aenet";
import { defaultItemId } from "./itemids";

/** AE2 colours, as /give and the colour applicator name them; Fluix is the uncoloured cable that joins every colour. */
export type MEColor =
  | "white" | "orange" | "magenta" | "light-blue" | "yellow" | "lime" | "pink" | "gray"
  | "light-gray" | "cyan" | "purple" | "blue" | "brown" | "green" | "red" | "black" | "fluix";
/** Glass (thin), covered, smart (shows channels), dense smart and dense covered (32 channels). */
export type MECableType = "glass" | "covered" | "smart" | "dense-smart" | "dense-covered";
export const ME_COLORS: MEColor[] = [
  "white", "orange", "magenta", "light-blue", "yellow", "lime", "pink", "gray",
  "light-gray", "cyan", "purple", "blue", "brown", "green", "red", "black", "fluix",
];
const FLUIX = 16;

interface CableRow { type: MECableType; display: string; base: number; thickness: number; channels: number; tiles: number[]; stages: (number | null)[] }
interface PartRow { name: string; display: string; item: string; id: number; damage: number; shape: string; front: number; sides: number; back: number; stage?: number; deprecated?: string; uncraftable?: boolean }
const data = aeData as unknown as {
  block: string; colors: string[]; shapes: Record<string, number[][]>;
  cables: CableRow[]; parts: PartRow[]; cableItem: string; cableItemId: number;
};

defaultItemId(data.cableItem, data.cableItemId);
for (const p of data.parts) defaultItemId(p.item, p.id);

/** A cable type: its name, width, channels. */
export interface MECableInfo { type: MECableType; display: string; channels: number; thickness: number }
/** An AE2 part: its name (as `part` takes it), display name, item key and earliest stage. */
export interface MEPartInfo {
  name: string; display: string; item: string; shape: string; stage?: number;
  /** Set when the pack marks it deprecated: why. Don't plan with it. */
  deprecated?: string;
  /** True when the pack has no recipe for it. */
  uncraftable?: boolean;
}

export const ME_CABLES: MECableInfo[] = data.cables.map(c => ({ type: c.type, display: c.display, channels: c.channels, thickness: c.thickness }));
export const ME_PARTS: MEPartInfo[] = data.parts.map(p => ({ name: p.name, display: p.display, item: `${p.item}@${p.damage}`, shape: p.shape, ...(p.stage !== undefined ? { stage: p.stage } : {}),
  ...(p.deprecated ? { deprecated: p.deprecated } : {}), ...(p.uncraftable ? { uncraftable: true } : {}) }));

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const partBy = new Map<string, number>();
data.parts.forEach((p, i) => {
  for (const k of [p.name, p.display, p.display.replace(/^ME /, ""), `${p.item}@${p.damage}`]) if (!partBy.has(norm(k))) partBy.set(norm(k), i);
});
/** An AE2 part by name ("Terminal", "ImportBus"), display name ("ME Import Bus", "ME Dual Interface") or item key. */
export function findMEPart(name: string): MEPartInfo | undefined {
  const i = partBy.get(norm(name));
  return i === undefined ? undefined : ME_PARTS[i];
}
const partIndex = (name: string) => partBy.get(norm(name));
export function meColorIndex(c: MEColor | undefined): number | undefined {
  if (c === undefined) return FLUIX;
  const i = ME_COLORS.indexOf(c);
  return i < 0 ? undefined : i;
}
export function meCableIndex(t: MECableType | undefined): number | undefined {
  const i = data.cables.findIndex(c => c.type === (t ?? "covered"));
  return i < 0 ? undefined : i;
}

/** A cable bus cell's contents: a cable (type and colour indexes) and a part index per side (0 down ... 5 east). */
export interface MEState { cable?: [number, number]; parts: (number | null)[] }

const itemKey = (s: MEState) => {
  if (s.cable) { const c = data.cables[s.cable[0]]; return `${data.cableItem}@${c.base + s.cable[1]}`; }
  const p = s.parts.find(x => x !== null);
  return p === null || p === undefined ? data.block : `${data.parts[p].item}@${data.parts[p].damage}`;
};

/** The tile entity text AE2 reads back: each item stack under def:<side>, its settings under extra:<side>. */
function meTile(s: MEState): string {
  const stack = (id: number, dmg: number) => `{id:${id}s,Count:1b,Damage:${dmg}s}`;
  const out = [`id:"BlockCableBus"`, "hasRedstone:2"];
  if (s.cable) out.push(`"def:6":${stack(data.cableItemId, data.cables[s.cable[0]].base + s.cable[1])}`, `"extra:6":{}`);
  s.parts.forEach((p, side) => {
    if (p === null) return;
    const r = data.parts[p];
    out.push(`"def:${side}":${stack(r.id, r.damage)}`, `"extra:${side}":{}`);
  });
  return `{${out.join(",")}}`;
}

const blockMemo = new Map<string, CatalogBlock>();
/** The catalog block a cable bus cell draws with, by its cable (or first part). */
function busBlock(s: MEState): CatalogBlock {
  const k = s.cable ? `c${s.cable.join(",")}` : "bare";
  let b = blockMemo.get(k);
  if (!b) {
    const tile = s.cable ? data.cables[s.cable[0]].tiles[s.cable[1]] : data.parts[0].sides;
    b = {
      name: data.block, meta: 0, display: s.cable ? cableName(s.cable) : "AE2 Cable and/or Bus", shape: "me", mod: "appliedenergistics2",
      faces: [tile, tile, tile, tile, tile, tile], alpha: "cutout", tags: ["ae2", "machine"], color: "#808080",
    };
    blockMemo.set(k, b);
  }
  return b;
}
const cableName = ([t, c]: [number, number]) => `${data.cables[t].display} (${titleCase(ME_COLORS[c])})`;
const titleCase = (s: string) => s.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" ");

/** A cable bus cell. */
export function meCell(s: MEState): Cell {
  return { key: itemKey(s), block: busBlock(s), meta: 0, tile: meTile(s), me: s };
}

/** Two cable bus cells in one block space (a <MECable> run and an <MEPart> on it): the later one's cable and parts win where both have one. */
export function meMerge(a: MEState, b: MEState): MEState {
  return { cable: b.cable ?? a.cable, parts: a.parts.map((p, i) => b.parts[i] ?? p) };
}

/** A rule a cable bus breaks, or undefined: dense cable takes no parts (terminals, buses, interfaces); put a normal cable between. */
export function meProblem(s: MEState): string | undefined {
  if (!s.cable || data.cables[s.cable[0]].channels < 32) return undefined;
  const p = s.parts.find(x => x !== null && x !== undefined);
  return p === undefined || p === null ? undefined
    : `${data.parts[p].display} on ${data.cables[s.cable[0]].display}: dense cable takes no parts; run a normal cable off the dense line to the part`;
}

/** Each item a cable bus cell holds, for the material list: [item key, display name]. */
export function meItems(s: MEState): [string, string][] {
  const out: [string, string][] = [];
  if (s.cable) out.push([`${data.cableItem}@${data.cables[s.cable[0]].base + s.cable[1]}`, cableName(s.cable)]);
  for (const p of s.parts) if (p !== null) out.push([`${data.parts[p].item}@${data.parts[p].damage}`, data.parts[p].display]);
  return out;
}

const itemBlocks = new Map<string, CatalogBlock>();
/** A catalog block for an AE2 cable or part item key (material list icons). */
export function meItemBlock(key: string): CatalogBlock | undefined {
  if (itemBlocks.has(key)) return itemBlocks.get(key);
  let b: CatalogBlock | undefined;
  const at = key.lastIndexOf("@"), item = key.slice(0, at), dmg = Number(key.slice(at + 1));
  const part = data.parts.find(p => p.item === item && p.damage === dmg);
  if (part) b = { name: data.block, meta: 0, display: part.display, shape: "me", mod: item.split(":")[0], faces: [part.sides, part.sides, part.front, part.front, part.sides, part.sides], alpha: "cutout", tags: ["ae2"], color: "#808080" };
  else if (item === data.cableItem) {
    const t = data.cables.findIndex(c => dmg >= c.base && dmg < c.base + 17);
    if (t >= 0) b = busBlock({ cable: [t, dmg - data.cables[t].base], parts: [] });
  }
  itemBlocks.set(key, b!);
  return b;
}

// ---- connections --------------------------------------------------------------

const STEP: Vec3[] = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
const OPPOSITE = [1, 0, 3, 2, 5, 4];

/** Whether a block next to a cable joins the ME network on its side `side`. */
// Only network nodes (aenet.ts: drives, interfaces, controllers... not the inscriber's neighbours like
// the cell workbench or condenser); GregTech ME hatches and buses on their front only.
function deviceTakes(n: Cell, side: number): boolean {
  const k = meBlockKind(n);
  return !!k && (k.front === undefined || k.front === side);
}

/** Sides (bit 1 << side) a cable bus cell's cable runs out to the block edge: toward another cable or an AE2 machine. */
export function meConnections(grid: Grid, at: Vec3, cell: Cell): number {
  const s = cell.me;
  if (!s?.cable) return 0;
  let bits = 0;
  for (let d = 0; d < 6; d++) {
    if (s.parts[d] !== null && s.parts[d] !== undefined) continue;
    const st = STEP[d];
    const n = grid.get([at[0] + st[0], at[1] + st[1], at[2] + st[2]]);
    if (!n) continue;
    if (n.me) {
      const o = n.me;
      if (!o.cable || (o.parts[OPPOSITE[d]] ?? null) !== null) continue;
      const [a, b] = [s.cable[1], o.cable[1]];
      if (a === b || a === FLUIX || b === FLUIX) bits |= 1 << d;
    } else if (deviceTakes(n, OPPOSITE[d])) bits |= 1 << d;
  }
  return bits;
}

// ---- drawing ------------------------------------------------------------------

export type MEBox = [number, number, number, number, number, number];
/** What to draw for a cable bus: boxes in block units with a tile per side (down, up, north, south, west, east). */
export function meBoxes(grid: Grid, at: Vec3, cell: Cell): { box: MEBox; tex: number[]; hide?: (side: number) => boolean }[] {
  const s = cell.me!;
  const out: { box: MEBox; tex: number[]; hide?: (side: number) => boolean }[] = [];
  // Parts: boxes given with the attached face at z = 16, turned to their side.
  const depth: number[] = [16, 16, 16, 16, 16, 16];
  s.parts.forEach((p, d) => {
    if (p === null || p === undefined) return;
    const r = data.parts[p];
    const boxes = data.shapes[r.shape] ?? [];
    depth[d] = Math.min(...boxes.map(b => b[2]));
    for (const b of boxes) {
      const box = turn(b, d);
      const tex = [0, 1, 2, 3, 4, 5].map(f => (f === d ? r.front : f === OPPOSITE[d] ? r.back : r.sides));
      out.push({ box, tex });
    }
  });
  if (s.cable) {
    const c = data.cables[s.cable[0]];
    const t = c.tiles[s.cable[1]];
    const tex = [t, t, t, t, t, t];
    const lo = (1 - c.thickness) / 2, hi = 1 - lo;
    const conn = meConnections(grid, at, cell);
    const arms = conn | s.parts.reduce<number>((m, p, d) => (p === null || p === undefined ? m : m | (1 << d)), 0);
    out.push({ box: [lo, lo, lo, hi, hi, hi], tex, hide: side => ((arms >> side) & 1) === 1 });
    for (let d = 0; d < 6; d++) {
      if (!((arms >> d) & 1)) continue;
      // To the block edge, or to the back of the part on that side.
      const reach = (conn >> d) & 1 ? 1 : depth[d] / 16;
      if (reach <= hi + 1e-6) continue; // the part sits right against the centre
      const box = armBox(d, lo, hi, reach);
      out.push({ box, tex, hide: side => side === OPPOSITE[d] });
    }
  }
  return out;
}

/** A part box (sixteenths, attached face at z = 16) turned to side d, in block units. */
function turn([x0, y0, z0, x1, y1, z1]: number[], d: number): MEBox {
  const a = [x0 / 16, x1 / 16], b = [y0 / 16, y1 / 16];
  const pos = [z0 / 16, z1 / 16], neg = [1 - z1 / 16, 1 - z0 / 16];
  switch (d) {
    case 0: return [a[0], neg[0], b[0], a[1], neg[1], b[1]];
    case 1: return [a[0], pos[0], b[0], a[1], pos[1], b[1]];
    case 2: return [a[0], b[0], neg[0], a[1], b[1], neg[1]];
    case 3: return [a[0], b[0], pos[0], a[1], b[1], pos[1]];
    case 4: return [neg[0], b[0], a[0], neg[1], b[1], a[1]];
    default: return [pos[0], b[0], a[0], pos[1], b[1], a[1]];
  }
}

/** The cable arm from the centre box toward side d, reaching `reach` (0.5 .. 1) along it. */
function armBox(d: number, lo: number, hi: number, reach: number): MEBox {
  const r = Math.max(hi, reach), q = Math.min(lo, 1 - reach);
  switch (d) {
    case 0: return [lo, q, lo, hi, lo, hi];
    case 1: return [lo, hi, lo, hi, r, hi];
    case 2: return [lo, lo, q, hi, hi, lo];
    case 3: return [lo, lo, hi, hi, hi, r];
    case 4: return [q, lo, lo, lo, hi, hi];
    default: return [hi, lo, lo, r, hi, hi];
  }
}

export { partIndex as mePartIndex };

// ME Controller shape (AE2 rv3 TileController.onNeighborChange, ControllerValidator, PathGridCache;
// the Neutronium-Infused controller is a TileController too). A controller block with controllers on
// both sides along two or more axes (a "+" crossing) is invalid: it goes red and connects on no side,
// so it is not part of the network. Single neighbours don't count, so T-junctions, hollow cube frames
// (with spokes into the faces) and a solid 2x2x2 are valid. The valid blocks that touch form one
// controller, which must fit in 7 along each axis; two controllers on one network conflict and the
// network has none.
const isController = (c: Cell | undefined) => !!c && /^appliedenergistics2:tile\.Block(CreativeEnergy)?Controller@/.test(c.key);

/** Problems with the ME Controller structures in a grid: crossings, splits and structures over 7 blocks. */
export function meControllerProblems(grid: Grid): string[] {
  const all = new Map<string, Vec3>();
  for (const [p, c] of grid.entries()) if (isController(c)) all.set(p.join(","), p);
  const near = (p: Vec3, a: number, d: number) => { const q = [...p] as Vec3; q[a] += d; return q.join(","); };
  const crossing = new Set<string>();
  for (const [k, p] of all) {
    let axes = 0;
    for (let a = 0; a < 3; a++) if (all.has(near(p, a, -1)) && all.has(near(p, a, 1))) axes++;
    if (axes > 1) crossing.add(k);
  }
  // Pieces of touching blocks, over `keep` only.
  const pieces = (keep: (k: string) => boolean) => {
    const seen = new Set<string>(), out: Vec3[][] = [];
    for (const [k, p0] of all) {
      if (seen.has(k) || !keep(k)) continue;
      const piece: Vec3[] = [], stack = [p0];
      seen.add(k);
      while (stack.length) {
        const p = stack.pop()!;
        piece.push(p);
        for (const [dx, dy, dz] of STEP) {
          const n: Vec3 = [p[0] + dx, p[1] + dy, p[2] + dz], nk = n.join(",");
          if (all.has(nk) && keep(nk) && !seen.has(nk)) { seen.add(nk); stack.push(n); }
        }
      }
      out.push(piece);
    }
    return out;
  };
  const out: string[] = [];
  if (crossing.size) {
    const list = [...crossing].map(k => `[${k}]`).join(", ");
    out.push(`ME Controller at ${list} has controllers on both sides along two axes (a "+" crossing): it goes red and connects to nothing, so cables on it get no channels. A T-junction, a hollow frame or a 2x2x2 is fine`);
    for (const whole of pieces(() => true)) {
      const keys = new Set(whole.map(p => p.join(",")));
      const parts = pieces(k => keys.has(k) && !crossing.has(k));
      if (parts.length > 1) out.push(`Without the crossing block, the ME Controller around [${whole[0]}] falls into ${parts.length} separate controllers: on one network they conflict and the network goes off`);
    }
  }
  for (const piece of pieces(k => !crossing.has(k))) {
    const lo = [0, 1, 2].map(a => Math.min(...piece.map(p => p[a]))), hi = [0, 1, 2].map(a => Math.max(...piece.map(p => p[a])));
    const size = [0, 1, 2].map(a => hi[a] - lo[a] + 1);
    if (size.some(n => n > 7)) out.push(`ME Controller from [${lo}] to [${hi}] is ${size.join("x")}: it must fit in 7x7x7, or the network has no controller`);
  }
  return out;
}
