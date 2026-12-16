// <Multiblock>: a whole GTNH multiblock machine, block for block, placed in a
// <Structure>. Its data loads on first use (multiblocks.ts).
import { usePlaceBulk } from "./Structure";
import { besideMultiblock, builtMultiblockCells, findMultiblock, loadedMultiblock, loadMultiblock, multiblockCells, multiblockDots, multiblockLoadError, multiblockSource, multiblocksNamed, pickVariant, whenRegistered, type MultiblockInfo } from "./multiblocks";
import type { Side } from "./pipes";
import type { Bulk, Facing, Vec3 } from "./model";
import type { Owner } from "./wallshare";

/** More blocks than this would run a browser tab out of memory (only the First Generation Planetary Engine's full size has more). */
const MAX_BLOCKS = 1_000_000;

export interface MultiblockProps {
  /** Machine key ("gregtech:1000") or display name ("Electric Blast Furnace"). */
  machine: string;
  /** Low north-west corner of the machine's box, after turning to `facing`. */
  at: Vec3;
  /** Direction the controller's front faces. Default "north" (as recorded). */
  facing?: Facing;
  /** Variant index (see the machine's list). */
  variant?: number;
  /** Pick the variant with this [width, height, length], as built facing north. */
  size?: Vec3;
  /** Pick the variant an in-game setting builds, e.g. "height 7", "coil 3", "stack 5". */
  setting?: string;
  /**
   * Built machines only (MULTIBLOCKS entries with `builder`, e.g. the smeltery
   * or Railcraft tanks): their options, e.g. { tanks: 2, nether: true }. Their
   * `size` is any size the mod accepts, not a recorded variant.
   */
  options?: Record<string, unknown>;
}

function ownerOf(info: MultiblockInfo, sig: string, at: Vec3, facing: Facing, dots: string[][]): Owner {
  return { id: sig, key: info.key, display: info.display, at, facing, share: info.wallshare.share, clearance: info.wallshare.clearance, dots };
}

/** Keep only the cells inside the Structure (and their hints with them). */
function clip(bulk: Bulk, s: Vec3): Bulk {
  const ok = (p: Vec3) => p.every((v, a) => v >= 0 && v < s[a]);
  const keep = bulk.cells.map(([p]) => ok(p));
  return {
    ...bulk,
    cells: bulk.cells.filter((_, i) => keep[i]),
    ...(bulk.hints ? { hints: bulk.hints.filter((_, i) => keep[i]) } : {}),
    ...(bulk.reserve ? { reserve: bulk.reserve.filter(([p]) => ok(p)) } : {}),
  };
}

/**
 * A multiblock machine as StructureLib builds it in game (casings, coils,
 * glass and the controller; hatch spots hold the default casing). Variants
 * cover every size and tier the machine's hologram offers.
 */
export function Multiblock({ machine, at, facing = "north", variant, size, setting, options }: MultiblockProps) {
  const place = usePlaceBulk();
  const info = findMultiblock(machine);
  if (!info) {
    place.problem(`unknown multiblock "${machine}"`);
    return null;
  }
  const same = info.key === machine ? [] : multiblocksNamed(machine);
  if (same.length > 1) place.problem(`"${machine}" names ${same.length} machines (${same.map(m => m.key).join(", ")}); using ${info.key}. Pass a key to pick another.`);
  if (info.builder) {
    if (variant !== undefined || setting !== undefined) place.problem(`${info.display} is built at any size: use size (${info.builder.sizes}) and options, not variant or setting`);
    const known = new Set(info.builder.options.map(o => o.name));
    for (const k of Object.keys(options ?? {})) if (!known.has(k)) place.problem(`${info.display} has no option "${k}"; options: ${[...known].join(", ") || "none"}`);
    const built = builtMultiblockCells(info.key, size, options ?? {}, facing, at);
    for (const p of built.problems) place.problem(p);
    const s = place.size;
    const fits = at.every((v, a) => v >= 0 && v + built.size[a] <= s[a]);
    if (!fits) place.problem(`${info.display} (${built.size.join("×")} at [${at}]) does not fit in the ${s.join("×")} structure; the part outside is cut off`);
    const sig = `${info.key}@${at}/${facing}/${JSON.stringify(size ?? null)}/${JSON.stringify(options ?? {})}`;
    const bulk: Bulk = { sig, cells: built.cells, kind: "m", owner: ownerOf(info, sig, at, facing, []) };
    place.place(fits ? bulk : clip(bulk, s));
    return null;
  }
  const file = loadedMultiblock(info.key);
  if (!file) {
    const err = multiblockLoadError(info.key);
    if (err) place.problem(`could not load ${info.display}: ${err}`);
    else if (multiblockSource()) place.wait(info.display, loadMultiblock(info.key));
    else {
      place.problem(`${info.display}: its blocks are not loaded. Pass the JSON of multiblocks/${info.file} to GtnhBlueprint.registerMultiblock(...) before rendering, or call setMultiblockSource(url) where those files can be fetched.`);
      place.redrawWhen(whenRegistered(info.key));
    }
    return null;
  }
  const { index, problem } = pickVariant(info, { variant, size, setting });
  if (problem) place.problem(problem);
  if (index < 0) return null;
  const count = info.variants[index].blocks;
  if (count > MAX_BLOCKS) {
    place.problem(`${info.display} variant ${index} has ${count.toLocaleString("en")} blocks, too many to draw here (limit ${MAX_BLOCKS.toLocaleString("en")})`);
    return null;
  }
  const { cells, size: turned, hints, reserve } = multiblockCells(file, index, facing, at);
  const s = place.size;
  const fits = at.every((v, a) => v >= 0 && v + turned[a] <= s[a]);
  if (!fits) place.problem(`${info.display} (${turned.join("×")} at [${at}]) does not fit in the ${s.join("×")} structure; the part outside is cut off`);
  const sig = `${info.key}#${index}@${at}/${facing}`;
  const bulk: Bulk = { sig, cells, hints, reserve, kind: "m", owner: ownerOf(info, sig, at, facing, multiblockDots(file)) };
  place.place(fits ? bulk : clip(bulk, s));
  return null;
}

export interface MultiblockRowProps extends MultiblockProps {
  /** How many machines. */
  count: number;
  /** Which way the row runs from the first machine. Default "east". */
  along?: Side;
  /** Neighbours share their touching wall (one block overlaps). Default true. */
  share?: boolean;
  /** Without `share`: blocks between neighbours (0, the default, has them touch). */
  gap?: number;
}

/**
 * A row of one machine, by default wallshared with each neighbour.
 * Each shares its wall with the one before; the Structure reports any spot
 * where the two walls want different blocks, and machines that may not share.
 */
export function MultiblockRow({ count, along = "east", share = true, gap = 0, ...first }: MultiblockRowProps) {
  const out = [];
  let at = first.at;
  for (let i = 0; i < count; i++) {
    out.push(<Multiblock key={i} {...first} at={at} />);
    at = besideMultiblock({ ...first, at }, along, {}, { share, gap });
  }
  return <>{out}</>;
}
