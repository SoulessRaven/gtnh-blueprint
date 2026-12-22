// The block catalog generated from a BlueprintDump of GTNH 2.9.2
// (scripts/build-catalog.mjs), plus the texture atlas it indexes into.
import catalogData from "./generated/catalog.json";
import atlasUrl from "./generated/atlas.webp";

export type Shape =
  | "cube" | "slab" | "stairs" | "pillar" | "pane" | "wall" | "fence" | "fencegate"
  | "door" | "trapdoor" | "carpet" | "torch" | "ladder" | "liquid"
  /** A single box of `bounds` (machines that are not a full block). */
  | "box"
  /** A GregTech pipe, cable or wire: drawn with arms toward its connections (src/pipes.ts). */
  | "pipe"
  /** An AE2 cable bus: its cable and parts are drawn from the cell (src/ae2.ts). */
  | "me"
  /** A Logistics Pipe: drawn from the cell (src/logistics.ts). */
  | "lp";

export interface CatalogBlock {
  /** Registry name, e.g. "minecraft:stonebrick". */
  name: string;
  /** Metadata of the item variant (direction bits are added on placement). */
  meta: number;
  display: string;
  shape: Shape;
  mod: string;
  /** Atlas tile per side: down, up, north, south, west, east. */
  faces: number[];
  /** Shape "box": [x0, y0, z0, x1, y1, z1] inside the block space. */
  bounds?: [number, number, number, number, number, number];
  upperFaces?: number[];
  alpha: "opaque" | "cutout" | "blend";
  tint?: string;
  /** Light level 1-15 it gives off; missing means none. Lapis Caelestis included (its light follows its colour). */
  light?: number;
  tags: string[];
  /** Average side colour, for swatches. */
  color: string;
  /** Spread of the side texture's brightness: 0 flat, ~0.1 typical stone, 0.3+ checkered. */
  contrast?: number;
  /** Earliest stage it can be made at: 0 Stone, 1 Steam, 2 LV, 3 MV ... 15 MAX (`STAGES`), from the pack's recipes. Absent: no recipe reaches it (loot, creative, or a recipe the dump does not cover). */
  stage?: number;
  /** Shape "pipe": its width (0..1 of a block) and the atlas tiles of a connected and an unconnected side. */
  pipe?: { thickness: number; open: number; closed: number; paintOpen?: number; paintClosed?: number };
}

/**
 * Progression stages, by index: what `stage` on blocks, machines and pipes
 * counts in. An item's stage is the cheapest way the pack's recipes make it:
 * the highest of its ingredients' stages and the machine its recipe needs.
 * Stone is by hand: a crafting table, a furnace, the brick Coke Oven, and no
 * other GregTech machine. Steam needs a GregTech machine that uses no
 * electricity: a steam machine (recipes up to 32 EU/t) or a primitive
 * multiblock such as the Bricked Blast Furnace. From LV on, an electric
 * machine of a tier runs recipes up to that tier's voltage; a multiblock up to
 * two 2 A hatches of a tier; the blast furnace also needs coils for its heat.
 * The quest book's "Tier 0 - Stone Age" and "Tier 0.5 - Steam" draw the same
 * line. Things found in the world (ores, logs, drops, AE2 presses) are Stone;
 * ores on other planets count too.
 */
export const STAGES = ["Stone", "Steam", "LV", "MV", "HV", "EV", "IV", "LuV", "ZPM", "UV", "UHV", "UEV", "UIV", "UMV", "UXV", "MAX"] as const;
export type Stage = (typeof STAGES)[number];
/** A stage's index from its name ("mv", "Stone", "Steam", "LuV"); -1 if unknown. */
export function stageIndex(name: string | number): number {
  if (typeof name === "number") return name >= 0 && name < STAGES.length ? name : -1;
  return STAGES.findIndex(s => s.toLowerCase() === String(name).trim().toLowerCase());
}

interface CatalogFile {
  tile: number;
  cols: number;
  rows: number;
  blocks: Record<string, CatalogBlock>;
  machines?: Record<string, CatalogBlock>;
  gt?: Record<string, number[]>;
}

const data = catalogData as unknown as CatalogFile;

export const ATLAS = { url: atlasUrl as string, tile: data.tile, cols: data.cols, rows: data.rows };
export const BLOCKS: Record<string, CatalogBlock> = data.blocks;
/** Blocks found only inside multiblock machines (tile entities, frames, machine glass...). Not in search or the palette. */
export const MACHINE_BLOCKS: Record<string, CatalogBlock> = data.machines ?? {};
/** GregTech machine faces by "mID/facing" (as recorded): six atlas tiles, down, up, north, south, west, east. */
export const GT_FACES: Record<string, number[]> = data.gt ?? {};

export const AIR = "minecraft:air";

/**
 * Normalise a block reference to a catalog key. Accepts "name@meta",
 * "name" (meta 0), and a bare vanilla id ("stonebrick" -> "minecraft:stonebrick@0").
 */
export function blockKey(ref: string): string {
  let r = ref.trim();
  if (r === "air" || r === AIR || r === AIR + "@0") return AIR;
  const at = r.lastIndexOf("@");
  let name = at < 0 ? r : r.slice(0, at);
  const meta = at < 0 ? "0" : r.slice(at + 1);
  if (!name.includes(":")) name = "minecraft:" + name;
  return `${name}@${meta}`;
}

export function lookup(ref: string): CatalogBlock | undefined {
  return BLOCKS[blockKey(ref)];
}

/** Catalog entries matching every given tag (and optional text), for pickers. */
export function search(opts: { tags?: string[]; text?: string; shape?: Shape; limit?: number } = {}) {
  const text = opts.text?.toLowerCase();
  const out: [string, CatalogBlock][] = [];
  for (const [key, b] of Object.entries(BLOCKS)) {
    if (opts.shape && b.shape !== opts.shape) continue;
    if (opts.tags && !opts.tags.every(t => b.tags.includes(t))) continue;
    if (text && !(b.display.toLowerCase().includes(text) || key.toLowerCase().includes(text))) continue;
    out.push([key, b]);
    if (opts.limit && out.length >= opts.limit) break;
  }
  return out;
}
