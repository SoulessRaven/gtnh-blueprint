// Single-block machines: every GregTech machine (hulls, basic machines,
// hatches, buses, transformers, buffers, tanks, generators...) and every
// other mod's block with a tile entity, as the game placed them facing each
// way (/blueprintmachines; scripts/build-catalog.mjs writes the data).
import machineData from "./generated/machines.json";
import type { CatalogBlock } from "./catalog";
import type { Cell, Facing } from "./model";
// @ts-ignore - plain JS shared with the Node tools
import { withTopLevel } from "./core/snbt.js";
import { paintTile } from "./paint";

type Bounds = [number, number, number, number, number, number];
interface FacingData { block?: string; faces?: number[]; bounds?: Bounds; tile?: Record<string, string> }
interface MachineRow {
  key: string; display: string; tier?: string; tooltip?: string;
  block?: string; bounds?: Bounds;
  cutout?: true; light?: number; model?: true; untextured?: true; gt?: true; fixed?: true;
  tile?: number;
  hatch?: HatchRole; sole?: true; front?: "only" | "never"; power?: PowerSides; storage?: StorageSize; stage?: number; deprecated?: string; uncraftable?: true;
  faces: number[];
  east?: FacingData; south?: FacingData; west?: FacingData;
}
/**
 * What a GregTech hatch is, from its class: the kinds a multiblock's hint dots
 * name ("Input Bus", "Muffler Hatch"...). "other" is any other hatch.
 */
export type HatchRole =
  | "input-bus" | "input-hatch" | "output-bus" | "output-hatch" | "energy" | "energy-multi" | "dynamo"
  | "laser-target" | "laser-source" | "maintenance" | "muffler" | "muffler-advanced" | "air-intake" | "other";

const data = machineData as unknown as { tiles: string[]; machines: MachineRow[] };

export interface MachineInfo {
  /** "gregtech:<mID>" for GregTech machines, else the block, "mod:name@meta". */
  key: string;
  display: string;
  /** Mod id, from the key. */
  mod: string;
  /** GregTech voltage tier name ("LV", "MV"...). */
  tier?: string;
  /** First tooltip line. */
  tooltip?: string;
  /** Drawn by its own model in game (furnaces with moving parts, chests, BiblioCraft furniture...): the preview shows a box with its block textures. */
  model?: boolean;
  /** Some face has no texture the dump could save (shown grey). */
  untextured?: boolean;
  /** Looks and saves the same whichever way it faces. */
  fixed?: boolean;
  /** GregTech hatches and buses: which kind (see wallshare.ts for how designs use it). */
  hatch?: HatchRole;
  /** A hatch that serves one controller only: two machines sharing it fight over it. */
  sole?: boolean;
  /** GregTech: where pipes and optical fiber attach. "only": the front alone (hatches, buses); "never": every side but the front (basic machines). Absent: every side. */
  front?: "only" | "never";
  /** Earliest stage it can be made at (index into STAGES: 0 Stone, 1 Steam, 2 LV ...). Absent: no recipe reaches it. */
  stage?: number;
  /** Set when the pack marks it deprecated: why. Don't plan with it. */
  deprecated?: string;
  /** True when the pack has no recipe for it (it can't be made in survival). */
  uncraftable?: boolean;
  /** What it holds (chests, barrels, drawers, tanks, GregTech super and quantum chests and tanks). */
  storage?: StorageSize;
  /** GregTech: where a power cable or wire joins: the sides it takes power in or sends it out (read from the mod jars). Absent: every side. */
  power?: PowerSides;
}

/**
 * The sides of a GregTech machine a power cable joins, relative to its front:
 * "front" (generators, energy and dynamo hatches), "back", "notfront",
 * "notmain" (basic machines: all but the screen side), "flat" (the four sides
 * that are not front, back, top or bottom: RTG, naquadah reactor), "none"
 * (buses, fluid hatches, controllers, steam machines). Absent: every side.
 */
/**
 * What a storage block holds, read from the mods and the pack's configs:
 * `slots` (a chest or barrel: one stack per slot), `drawers` and `stacks`
 * (Storage Drawers, JABBA: each drawer holds `stacks` x one item's stack
 * size, before upgrades), `items` (GregTech super and quantum chests: that
 * many of one item), `litres` (tanks: one fluid). Use `storageCapacity` for
 * a total.
 */
export interface StorageSize { slots?: number; drawers?: number; stacks?: number; items?: number; litres?: number }

/**
 * Items a storage block holds at a stack size (64 by default) and, for
 * drawers, an upgrade multiplier (Storage Drawers: 2, 4, 8 ... 128 for upgrade
 * levels 2-8 in GTNH; JABBA: 1 + number of storage upgrades). Fluids: litres.
 */
export function storageCapacity(s: StorageSize, stackSize = 64, multiplier = 1): { items?: number; types?: number; litres?: number } {
  if (s.litres) return { litres: s.litres, types: 1 };
  if (s.items) return { items: s.items, types: 1 };
  if (s.slots) return { items: s.slots * stackSize, types: s.slots };
  if (s.drawers && s.stacks) return { items: s.drawers * s.stacks * stackSize * multiplier, types: s.drawers };
  return {};
}

export type PowerSides = "front" | "back" | "notfront" | "notmain" | "flat" | "none";

const rows = new Map(data.machines.map(r => [r.key, r]));
export const MACHINES: MachineInfo[] = data.machines.map(r => ({
  key: r.key, display: r.display, mod: r.key.slice(0, r.key.indexOf(":")),
  ...(r.tier ? { tier: r.tier } : {}), ...(r.tooltip ? { tooltip: r.tooltip } : {}),
  ...(r.model ? { model: true } : {}), ...(r.untextured ? { untextured: true } : {}), ...(r.fixed ? { fixed: true } : {}),
  ...(r.hatch ? { hatch: r.hatch } : {}), ...(r.sole ? { sole: true } : {}),
  ...(r.front ? { front: r.front } : {}), ...(r.power ? { power: r.power } : {}), ...(r.storage ? { storage: r.storage } : {}), ...(r.stage !== undefined ? { stage: r.stage } : {}),
  ...(r.deprecated ? { deprecated: r.deprecated } : {}), ...(r.uncraftable ? { uncraftable: true } : {}),
}));
const infoByKey = new Map(MACHINES.map(m => [m.key, m]));

const norm = (s: string) => s.toLowerCase().replace(/§./g, "").replace(/[^a-z0-9]+/g, " ").trim();
const byName = new Map<string, MachineInfo[]>();
for (const m of MACHINES) { const k = norm(m.display); byName.set(k, [...(byName.get(k) ?? []), m]); }

/** A machine by key ("gregtech:31", "IC2:blockMachine@1") or display name ("Basic Macerator"; the first when several share it). */
export function findMachine(machine: string): MachineInfo | undefined {
  return infoByKey.get(machine) ?? byName.get(norm(machine))?.[0];
}
/** Every machine with this display name. */
export function machinesNamed(name: string): MachineInfo[] {
  return byName.get(norm(name)) ?? [];
}
/** Machines whose name, key, mod or tier contains `text` (all words must match), up to `limit` (default 50). */
export function searchMachines(text: string, limit = 50): MachineInfo[] {
  const words = norm(text).split(" ").filter(Boolean);
  const out: MachineInfo[] = [];
  for (const m of MACHINES) {
    const hay = `${norm(m.display)} ${m.key.toLowerCase()} ${(m.tier ?? "").toLowerCase()}`;
    if (words.every(w => hay.includes(w))) { out.push(m); if (out.length >= limit) break; }
  }
  return out;
}

const GT_BLOCK = "gregtech:gt.blockmachines@0";
const SIDE: Record<Facing, number> = { north: 2, south: 3, west: 4, east: 5 };
const ORDER: Facing[] = ["north", "east", "south", "west"];
function turnFaces(f: number[], turns: number): number[] {
  const out = f.slice();
  for (const d of ORDER) out[SIDE[ORDER[(ORDER.indexOf(d) + turns) % 4]]] = f[SIDE[d]];
  return out;
}
/** The cell key a machine's blocks are counted under (GregTech: the "<block>#<mID>" multiblocks use too). */
export function machineCellKey(key: string): string {
  return key.startsWith("gregtech:") ? `${GT_BLOCK}#${key.slice(9)}` : key;
}

/** The machine a placed cell is (GregTech cells "<block>#<mID>"), if any. */
export function machineOfCell(cellKey: string): MachineInfo | undefined {
  // Multiblock data saves GregTech machines with the block metadata the game gave them (@2, @3...).
  const gt = /^gregtech:gt\.blockmachines@\d+#(\d+)$/.exec(cellKey);
  return infoByKey.get(gt ? `gregtech:${gt[1]}` : cellKey);
}

/** A GregTech machine's facing as Minecraft sides: 0 down, 1 up, 2 north, 3 south, 4 west, 5 east. */
export type MachineFacing = Facing | "up" | "down";

const blockMemo = new Map<string, CatalogBlock>();
function blockOf(r: MachineRow, facing: MachineFacing): { block: CatalogBlock; ref: string; tile?: string } {
  if (!r.gt && (facing === "up" || facing === "down")) facing = "north";
  const f = r.gt || r.fixed || facing === "up" || facing === "down" ? undefined : facing === "north" ? undefined : r[facing];
  const ref = r.gt ? GT_BLOCK : f?.block ?? r.block!;
  const vertical = facing === "up" || facing === "down";
  const turns = r.gt && !vertical ? ORDER.indexOf(facing as Facing) : 0;
  const memoKey = `${r.key}|${facing}`;
  let block = blockMemo.get(memoKey);
  if (!block) {
    // Facing up or down: the front (north) face goes to the top or bottom and the back to the other end.
    const faces = r.gt && vertical
      ? (() => { const o = r.faces.slice(); const [fr, bk] = facing === "up" ? [1, 0] : [0, 1]; o[fr] = r.faces[2]; o[bk] = r.faces[3]; o[2] = r.faces[1]; o[3] = r.faces[0]; return o; })()
      : r.gt ? turnFaces(r.faces, turns) : f?.faces ?? r.faces;
    const bounds = (f?.bounds ?? r.bounds) as Bounds | undefined;
    const full = !bounds || bounds.join() === "0,0,0,1,1,1";
    block = {
      name: ref.slice(0, ref.lastIndexOf("@")), meta: Number(ref.slice(ref.lastIndexOf("@") + 1)),
      display: r.display, shape: full ? "cube" : "box", ...(full ? {} : { bounds }),
      mod: r.key.slice(0, r.key.indexOf(":")), faces,
      alpha: r.cutout || !full ? "cutout" : "opaque", ...(r.light ? { light: r.light } : {}),
      tags: ["machine"], color: "#808080",
    };
    blockMemo.set(memoKey, block);
  }
  let tile = r.tile === undefined ? undefined : data.tiles[r.tile];
  if (tile && r.gt) {
    tile = tile.replace("mID:#", `mID:${r.key.slice(9)}`);
    // GregTech keeps the front in mFacing (and basic machines in mMainFacing too).
    const side = `${facing === "up" ? 1 : facing === "down" ? 0 : SIDE[facing]}`;
    tile = tile.replace(/mFacing:\d+s/, `mFacing:${side}s`).replace(/mMainFacing:\d+(?=[,}])/, `mMainFacing:${side}`);
  } else if (tile && f?.tile) tile = withTopLevel(tile, f.tile);
  return { block, ref, tile };
}

/** The block a machine places, facing north: for icons and the material list. */
export function machineCatalogBlock(cellKey: string): CatalogBlock | undefined {
  const key = cellKey.startsWith(`${GT_BLOCK}#`) ? `gregtech:${cellKey.slice(GT_BLOCK.length + 1)}` : cellKey;
  const r = rows.get(key);
  return r ? blockOf(r, "north").block : undefined;
}

/** Whether a machine takes GregTech paint (GregTech machines, hatches, buses...: their tile entity keeps mColor). */
export function paintable(key: string): boolean {
  const r = rows.get(key);
  return !!r?.gt && r.tile !== undefined && /mColor:/.test(data.tiles[r.tile]);
}

/** The cell a machine places with its front to `facing`: block, metadata and tile entity; GregTech ones painted with dye number `paint`. */
export function machineCell(key: string, facing: MachineFacing = "north", paint?: number): Cell | undefined {
  const r = rows.get(key);
  if (!r) return undefined;
  const placed = blockOf(r, facing);
  const { block, ref } = placed;
  let tile = placed.tile;
  const painted = paint !== undefined && tile !== undefined && /mColor:/.test(tile);
  if (painted) tile = paintTile(tile!, paint!);
  return { key: machineCellKey(key), block, meta: Number(ref.slice(ref.lastIndexOf("@") + 1)), ...(tile ? { tile } : {}), ...(painted ? { paint } : {}) };
}
