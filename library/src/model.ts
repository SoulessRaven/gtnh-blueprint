// Turns the placement ops the components emit into a block grid, applying
// each shape's direction rules (vanilla 1.7.10 placement code; see
// core/blocks.js), and converts the grid into a .schematic.
import { AIR, blockKey, lookup, type CatalogBlock } from "./catalog";
// @ts-ignore - plain JS shared with the Node tools
import { Structure as SchematicWriter } from "./core/schematic.js";
// @ts-ignore - plain JS shared with the Node tools
import { part as savedPart } from "./core/microblocks.js";
// @ts-ignore - plain JS shared with the Node tools
import { littleTile, boxesOverlap, boxVolume, LITTLE_BLOCK, LITTLE_GRID } from "./core/littletiles.js";
// @ts-ignore - plain JS shared with the Node tools
import { shapeTile, SHAPE_BLOCK, SHAPE_BLOCK_GLOW } from "./core/architecture-nbt.js";
// @ts-ignore - plain JS shared with the Node tools
import { shapeById, shapeByKey, orientShape } from "./core/architecture.js";
// @ts-ignore - plain JS shared with the Node tools
import { parseSnbt } from "./core/snbt.js";
import { pipeConnections, pipeTile, type PipeState } from "./pipes";
import { meCell, meControllerProblems, meItems, meMerge, meProblem, type MEState } from "./ae2";
import { itemIdName, remapTileItemIds, tileItemIds } from "./itemids";
import { LOGISTICS_PIPES } from "./logistics";
import { checkWallsharing, type Owner } from "./wallshare";
import { itemStatusProblems, meNetworkProblems } from "./aenet";

export type Vec3 = [number, number, number];

/** What Copy for game writes before the base64 of its gzipped JSON. */
export const GAME_CODE_PREFIX = "GTNHBPG1:";
/** The GTNH version the library's data (and so a design's block names and tile text) comes from. */
export const GAME_DATA = "2.9.2";
export type Facing = "north" | "south" | "east" | "west";

/** One placed block. `key` is the catalog key of the item variant. */
export interface Cell {
  key: string;
  block?: CatalogBlock;
  /** Metadata actually written to the world (direction bits included). */
  meta: number;
  /** Render hints derived from the placement. */
  facing?: Facing;
  upsideDown?: boolean;
  top?: boolean;
  axis?: "x" | "y" | "z";
  doorHalf?: "lower" | "upper";
  on?: "floor" | Facing;
  /** An ArchitectureCraft shape; `key`/`block` are then its material. */
  shape?: ShapeState;
  /** Tile entity NBT as Minecraft 1.7.10 prints it (multiblock machines), written to the schematic. */
  tile?: string;
  /** An AE2 cable bus (src/ae2.ts): its cable and the part on each side; `tile` holds them for the game. */
  me?: MEState;
  /** A Logistics Pipe (src/logistics.ts): its index in LOGISTICS_PIPES. */
  lp?: number;
  /** A GregTech pipe, cable or wire (src/pipes.ts): its connections come from its neighbours. */
  pipe?: PipeState;
  /** GregTech paint, the dye number 0..15 (src/paint.ts): drawn in that colour, saved as mColor in `tile`. */
  paint?: number;
}

/** An ArchitectureCraft shape block's tile entity state (core/architecture-nbt.js). */
export interface ShapeState {
  /** Shape id (core/architecture.js SHAPES). */
  id: number;
  side: number;
  turn: number;
  /** Shift along the shape's own x axis, in blocks (banisters: ±0.25 and similar). */
  offsetX: number;
  /** Second material: the glass of a window, cladding on a model. */
  secondaryKey?: string;
  secondary?: CatalogBlock;
  /** On ArchitectureCraft:shapeSE (glow page shapes, or glow brush). */
  glow?: boolean;
  /** Connections turned off with the chisel, bit per EnumFacing ordinal (down, up, north, south, west, east). */
  disconnected: number;
}

/** A Forge Multipart microblock: several can share one block space. */
export interface Part {
  kind: "edge" | "corner";
  /** Forge Multipart slot (core/microblocks.js). */
  slot: number;
  /** Thickness in eighths of a block: 1, 2 or 4. */
  size: number;
  /** Catalog key of the material block. */
  key: string;
  block?: CatalogBlock;
}

/**
 * What a block is, for the in-game mod's tabs and projector filters (Copy for game):
 * m machine (Multiblock, MultiblockRow, Machine, an AE2 cable bus holding a part, the
 * Logistics Request Table), c cable or wire (Cable, a bare MECable), p pipe (Pipe,
 * LogisticsPipe), b building (everything else, storage blocks placed with Machine included).
 */
export type BlockKind = "m" | "c" | "p" | "b";

/** Many cells at once (a multiblock); `sig` identifies them so the Structure can tell when they change. */
export interface Bulk {
  sig: string;
  cells: [Vec3, Cell][];
  /** The kind of every cell (BlockKind); unset: building. */
  kind?: BlockKind;
  /** A multiblock machine: whose cells these are, for the wallsharing check (wallshare.ts). */
  owner?: Owner;
  /** Per cell: its hologram hint (a hatch dot 0-12, HINT_TIERED, or HINT_NONE). */
  hints?: Uint8Array;
  /** Spots the machine needs but places nothing in: [position, HINT_AIR or the hatch dot]. */
  reserve?: [Vec3, number][];
}

/** A LittleTiles piece: a box cut from a full block, on a 16 x 16 x 16 grid inside one block space. */
export interface Little {
  /** [x0, y0, z0, x1, y1, z1] in sixteenths of a block, 0..16. */
  box: [number, number, number, number, number, number];
  /** Catalog key of the material block. */
  key: string;
  block?: CatalogBlock;
}

export type Op = { at: Vec3; cell: Cell } | { at: Vec3; part: Part } | { at: Vec3; little: Little } | { bulk: Bulk };

const PART_NAME: Record<Part["kind"], Record<number, string>> = {
  edge: { 1: "strip", 2: "post", 4: "pillar" },
  corner: { 1: "nook", 2: "corner", 4: "notch" },
};
const partName = (p: Part) => PART_NAME[p.kind][p.size] ?? `${p.kind} ${p.size}/8`;

/** A microblock part of `ref`; microblocks are cut from full blocks only. */
export function partFor(ref: string, kind: Part["kind"], slot: number, size: number): { part: Part; problem?: string } {
  const key = blockKey(ref);
  const block = lookup(key);
  if (!block) return { part: { kind, slot, size, key }, problem: `unknown block "${ref}"` };
  const problem = block.shape === "cube" ? undefined : `${ref} is a ${block.shape}; microblocks are cut from full blocks`;
  return { part: { kind, slot, size, key, block }, problem };
}

/** A LittleTiles piece of `ref`; like microblocks, cut from full blocks only. */
export function littleFor(ref: string, box: Little["box"]): { little: Little; problem?: string } {
  const key = blockKey(ref);
  const block = lookup(key);
  if (!block) return { little: { box, key }, problem: `unknown block "${ref}"` };
  const problem = block.shape === "cube" ? undefined : `${ref} is a ${block.shape}; LittleTiles pieces are cut from full blocks`;
  return { little: { box, key, block }, problem };
}

export interface Problem {
  message: string;
}

const STAIR: Record<Facing, number> = { east: 0, west: 1, south: 2, north: 3 };
const AXIS = { y: 0, x: 4, z: 8 } as const;
const DOOR: Record<Facing, number> = { east: 0, south: 1, west: 2, north: 3 };
const TORCH = { west: 1, east: 2, north: 3, south: 4, floor: 5 } as const;

export interface PlaceOptions {
  facing?: Facing;
  upsideDown?: boolean;
  top?: boolean;
  axis?: "x" | "y" | "z";
  hingeRight?: boolean;
  on?: "floor" | Facing;
  meta?: number;
}

/** Cells for one placement of `ref` (two for a door: lower then upper). */
export function cellsFor(ref: string, opts: PlaceOptions = {}): { cells: Cell[]; problem?: string } {
  const key = blockKey(ref);
  if (key === AIR) return { cells: [{ key, meta: 0 }] };
  const block = lookup(key);
  if (!block) return { cells: [{ key, meta: 0 }], problem: `unknown block "${ref}"` };
  const base = block.meta;
  if (opts.meta !== undefined) return { cells: [{ key, block, meta: opts.meta }] };
  switch (block.shape) {
    case "stairs": {
      // Bits 0-2 are direction; Chisel keeps a second texture variant in bit 8.
      const facing = opts.facing ?? "north";
      return { cells: [{ key, block, facing, upsideDown: !!opts.upsideDown, meta: (base & 8) | STAIR[facing] | (opts.upsideDown ? 4 : 0) }] };
    }
    case "slab":
      return { cells: [{ key, block, top: !!opts.top, meta: (base & 7) | (opts.top ? 8 : 0) }] };
    case "pillar": {
      const axis = opts.axis ?? "y";
      return { cells: [{ key, block, axis, meta: (base & 3) | AXIS[axis] }] };
    }
    case "door": {
      const facing = opts.facing ?? "north";
      return {
        cells: [
          { key, block, facing, doorHalf: "lower", meta: DOOR[facing] },
          { key, block, facing, doorHalf: "upper", meta: 8 | (opts.hingeRight ? 1 : 0) },
        ],
      };
    }
    case "torch": {
      const on = opts.on ?? "floor";
      return { cells: [{ key, block, on, meta: TORCH[on] }] };
    }
    default:
      return { cells: [{ key, block, meta: base }] };
  }
}

export interface Material {
  key: string;
  icon: string;
  display: string;
  count: number;
  microblock?: boolean;
  /** LittleTiles material: `count` is whole blocks, `littleVolume` the pieces' volume in blocks. */
  little?: boolean;
  littleVolume?: number;
  /** An ArchitectureCraft shape (cut at the sawbench). */
  shape?: boolean;
  /** For shapes: where on the sawbench and what to put in, e.g. "sawbench (Roofing page, slot 1): 3 × Oak Wood Planks → 6". */
  sawbench?: string;
}

const nameMeta = (key: string, block?: CatalogBlock) => {
  const at = key.lastIndexOf("@");
  return { name: block?.name ?? key.slice(0, at), meta: block?.meta ?? Number(key.slice(at + 1)) };
};

export interface ShapeOptions {
  /** Shape key from core/architecture.js, e.g. "roofTile". */
  shape: string;
  facing?: Facing;
  upsideDown?: boolean;
  /** Raw orientation, overriding facing/upsideDown. */
  side?: number;
  turn?: number;
  /** Banister-style shift along the shape's own x axis, in blocks. */
  offsetX?: number;
  /** Second material (window glass, cladding). */
  secondary?: string;
  /** On the glowing block (ArchitectureCraft:shapeSE). */
  glow?: boolean;
  disconnected?: number;
}

// Blocks the sawbench takes besides normal opaque full blocks, logs included. TileSawbench.isAcceptableMaterial
// (ArchitectureCraft 1.12.19): vanilla glass and stained glass, slabs, the pack's ArchitectureCraft.cfg
// materials list (Chisel glass, Extra Utilities greenscreen), or renderAsNormalBlock with no tile entity. Some
// see-through blocks pass that last test because they don't override renderAsNormalBlock: Ztones Glaxx
// (BlockBreakable; checked in game 2026-12-14).
const SAWBENCH_EXTRA = new Set([
  "minecraft:glass", "minecraft:stained_glass",
  "chisel:glass", "chisel:stained_glass", "ExtraUtilities:greenscreen",
  ...["black", "red", "green", "brown", "blue", "purple", "cyan", "lightgray", "gray", "pink", "lime", "yellow",
    "lightblue", "magenta", "orange", "white"].map(c => `chisel:stained_glass_${c}`),
  "Ztones:tile.glaxx",
]);

/** One ArchitectureCraft shape block of material `ref`. */
export function shapeCellFor(ref: string, opts: ShapeOptions): { cell: Cell; problem?: string } {
  const key = blockKey(ref);
  const block = lookup(key);
  const sh = shapeByKey(opts.shape);
  const problems: string[] = [];
  if (!sh) problems.push(`unknown ArchitectureCraft shape "${opts.shape}"`);
  else if (sh.placeable === false) problems.push(`${sh.title} is an item, not a block (apply cladding with secondary)`);
  if (!block) problems.push(`unknown block "${ref}"`);
  else if (!(block.shape === "slab" || SAWBENCH_EXTRA.has(block.name)
    || ((block.shape === "cube" || block.shape === "pillar") && block.alpha === "opaque")))
    problems.push(`${ref} is not a sawbench material (full opaque blocks including logs, slabs, vanilla and Chisel glass, Ztones Glaxx)`);
  const { side, turn } = opts.side !== undefined || opts.turn !== undefined
    ? { side: opts.side ?? 0, turn: opts.turn ?? 0 }
    : sh ? orientShape(sh, opts.facing ?? "north", !!opts.upsideDown) : { side: 0, turn: 0 };
  let secondaryKey: string | undefined, secondary: CatalogBlock | undefined;
  if (opts.secondary) {
    secondaryKey = blockKey(opts.secondary);
    secondary = lookup(secondaryKey);
    if (!secondary) problems.push(`unknown block "${opts.secondary}"`);
    if (sh && !sh.secondary) problems.push(`${sh.title} takes no second material`);
  }
  const cell: Cell = {
    key, block, meta: 0,
    shape: { id: sh?.id ?? 0, side, turn, offsetX: opts.offsetX ?? 0, secondaryKey, secondary, disconnected: opts.disconnected ?? 0,
      glow: !!(opts.glow || sh?.glow) },
  };
  return { cell, problem: problems.length ? problems.join("; ") : undefined };
}

export class Grid {
  readonly size: Vec3;
  private cells = new Map<number, Cell>();
  private parts = new Map<number, Part[]>();
  private littles = new Map<number, Little[]>();
  /** Kinds given by the placing component (Bulk.kind); cells not listed are building. */
  private kinds = new Map<number, BlockKind>();
  problems: Problem[] = [];

  constructor(size: Vec3) {
    this.size = size;
  }

  private idx([x, y, z]: Vec3) {
    return (y * this.size[2] + z) * this.size[0] + x;
  }

  inBounds([x, y, z]: Vec3) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.size[0] && y < this.size[1] && z < this.size[2];
  }

  set(at: Vec3, cell: Cell, kind?: BlockKind) {
    if (!this.inBounds(at)) {
      this.problems.push({ message: `${cell.key} at [${at}] is outside the ${this.size.join("x")} structure` });
      return;
    }
    const i = this.idx(at);
    this.parts.delete(i);
    this.littles.delete(i);
    // An AE2 part placed on a cable (or a cable through parts): one cable bus holding both.
    const old = this.cells.get(i);
    if (old?.me && cell.me) cell = meCell(meMerge(old.me, cell.me));
    if (cell.me) {
      const p = meProblem(cell.me);
      if (p && !this.problems.some(x => x.message === p)) this.problems.push({ message: p });
    }
    if (kind && cell.key !== AIR) this.kinds.set(i, kind); else this.kinds.delete(i);
    if (cell.key === AIR) this.cells.delete(i);
    else this.cells.set(i, cell);
  }

  /** What the block at `at` is (BlockKind), or undefined when nothing full is placed there. */
  kindAt(at: Vec3): BlockKind | undefined {
    if (!this.inBounds(at)) return undefined;
    const i = this.idx(at), c = this.cells.get(i);
    if (!c) return undefined;
    if (c.me) return c.me.parts.some(p => p !== null && p !== undefined) ? "m" : "c";
    if (c.lp !== undefined) return LOGISTICS_PIPES[c.lp]?.kind === "table" ? "m" : "p";
    return this.kinds.get(i) ?? "b";
  }

  /** Add a microblock part; it replaces a full block there, or a part in the same slot. */
  addPart(at: Vec3, part: Part) {
    if (!this.inBounds(at)) {
      this.problems.push({ message: `${part.key} ${partName(part)} at [${at}] is outside the ${this.size.join("x")} structure` });
      return;
    }
    const i = this.idx(at);
    this.cells.delete(i);
    this.kinds.delete(i);
    this.littles.delete(i);
    const list = (this.parts.get(i) ?? []).filter(p => !(p.kind === part.kind && p.slot === part.slot));
    list.push(part);
    this.parts.set(i, list);
  }

  /**
   * Add a LittleTiles piece; it replaces a full block or microblocks there. A piece
   * overlapping one already in the space is a problem, and the later one is left out.
   */
  addLittle(at: Vec3, little: Little) {
    const name = `${little.key} LittleTiles piece [${little.box}]`;
    if (!this.inBounds(at)) {
      this.problems.push({ message: `${name} at [${at}] is outside the ${this.size.join("x")} structure` });
      return;
    }
    const i = this.idx(at);
    this.cells.delete(i);
    this.kinds.delete(i);
    this.parts.delete(i);
    const list = this.littles.get(i) ?? [];
    const hit = list.find(l => boxesOverlap(l.box, little.box));
    if (hit) {
      this.problems.push({ message: `${name} at [${at}] overlaps ${hit.key} [${hit.box}]; left out` });
      return;
    }
    list.push(little);
    this.littles.set(i, list);
  }

  littlesAt(at: Vec3): Little[] {
    return this.inBounds(at) ? this.littles.get(this.idx(at)) ?? [] : [];
  }

  /** Every block space holding LittleTiles pieces. */
  *littleEntries(): Generator<[Vec3, Little[]]> {
    for (const [i, list] of this.littles) yield [this.pos(i), list];
  }

  /** LittleTiles pieces placed. */
  get littleCount() {
    let n = 0;
    for (const list of this.littles.values()) n += list.length;
    return n;
  }

  partsAt(at: Vec3): Part[] {
    return this.inBounds(at) ? this.parts.get(this.idx(at)) ?? [] : [];
  }

  private pos(i: number): Vec3 {
    const [w, , l] = this.size;
    return [i % w, Math.floor(i / (w * l)), Math.floor(i / w) % l];
  }

  /** Every block space holding microblock parts. */
  *partEntries(): Generator<[Vec3, Part[]]> {
    for (const [i, list] of this.parts) yield [this.pos(i), list];
  }

  /** Every placed cell with its position. */
  *placed(): IterableIterator<[Vec3, Cell]> {
    const [w, , l] = this.size;
    for (const [i, c] of this.cells) yield [[i % w, Math.floor(i / (w * l)), Math.floor(i / w) % l], c];
  }

  get(at: Vec3): Cell | undefined {
    return this.inBounds(at) ? this.cells.get(this.idx(at)) : undefined;
  }

  *entries(): Generator<[Vec3, Cell]> {
    for (const [i, cell] of this.cells) yield [this.pos(i), cell];
  }

  /** Full blocks placed (block spaces holding microblocks not included). */
  get count() {
    return this.cells.size;
  }

  /** Microblock parts placed. */
  get partCount() {
    let n = 0;
    for (const list of this.parts.values()) n += list.length;
    return n;
  }

  /**
   * Item counts for the build, doors counted once. Microblocks are listed
   * per material and shape ("White Lapis Caelestis strip"), ArchitectureCraft
   * shapes per material, shape and second material; `icon` is the catalog key
   * to draw a swatch from.
   */
  materials(): Material[] {
    const counts = new Map<string, Material>();
    for (const [, c] of this.entries()) {
      if (c.doorHalf === "upper") continue;
      if (c.shape) {
        const sh = shapeById(c.shape.id);
        const glass = c.shape.secondaryKey ? ` + ${c.shape.secondary?.display ?? c.shape.secondaryKey}` : "";
        const key = `${c.key} ${sh?.name ?? c.shape.id}${c.shape.secondaryKey ? " " + c.shape.secondaryKey : ""}`;
        const e = counts.get(key) ?? { key, icon: c.key, display: `${c.block?.display ?? c.key} ${sh?.title ?? "shape " + c.shape.id}${glass}`, count: 0, shape: true };
        e.count++;
        if (sh) {
          // The sawbench cuts materialUsed blocks (twice that in slabs) into itemsProduced shapes.
          const runs = Math.ceil(e.count / sh.itemsProduced);
          const used = runs * sh.materialUsed * (c.block?.shape === "slab" ? 2 : 1);
          const where = sh.pages?.length ? ` (${sh.pages.map((p: { page: string; slot: number }) => `${p.page} page, slot ${p.slot}`).join(" or ")})` : "";
          e.sawbench = `sawbench${where}: ${used} × ${c.block?.display ?? c.key} → ${runs * sh.itemsProduced}${glass ? `; then 1 ${glass.slice(3)} into each` : ""}`;
        }
        counts.set(key, e);
        continue;
      }
      if (c.me) {
        // A cable bus: its cable and each part are items of their own.
        for (const [key, display] of meItems(c.me)) {
          const e = counts.get(key) ?? { key, icon: key, display, count: 0 };
          e.count++;
          counts.set(key, e);
        }
        continue;
      }
      const e = counts.get(c.key) ?? { key: c.key, icon: c.key, display: c.block?.display ?? c.key, count: 0 };
      e.count++;
      counts.set(c.key, e);
    }
    for (const list of this.parts.values()) for (const p of list) {
      const key = `${p.key} ${partName(p)}`;
      const e = counts.get(key) ?? { key, icon: p.key, display: `${p.block?.display ?? p.key} ${partName(p)}`, count: 0, microblock: true };
      e.count++;
      counts.set(key, e);
    }
    // LittleTiles: each material by volume, rounded up to whole blocks for the whole build.
    const volumes = new Map<string, { little: Little; cells: number }>();
    for (const list of this.littles.values()) for (const l of list) {
      const v = volumes.get(l.key) ?? { little: l, cells: 0 };
      v.cells += boxVolume(l.box);
      volumes.set(l.key, v);
    }
    for (const [key, { little, cells }] of volumes) {
      const volume = cells / LITTLE_GRID ** 3;
      counts.set(`${key} littletiles`, {
        key: `${key} littletiles`, icon: key, display: `${little.block?.display ?? key} (LittleTiles)`,
        count: Math.ceil(volume), little: true, littleVolume: volume,
      });
    }
    return [...counts.values()].sort((a, b) => b.count - a.count);
  }

  /**
   * Gzipped .schematic bytes (Schematica "Alpha" format). `worldedit` also
   * makes it load in worldedit-gtnh (//schem load, //paste).
   */
  async toSchematic({ worldedit = false }: { worldedit?: boolean } = {}): Promise<Uint8Array> {
    const w = new SchematicWriter(this.size[0], this.size[1], this.size[2]);
    for (const [[x, y, z], c] of this.entries()) {
      if (c.shape) { w.setTile(x, y, z, { name: shapeBlockName(c.shape), meta: 0 }, shapeTileOf(c)); continue; }
      const name = c.block?.name ?? c.key.replace(/@\d+$/, "");
      if (c.tile) {
        let tile: Record<string, unknown> | null = null;
        try { tile = parseSnbt(c.pipe ? pipeTile(c.tile, pipeConnections(this, [x, y, z], c)) : c.tile); } catch { /* unreadable: place the block without it */ }
        if (tile && typeof tile === "object") { remapTileItemIds(tile); w.setTile(x, y, z, { name, meta: c.meta }, tile); continue; }
      }
      w.set(x, y, z, { name, meta: c.meta });
    }
    for (const [[x, y, z], list] of this.partEntries()) w.setParts(x, y, z, list.map(savedPartOf));
    for (const [[x, y, z], list] of this.littleEntries()) w.setTile(x, y, z, { name: LITTLE_BLOCK, meta: 0 }, littleTile(list.map(savedLittleOf)));
    const raw: Uint8Array = w.toNBT({ worldedit });
    const stream = new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /**
   * Compact JSON blueprint: [x, y, z, registry name, meta] per block,
   * [x, y, z, tile entity NBT text] per multiblock block that has one, and
   * [x, y, z, [[part id, material, shape], ...]] per microblock space, and
   * [x, y, z, tile entity] per ArchitectureCraft shape (plain values), and
   * [x, y, z, [[material, meta, x0, y0, z0, x1, y1, z1], ...]] per LittleTiles
   * block space (boxes in sixteenths).
   */
  toBlueprint(name: string) {
    const blocks: [number, number, number, string, number][] = [];
    const shapes: [number, number, number, Record<string, unknown>][] = [];
    const tiles: [number, number, number, string][] = [];
    for (const [[x, y, z], c] of this.entries()) {
      if (c.tile) tiles.push([x, y, z, c.pipe ? pipeTile(c.tile, pipeConnections(this, [x, y, z], c)) : c.tile]);
      if (c.shape) {
        blocks.push([x, y, z, shapeBlockName(c.shape), 0]);
        const t = shapeTileOf(c);
        shapes.push([x, y, z, Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === "object" && v ? (v as { value: unknown }).value : v]))]);
        continue;
      }
      blocks.push([x, y, z, c.block?.name ?? c.key.replace(/@\d+$/, ""), c.meta]);
    }
    const parts: [number, number, number, [string, string, number][]][] = [];
    for (const [[x, y, z], list] of this.partEntries())
      parts.push([x, y, z, list.map(savedPartOf).map((p: { id: string; material: string; shape: number }) => [p.id, p.material, p.shape])]);
    const littles: [number, number, number, [string, number, ...number[]][]][] = [];
    for (const [[x, y, z], list] of this.littleEntries())
      littles.push([x, y, z, list.map(savedLittleOf).map(l => [l.name, l.meta, ...l.box] as [string, number, ...number[]])]);
    return { format: "gtnh-blueprint/1", name, size: this.size, blocks, ...(parts.length ? { parts } : {}), ...(littles.length ? { littles } : {}), ...(shapes.length ? { shapes } : {}), ...(tiles.length ? { tiles } : {}) };
  }

  /**
   * The design for the in-game mod (gtnh-blueprint-game/1, Copy for game): the
   * blueprint with each block row extended to [x, y, z, name, meta, kind]
   * (BlockKind), plus `itemIds`, which names every numeric item id the tile
   * text holds (AE2 cable bus parts, Logistics Pipes) so the mod can map
   * them to its own world's ids. Tile text keeps a fresh GTNH 2.9.2 world's
   * ids; the Target world choice applies only to .schematic exports.
   * Rows get [phase, step] after kind once placements carry them.
   */
  toGameDesign(name: string) {
    const bp = this.toBlueprint(name);
    const blocks = bp.blocks.map(([x, y, z, n, meta]) => [x, y, z, n, meta, this.kindAt([x, y, z]) ?? "b"] as [number, number, number, string, number, BlockKind]);
    const itemIds: Record<string, string> = {};
    for (const [, , , text] of bp.tiles ?? []) {
      if (!/^\{id:"(BlockCableBus|logisticspipes\.)/.test(text)) continue;
      let tile: unknown;
      try { tile = parseSnbt(text); } catch { continue; }
      if (!tile || typeof tile !== "object") continue;
      for (const id of tileItemIds(tile as Record<string, unknown>)) {
        const n = itemIdName(id);
        if (n !== undefined) itemIds[String(id)] = n;
      }
    }
    const { format: _, name: nm, size, blocks: __, ...rest } = bp;
    return { format: "gtnh-blueprint-game/1" as const, name: nm, size, data: GAME_DATA, blocks, ...rest, itemIds };
  }

  /** Copy for game: "GTNHBPG1:" + base64 of the gzipped gtnh-blueprint-game/1 JSON (toGameDesign). */
  async toGameCode(name: string): Promise<string> {
    const json = new TextEncoder().encode(JSON.stringify(this.toGameDesign(name)));
    const stream = new Blob([json as BlobPart]).stream().pipeThrough(new CompressionStream("gzip"));
    const gz = new Uint8Array(await new Response(stream).arrayBuffer());
    let bin = "";
    for (let i = 0; i < gz.length; i += 0x8000) bin += String.fromCharCode(...gz.subarray(i, i + 0x8000));
    return GAME_CODE_PREFIX + btoa(bin);
  }
}

function shapeBlockName(s: ShapeState) {
  return s.glow || shapeById(s.id)?.glow ? SHAPE_BLOCK_GLOW : SHAPE_BLOCK;
}

function shapeTileOf(c: Cell) {
  const s = c.shape!;
  return shapeTile({
    shape: s.id, side: s.side, turn: s.turn, offsetX: s.offsetX, disconnected: s.disconnected,
    base: nameMeta(c.key, c.block), secondary: s.secondaryKey ? nameMeta(s.secondaryKey, s.secondary) : undefined,
  });
}

function savedPartOf(p: Part) {
  const at = p.key.lastIndexOf("@");
  const name = p.block?.name ?? p.key.slice(0, at);
  const meta = p.block?.meta ?? Number(p.key.slice(at + 1));
  return savedPart(p.kind, p.slot, p.size, name, meta);
}

function savedLittleOf(l: Little) {
  return { ...nameMeta(l.key, l.block), box: l.box };
}

export function buildGrid(size: Vec3, ops: Op[]): Grid {
  const g = new Grid(size);
  const bulks: Bulk[] = [];
  for (const op of ops) {
    if ("bulk" in op) { for (const [at, cell] of op.bulk.cells) g.set(at, cell, op.bulk.kind); bulks.push(op.bulk); }
    else if ("part" in op) g.addPart(op.at, op.part);
    else if ("little" in op) g.addLittle(op.at, op.little);
    else g.set(op.at, op.cell);
  }
  for (const message of checkWallsharing(g, bulks)) g.problems.push({ message });
  for (const message of meControllerProblems(g)) g.problems.push({ message });
  for (const message of meNetworkProblems(g)) g.problems.push({ message });
  for (const message of itemStatusProblems(g)) g.problems.push({ message });
  return g;
}
