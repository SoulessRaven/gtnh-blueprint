// Multiblock machines from a GTNH 2.9.2 dump (scripts/build-multiblocks.mjs).
// The bundle carries only the index (names, variants, sizes); each machine's
// blocks are in multiblocks/<file>, fetched the first time it is used.
import indexData from "./generated/multiblocks.json";
import { BLOCKS, MACHINE_BLOCKS, GT_FACES, type CatalogBlock } from "./catalog";
import { machineCatalogBlock } from "./machines";
import { pipeCatalogBlock, type Side } from "./pipes";
import { meItemBlock } from "./ae2";
import { lpItemBlock } from "./logistics";
import type { Cell, Facing, Vec3 } from "./model";
import { wallshareInfo, HINT_AIR, HINT_NONE, HINT_TIERED, type WallshareInfo } from "./wallshare";
// @ts-ignore - plain JS shared with the Node tools
import { decodeVariant } from "./core/multiblock-codec.js";
// @ts-ignore - plain JS shared with the Node tools
import { BUILDERS, findBuilder } from "./core/builders.js";

export interface MultiblockVariant {
  /** Position in the machine's variant list; pass it as `variant`. */
  index: number;
  /** [width, height, length] facing north. */
  size: Vec3;
  /** Blocks in the build, controller included. */
  blocks: number;
  /** In-game settings that build it, e.g. ["stack 4", "height 4"]; "stack 12-64" is a range. */
  settings: string[];
  /** Taller than the world: taken from the hologram, never built in game. */
  hologram?: boolean;
}

export interface MultiblockInfo {
  /** "gregtech:1000" (GregTech meta tile id) or "mod:block@meta". */
  key: string;
  display: string;
  mod: string;
  /** The addon it comes from ("GregTech", "GT++", "TecTech", "GTNL (Science Not Leisure)", ...). */
  from: string;
  file: string;
  /** StructureLib channels it reads (height, coil, glass, ...). */
  channels: string[];
  truncated?: boolean;
  variants: MultiblockVariant[];
  /**
   * Built by code at any size the mod accepts (no file to load, no variants):
   * pass `size` and `options` to <Multiblock>.
   */
  builder?: BuilderInfo;
  /** What it allows a neighbour: share mode, special rules, clearance (wallshare.ts). */
  wallshare: WallshareInfo;
}

export interface BuilderOption {
  name: string;
  values?: unknown[];
  min?: number;
  max?: number;
  default: unknown;
  doc: string;
}

export interface BuilderInfo {
  /** The sizes it takes, in words. */
  sizes: string;
  /** [width, height, length] when no size is given. */
  defaultSize: Vec3;
  options: BuilderOption[];
  /** The mod class its rules come from. */
  source: string;
  /** A tank (Railcraft): litres per block of its outer size, so a [w, h, l] tank holds w × h × l × this. */
  litresPerBlock?: number;
}

/** A builder's cells, facing north: [x, y, z, block ref, quarter turns of the block's faces]. */
type BuiltCell = [number, number, number, string, number];
interface Builder {
  key: string; display: string; mod: string; from: string; source: string; sizes: string;
  defaultSize: Vec3; options: BuilderOption[]; litresPerBlock?: number;
  build(size: Vec3 | undefined, options: Record<string, unknown>): { size: Vec3; cells: BuiltCell[]; problems: string[] };
}

// The builders are plain JS; their shape is Builder.
const builders = BUILDERS as unknown as Builder[];
const getBuilder = (key: string) => findBuilder(key) as unknown as Builder | undefined;

type IndexRow = { key: string; display: string; mod: string; from: string; file: string; channels: string[]; truncated?: boolean; variants: [Vec3, number, string[], number?][] };

export const MULTIBLOCKS: MultiblockInfo[] = (indexData as unknown as IndexRow[]).map(r => ({
  key: r.key, display: r.display, mod: r.mod, from: r.from, file: r.file, channels: r.channels,
  ...(r.truncated ? { truncated: true } : {}),
  variants: r.variants.map(([size, blocks, settings, holo], index) => ({ index, size, blocks, settings, ...(holo ? { hologram: true } : {}) })),
  wallshare: wallshareInfo(r.key),
})).concat(builders.map(b => ({
  key: b.key, display: b.display, mod: b.mod, from: b.from, file: "", channels: [], variants: [],
  builder: { sizes: b.sizes, defaultSize: b.defaultSize, options: b.options, source: b.source, ...(b.litresPerBlock ? { litresPerBlock: b.litresPerBlock } : {}) },
  wallshare: wallshareInfo(b.key),
})));

const byKey = new Map(MULTIBLOCKS.map(m => [m.key, m]));
const norm = (s: string) => s.toLowerCase().replace(/§./g, "").replace(/[^a-z0-9]+/g, " ").trim();
const byName = new Map<string, MultiblockInfo[]>();
for (const m of MULTIBLOCKS) byName.set(norm(m.display), [...(byName.get(norm(m.display)) ?? []), m]);

/** A machine by key ("gregtech:1000") or display name ("Electric Blast Furnace"; the first, when several mods share it). */
export function findMultiblock(machine: string): MultiblockInfo | undefined {
  return byKey.get(machine) ?? byName.get(norm(machine))?.[0];
}

/** Every machine with this display name (some names are used by two or three mods). */
export function multiblocksNamed(name: string): MultiblockInfo[] {
  return byName.get(norm(name)) ?? [];
}

/** Machines whose name, key or mod contains `text`. */
export function searchMultiblocks(text = ""): MultiblockInfo[] {
  const t = norm(text);
  return MULTIBLOCKS.filter(m => norm(m.display).includes(t) || m.key.toLowerCase().includes(t) || norm(m.from).includes(t));
}

// ---- machine files ----------------------------------------------------------

export interface MachineFile {
  format: string;
  key: string;
  display: string;
  tooltip: string[];
  description: string[];
  controller: { block: string; facing: string } | null;
  channels: string[];
  errors: string[];
  blocks: string[];
  hints: string[];
  tiles: ({ nbt?: string; gt?: string } | null)[];
  cells: [number, number, number][];
  variants: { size: Vec3; origin: Vec3; count: number; holo?: boolean; settings: string[] }[];
}

// The library fetches nothing unless told where the files are: a page either
// hands each machine's file over (registerMultiblock) or names a folder.
let source: string | undefined;

/** Fetch machine files from `url`, a folder holding <file>.json (e.g. "../../multiblocks/"). */
export function setMultiblockSource(url: string) {
  source = url.endsWith("/") ? url : url + "/";
  failed.clear();
}

/** The folder set by setMultiblockSource or window.GTNH_MULTIBLOCKS_URL, if any. */
export function multiblockSource(): string | undefined {
  const g = (globalThis as { GTNH_MULTIBLOCKS_URL?: string }).GTNH_MULTIBLOCKS_URL;
  if (source) return source;
  if (g) return g.endsWith("/") ? g : g + "/";
  return undefined;
}

const files = new Map<string, MachineFile>();
const loading = new Map<string, Promise<MachineFile>>();
const failed = new Map<string, string>();
const waiters = new Map<string, { promise: Promise<void>; resolve: () => void }>();

/** Hand a machine file over directly: the parsed JSON of multiblocks/<file>.json. Structures waiting for it redraw. */
export function registerMultiblock(file: MachineFile) {
  files.set(file.key, file);
  failed.delete(file.key);
  waiters.get(file.key)?.resolve();
  waiters.delete(file.key);
}

/** Settles when registerMultiblock receives this machine. */
export function whenRegistered(key: string): Promise<void> {
  let w = waiters.get(key);
  if (!w) {
    let resolve!: () => void;
    const promise = new Promise<void>(r => { resolve = r; });
    w = { promise, resolve };
    waiters.set(key, w);
  }
  return w.promise;
}

export function loadedMultiblock(key: string): MachineFile | undefined {
  return files.get(key);
}

export function multiblockLoadError(key: string): string | undefined {
  return failed.get(key);
}

/** Fetch a machine's file (once). */
export function loadMultiblock(key: string): Promise<MachineFile> {
  const have = files.get(key);
  if (have) return Promise.resolve(have);
  const info = byKey.get(key);
  if (!info) return Promise.reject(new Error(`unknown multiblock "${key}"`));
  let p = loading.get(key);
  if (!p) {
    const base = multiblockSource();
    if (!base) return Promise.reject(new Error(`no source set for multiblock files`));
    const url = base + info.file;
    p = fetch(url)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`); return r.json(); })
      .then((f: MachineFile) => { files.set(key, f); loading.delete(key); return f; })
      .catch((e: Error) => { failed.set(key, `${e.message || e} (${url})`); loading.delete(key); throw e; });
    loading.set(key, p);
  }
  return p;
}

// ---- choosing a variant -------------------------------------------------------

export interface VariantChoice {
  /** Index into the machine's variants. */
  variant?: number;
  /** [width, height, length] as built facing north. */
  size?: Vec3;
  /** An in-game setting, e.g. "height 7", "coil 3", "stack 5". */
  setting?: string;
}

/** The variant a choice names. */
export function pickVariant(info: MultiblockInfo, choice: VariantChoice): { index: number; problem?: string } {
  const n = info.variants.length;
  if (!n) return { index: -1, problem: `${info.display} has no recorded variants` };
  if (choice.variant !== undefined) {
    if (choice.variant >= 0 && choice.variant < n) return { index: choice.variant };
    return { index: 0, problem: `${info.display} has variants 0–${n - 1}, not ${choice.variant}` };
  }
  if (choice.size) {
    const i = info.variants.findIndex(v => v.size.every((s, a) => s === choice.size![a]));
    if (i >= 0) return { index: i };
    const sizes = [...new Set(info.variants.map(v => v.size.join("×")))];
    return { index: 0, problem: `${info.display} has no ${choice.size.join("×")} variant; sizes: ${sizes.slice(0, 12).join(", ")}${sizes.length > 12 ? "…" : ""}` };
  }
  if (choice.setting) {
    const want = choice.setting.toLowerCase().replace(/\s+/g, " ").trim();
    const matches = (s: string) => {
      const m = /^stack (\d+)-(\d+)$/.exec(s);
      const w = /^stack (\d+)$/.exec(want);
      if (m && w) return +w[1] >= +m[1] && +w[1] <= +m[2];
      return s.toLowerCase() === want || s.toLowerCase().split(", ").includes(want);
    };
    const i = info.variants.findIndex(v => v.settings.some(matches));
    if (i >= 0) return { index: i };
    return { index: 0, problem: `${info.display}: no variant built by "${choice.setting}"` };
  }
  return { index: 0 };
}

/** [width, height, length] of a variant turned to `facing`. */
export function multiblockSize(machine: string, choice: VariantChoice & { facing?: Facing; options?: Record<string, unknown> } = {}): Vec3 | undefined {
  const info = findMultiblock(machine);
  if (!info) return undefined;
  let s: Vec3 | undefined;
  if (info.builder) s = getBuilder(info.key)!.build(choice.size, choice.options ?? {}).size;
  else s = info.variants[pickVariant(info, choice).index]?.size;
  if (!s) return undefined;
  return choice.facing === "east" || choice.facing === "west" ? [s[2], s[1], s[0]] : [s[0], s[1], s[2]];
}

/** One placed multiblock, as <Multiblock> takes it. */
export interface MultiblockPlacement extends VariantChoice {
  machine: string;
  at: Vec3;
  facing?: Facing;
  options?: Record<string, unknown>;
}

const STEP: Record<Side, Vec3> = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };

/**
 * Where to put a second machine (`next`, by default a copy of `first`) on
 * `side` of `first`: with `share` (the default) their walls overlap by one
 * block, a wallshared pair; else they stand `gap` blocks apart (default 0,
 * touching). The other two axes line up at the low corner, or centred with
 * `align: "center"`. Returns the `at` to give the second <Multiblock>.
 */
export function besideMultiblock(first: MultiblockPlacement, side: Side, next: Partial<MultiblockPlacement> = {},
  { share = true, gap = 0, align = "start" }: { share?: boolean; gap?: number; align?: "start" | "center" } = {}): Vec3 {
  const a = multiblockSize(first.machine, first);
  const n = { ...first, ...next, at: first.at };
  if (next.machine && next.machine !== first.machine) for (const k of ["variant", "size", "setting", "options"] as const) if (!(k in next)) delete n[k];
  const b = multiblockSize(n.machine, n);
  if (!a || !b) return first.at;
  const d = STEP[side];
  const out: Vec3 = [first.at[0], first.at[1], first.at[2]];
  for (let k = 0; k < 3; k++) {
    if (d[k] > 0) out[k] = first.at[k] + a[k] + (share ? -1 : gap);
    else if (d[k] < 0) out[k] = first.at[k] - b[k] - (share ? -1 : gap);
    else if (align === "center") out[k] = first.at[k] + Math.floor((a[k] - b[k]) / 2);
  }
  return out;
}

/** Hatch kinds per hint dot, from the hologram's description ("Hint 1 dot: Maintenance Hatch, Energy Hatch"). */
export function multiblockDots(file: MachineFile): string[][] {
  const dots: string[][] = [];
  for (const line of file.description) {
    const m = /^Hint (\d+) dot: (.*)$/.exec(line);
    if (m) dots[+m[1] - 1] = m[2].split(", ").map(t => t.trim()).filter(Boolean);
  }
  return dots;
}

// ---- turning a variant into cells --------------------------------------------

const decoded = new WeakMap<MachineFile, Map<number, { grid: Int32Array; size: Vec3; origin: Vec3 }>>();

// Face order: down, up, north, south, west, east. Each turn clockwise moves
// the north face to the east, east to south, south to west, west to north.
const TURNS: Record<Facing, number> = { north: 0, east: 1, south: 2, west: 3 };
const ORDER: Facing[] = ["north", "east", "south", "west"];
const SIDE: Record<Facing, number> = { north: 2, south: 3, west: 4, east: 5 };
function turnFaces(f: number[], turns: number): number[] {
  if (!turns) return f;
  const out = f.slice();
  for (const d of ORDER) out[SIDE[ORDER[(ORDER.indexOf(d) + turns) % 4]]] = f[SIDE[d]];
  return out;
}
const turnFacing = (f: Facing, turns: number) => ORDER[(ORDER.indexOf(f) + turns) % 4];

// Vanilla direction bits (core/blocks.js) for the shapes that carry them.
const STAIR_FACING: Facing[] = ["east", "west", "south", "north"];
const STAIR_META: Record<Facing, number> = { east: 0, west: 1, south: 2, north: 3 };
const GT_FACING_META: Record<Facing, number> = { north: 2, south: 3, west: 4, east: 5 };

// GregTech machine blocks all share one block id; the tile entity says which
// machine it is. Their cells get the key "<block>#<mID>" and a block of their own.
const gtBlocks = new Map<string, CatalogBlock>();
const gtKey = (ref: string, gt: string) => `${ref}#${gt.split("/")[0]}`;

/** Block info for a catalog key, a machine-only block or a GregTech machine cell key. */
export function machineBlock(key: string): CatalogBlock | undefined {
  return BLOCKS[key] ?? MACHINE_BLOCKS[key] ?? gtBlocks.get(key) ?? machineCatalogBlock(key) ?? pipeCatalogBlock(key) ?? meItemBlock(key) ?? lpItemBlock(key);
}

const blockMemo = new Map<string, CatalogBlock | undefined>();
/** `faceTurns` turns only the faces (a block's own facing in a built machine); `turns` is the machine's. */
function blockFor(ref: string, gt: string | undefined, turns: number, faceTurns = 0): CatalogBlock | undefined {
  const k = `${ref}|${gt ?? ""}|${turns}|${faceTurns}`;
  if (blockMemo.has(k)) return blockMemo.get(k);
  const base = BLOCKS[ref] ?? MACHINE_BLOCKS[ref];
  let b = base;
  if (base && gt) {
    const id = gt.split("/")[0];
    const machine = byKey.get(`gregtech:${id}`);
    b = { ...base, display: machine ? `${machine.display} controller` : `GregTech machine ${id}`, faces: GT_FACES[gt] ?? base.faces };
    if (!gtBlocks.has(gtKey(ref, gt))) gtBlocks.set(gtKey(ref, gt), b);
  }
  const t = (turns + faceTurns) % 4;
  if (b && t) b = { ...b, faces: turnFaces(b.faces, t) };
  blockMemo.set(k, b);
  return b;
}

/** Where (x, z) of a w×l box lands after `turns` clockwise quarter turns. */
function turnXZ(x: number, z: number, w: number, l: number, turns: number): [number, number] {
  if (turns === 1) return [l - 1 - z, x];
  if (turns === 2) return [w - 1 - x, l - 1 - z];
  if (turns === 3) return [z, w - 1 - x];
  return [x, z];
}

/** One machine block turned with its machine: metadata direction bits and GregTech facing follow. */
// Blocks whose low two meta bits are a vanilla Direction (0 south, 1 west,
// 2 north, 3 east): a quarter turn clockwise adds one.
const DIRECTION_META = new Set(["minecraft:end_portal_frame"]);
function machineCell(ref: string, tile: { nbt?: string; gt?: string } | null, turns: number, faceTurns = 0): Cell {
  const block = blockFor(ref, tile?.gt, turns, faceTurns);
  const meta = Number(ref.slice(ref.lastIndexOf("@") + 1));
  const cell: Cell = { key: tile?.gt ? gtKey(ref, tile.gt) : ref, block, meta };
  // Stairs and pillars carry direction in their metadata: turn it too.
  if (DIRECTION_META.has(ref.slice(0, ref.lastIndexOf("@")))) {
    cell.meta = (meta & ~3) | ((meta + turns) & 3);
  } else if (block?.shape === "stairs") {
    const f = turnFacing(STAIR_FACING[meta & 3], turns);
    cell.facing = f; cell.upsideDown = (meta & 4) !== 0;
    cell.meta = (meta & ~3) | STAIR_META[f];
  } else if (block?.shape === "slab") {
    cell.top = (meta & 8) !== 0;
  } else if (block?.shape === "pillar") {
    let axis: "x" | "y" | "z" = (meta & 12) === 4 ? "x" : (meta & 12) === 8 ? "z" : "y";
    if (turns % 2 && axis !== "y") axis = axis === "x" ? "z" : "x";
    cell.axis = axis;
    cell.meta = (meta & 3) | (axis === "x" ? 4 : axis === "z" ? 8 : 0);
  }
  if (tile?.nbt) {
    let nbt = tile.nbt;
    // GregTech machines keep their facing in the tile entity.
    if (turns && /mFacing:([2-5])s/.test(nbt)) {
      nbt = nbt.replace(/mFacing:([2-5])s/, (_, m) => {
        const f = (Object.keys(GT_FACING_META) as Facing[]).find(k => GT_FACING_META[k] === +m)!;
        return `mFacing:${GT_FACING_META[turnFacing(f, turns)]}s`;
      });
    }
    cell.tile = nbt;
  }
  return cell;
}

/**
 * The cells of one variant turned to `facing`, positioned with the box's low
 * north-west corner at `at`. Returns the cells and the turned size.
 */
/** A cell's hologram hint as wallshare.ts reads it (per file cell id). */
const hintCodes = new WeakMap<MachineFile, Uint8Array>();
function hintCode(file: MachineFile, id: number): number {
  let codes = hintCodes.get(file);
  if (!codes) {
    codes = Uint8Array.from(file.cells, ([bi, hi]) => {
      const h = file.hints[hi] ?? "";
      const m = /^structurelib:blockhint@(\d+)$/.exec(h);
      if (m) return +m[1] <= HINT_AIR ? +m[1] : HINT_NONE;
      // Another block shown as the hint (the first of several candidates or
      // tiers, like coils): the spot takes other tiers too. A hint that is the
      // block itself means just that block.
      return h && h !== file.blocks[bi] ? HINT_TIERED : HINT_NONE;
    });
    hintCodes.set(file, codes);
  }
  return codes[id] ?? HINT_NONE;
}

export function multiblockCells(file: MachineFile, index: number, facing: Facing, at: Vec3):
  { cells: [Vec3, Cell][]; size: Vec3; hints: Uint8Array; reserve: [Vec3, number][] } {
  let memo = decoded.get(file);
  if (!memo) { memo = new Map(); decoded.set(file, memo); }
  const { grid, size } = decodeVariant(file, index, memo) as { grid: Int32Array; size: Vec3 };
  const [w, h, l] = size;
  const turns = TURNS[facing] ?? 0;
  const out: [Vec3, Cell][] = [];
  const hints: number[] = [];
  const reserve: [Vec3, number][] = [];
  for (let y = 0; y < h; y++) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++) {
    const id = grid[(y * l + z) * w + x];
    if (!id) continue;
    const [bi, , ti] = file.cells[id];
    const [nx, nz] = turnXZ(x, z, w, l, turns);
    const p: Vec3 = [at[0] + nx, at[1] + y, at[2] + nz];
    const hint = hintCode(file, id);
    if (!bi) {
      // Nothing placed: an empty hatch spot, or air the machine needs.
      if (hint <= HINT_AIR) reserve.push([p, hint]);
      continue;
    }
    out.push([p, machineCell(file.blocks[bi], ti ? file.tiles[ti] : null, turns)]);
    hints.push(hint);
  }
  return { cells: out, size: turns % 2 ? [l, h, w] : [w, h, l], hints: Uint8Array.from(hints), reserve };
}

/**
 * A built machine (MultiblockInfo.builder) at `size` with `options`, turned
 * to `facing` and placed at `at`. Problems are the builder's complaints about
 * the size or options (it then builds the nearest valid machine).
 */
export function builtMultiblockCells(key: string, size: Vec3 | undefined, options: Record<string, unknown>, facing: Facing, at: Vec3):
  { cells: [Vec3, Cell][]; size: Vec3; problems: string[] } {
  const b = getBuilder(key);
  if (!b) return { cells: [], size: [0, 0, 0], problems: [`no builder for "${key}"`] };
  const built = b.build(size, options);
  const [w, h, l] = built.size;
  const turns = TURNS[facing] ?? 0;
  const out: [Vec3, Cell][] = [];
  for (const [x, y, z, ref, faceTurns] of built.cells) {
    const [nx, nz] = turnXZ(x, z, w, l, turns);
    out.push([[at[0] + nx, at[1] + y, at[2] + nz], machineCell(ref, null, turns, faceTurns ?? 0)]);
  }
  return { cells: out, size: turns % 2 ? [l, h, w] : [w, h, l], problems: built.problems };
}
