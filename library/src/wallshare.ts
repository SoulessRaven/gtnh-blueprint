// Wallsharing: two multiblocks built so they use the same blocks (a shared
// wall of casings, a shared hatch). The rules come from the mods' code, the
// GTNH quest book and the GTNH wiki (data/wallshare-research.md in the repo).
//
// - wallshareInfo(key): what one machine allows (MultiblockInfo.wallshare).
// - checkWallsharing(grid, bulks): run by every <Structure>; reports overlaps
//   that break a machine, hatches off their spots, and blocked clearances.
import { machineOfCell, type HatchRole } from "./machines";
import type { Bulk, Cell, Facing, Grid, Vec3 } from "./model";
// @ts-ignore - plain JS shared with the Node tools
import { WALLSHARE_RULES as RULES, wallshareRule } from "./core/wallshare-rules.js";

/**
 * - "yes": may overlap other machines wherever both want the same block (or a
 *   hatch spot both accept the hatch at).
 * - "no": may not overlap any other machine.
 * - "apart": may not overlap, and may not even touch another of the same kind
 *   (its blocks would join the neighbour's).
 */
export type ShareMode = "yes" | "no" | "apart";

/** Space outside the machine it needs. */
export type Clearance =
  /** Open sky above the controller (nothing but the machine's own blocks). */
  | "sky"
  /** The column below the block behind the controller, where the mining pipe goes down. */
  | "below";

export interface WallshareInfo {
  share: ShareMode;
  /** Its special rules in words (empty for most). */
  notes: string[];
  clearance: Clearance[];
}

/** The general rules, as the mods and the GTNH quest book state them. */
export const WALLSHARE_RULES: string[] = RULES as string[];

/** What a multiblock (by key) allows its neighbours. */
export function wallshareInfo(key: string): WallshareInfo {
  return wallshareRule(key) as WallshareInfo;
}

// ---- the check -------------------------------------------------------------

/** One placed multiblock, as the check sees it (Bulk.owner). */
export interface Owner {
  /** Unique per placement (the bulk's sig). */
  id: string;
  key: string;
  display: string;
  at: Vec3;
  facing: Facing;
  share: ShareMode;
  clearance: Clearance[];
  /** Hatch kinds each hint dot takes, as the hologram names them ("Input Bus", "Muffler Hatch"...). */
  dots: string[][];
}

/** Bulk.hints values besides a dot number (0-12). */
export const HINT_NONE = 255;
/** StructureLib's "Mandatory Air" hint. */
export const HINT_AIR = 13;
/** Any tier of the block (coils, glass...). */
export const HINT_TIERED = 200;

/** The roles a hologram's hatch name means (none for names it cannot match). */
function dotRoles(name: string): HatchRole[] {
  const s = name.toLowerCase();
  const out: HatchRole[] = [];
  if (/input/.test(s) && /hatch|steam hatch/.test(s)) out.push("input-hatch", "air-intake");
  if (/input/.test(s) && /bus/.test(s)) out.push("input-bus");
  if (/output/.test(s) && /hatch/.test(s)) out.push("output-hatch");
  if (/output/.test(s) && /bus/.test(s)) out.push("output-bus");
  if (s === "input bus/hatch") out.push("input-bus", "input-hatch", "air-intake");
  if (s === "output bus/hatch") out.push("output-bus", "output-hatch");
  if (/^steam hatch$/.test(s)) out.push("input-hatch");
  if (/energy hatch/.test(s)) out.push("energy", "energy-multi", "laser-target");
  if (/dynamo/.test(s)) out.push("dynamo", "laser-source");
  if (/maintenance/.test(s)) out.push("maintenance");
  if (/muffler/.test(s)) out.push("muffler", "muffler-advanced");
  if (/air intake/.test(s)) out.push("air-intake");
  return out;
}
/** Roles the check knows well enough to say "this spot does not take it". */
const CHECKED: Set<HatchRole> = new Set(["input-bus", "input-hatch", "output-bus", "output-hatch", "energy", "dynamo", "maintenance", "muffler", "muffler-advanced"]);

const FRONT: Record<string, Vec3> = { 0: [0, -1, 0], 1: [0, 1, 0], 2: [0, 0, -1], 3: [0, 0, 1], 4: [-1, 0, 0], 5: [1, 0, 0] };
const BACK: Record<Facing, Vec3> = { north: [0, 0, 1], south: [0, 0, -1], west: [1, 0, 0], east: [-1, 0, 0] };
const name = (c: Cell | undefined) => c ? c.block?.display ?? c.key : "air";

interface Claim { o: Owner; at: Vec3; cell?: Cell; hint: number }

/**
 * Wallsharing and clearance problems in a built grid: positions two machines
 * want differently, hatches on spots that do not take them, machines that
 * may not share, hatches that serve one controller, mufflers and air intakes
 * with something in front, machines that need sky or the ground below.
 */
export function checkWallsharing(g: Grid, bulks: Bulk[]): string[] {
  const owned = bulks.filter(b => b.owner);
  const [W, H, L] = g.size;
  const inside = (p: Vec3) => p[0] >= 0 && p[1] >= 0 && p[2] >= 0 && p[0] < W && p[1] < H && p[2] < L;
  const idx = (p: Vec3) => (p[1] * L + p[2]) * W + p[0];
  const claims = new Map<number, Claim | Claim[]>();
  const add = (c: Claim) => {
    if (!inside(c.at)) return;
    const i = idx(c.at), e = claims.get(i);
    if (!e) claims.set(i, c); else if (Array.isArray(e)) e.push(c); else claims.set(i, [e, c]);
  };
  for (const b of owned) {
    const o = b.owner!, hints = b.hints;
    b.cells.forEach(([at, cell], i) => add({ o, at, cell, hint: hints ? hints[i] : HINT_NONE }));
    for (const [at, hint] of b.reserve ?? []) add({ o, at, hint });
  }

  // Grouped so a wall of a hundred mismatches is one line.
  const groups = new Map<string, { head: string; n: number; first: string }>();
  const report = (group: string, head: string, detail: string) => {
    const e = groups.get(group);
    if (e) e.n++; else groups.set(group, { head, n: 1, first: detail });
  };
  const where = (o: Owner) => `${o.display} at [${o.at}]`;
  const hatchFits = (o: Owner, dot: number, role: HatchRole) => {
    const kinds = o.dots[dot];
    if (!kinds || !CHECKED.has(role)) return true;
    const roles = kinds.flatMap(dotRoles);
    return !roles.length || roles.includes(role);
  };

  for (const e of claims.values()) {
    const list = Array.isArray(e) ? e : [e];
    const final = g.get(list[0].at);
    const hatch = final ? machineOfCell(final.key) : undefined;
    const role = hatch?.hatch;
    for (const c of list) {
      const p = c.at.join(",");
      if (!c.cell) {
        if (c.hint === HINT_AIR) {
          if (final) report(`${c.o.id}|air`, `${where(c.o)} needs some spots empty (Mandatory Air)`, `[${p}] holds ${name(final)}`);
        } else if (final) {
          if (!role) report(`${c.o.id}|dot`, `${where(c.o)} has hatch spots taken by other blocks`, `[${p}] wants ${c.o.dots[c.hint]?.join(" / ") ?? "a hatch"}, holds ${name(final)}`);
          else if (!hatchFits(c.o, c.hint, role)) report(`${c.o.id}|kind`, `${where(c.o)} has hatches on spots that do not take them`, `[${p}] takes ${c.o.dots[c.hint].join(", ")}, not ${name(final)}`);
        }
        continue;
      }
      if (!final || final.key === c.cell.key) continue;
      if (role) {
        if (c.hint < HINT_AIR) { if (!hatchFits(c.o, c.hint, role)) report(`${c.o.id}|kind`, `${where(c.o)} has hatches on spots that do not take them`, `[${p}] takes ${c.o.dots[c.hint].join(", ")}, not ${name(final)}`); }
        else report(`${c.o.id}|nohatch`, `${where(c.o)} has hatches where it takes none`, `[${p}] wants ${name(c.cell)}, holds ${name(final)}`);
        continue;
      }
      if (c.hint === HINT_TIERED && final.key.split("@")[0] === c.cell.key.split("@")[0]) continue;
      report(`${c.o.id}|block`, `${where(c.o)} has blocks it does not accept`, `[${p}] wants ${name(c.cell)}${c.hint === HINT_TIERED ? " (any tier)" : ""}, holds ${name(final)}`);
    }
    if (list.length < 2) continue;
    const owners = [...new Map(list.map(c => [c.o.id, c.o])).values()];
    if (owners.length < 2) continue;
    for (const o of owners) {
      if (o.share === "yes") continue;
      const others = owners.filter(x => x !== o).map(x => x.display).join(", ");
      report(`${o.id}|noshare`, `${where(o)} may not share blocks with another machine (${others})`, `shared at [${list[0].at}]`);
    }
    if (hatch?.sole && final) report(`sole|${list[0].at}`, `${name(final)} at [${list[0].at}] serves one controller only, but ${owners.map(where).join(" and ")} share it: the one that forms last takes it`, "");
  }

  // Machines that may not touch another of their kind.
  for (const b of owned) {
    const o = b.owner!;
    if (o.share !== "apart") continue;
    for (const [at] of b.cells) {
      for (const d of Object.values(FRONT)) {
        const n: Vec3 = [at[0] + d[0], at[1] + d[1], at[2] + d[2]];
        if (!inside(n)) continue;
        const e = claims.get(idx(n));
        const other = (Array.isArray(e) ? e : e ? [e] : []).find(c => c.o.id !== o.id && c.o.key === o.key);
        if (other) report(`${o.id}|apart|${other.o.id}`, `${where(o)} touches another ${o.display} (at [${other.o.at}]): their blocks would join; keep a gap`, `at [${n}]`);
      }
    }
  }

  // Air in front of mufflers and air intakes.
  for (const [at, c] of g.placed()) {
    const m = c.tile ? machineOfCell(c.key) : undefined;
    const role = m?.hatch;
    if (role !== "muffler" && role !== "muffler-advanced" && role !== "air-intake") continue;
    const side = /mFacing:(\d)s/.exec(c.tile!)?.[1];
    const d = side && FRONT[side];
    if (!d) continue;
    for (let k = 1; k <= (role === "muffler-advanced" ? 3 : 1); k++) {
      const f: Vec3 = [at[0] + d[0] * k, at[1] + d[1] * k, at[2] + d[2] * k];
      if (!inside(f)) break;
      const b = g.get(f);
      if (b) { report(`front|${at}`, `${m!.display} at [${at}] needs air in front of it (${role === "muffler-advanced" ? "3 blocks" : "1 block"}); pipes and wires count as blocks`, `[${f}] holds ${name(b)}`); break; }
    }
  }

  // Sky above, ground below.
  for (const b of owned) {
    const o = b.owner!;
    if (!o.clearance.length) continue;
    // The controller: the GregTech machine cell with the machine's own id.
    const id = o.key.startsWith("gregtech:") ? `#${o.key.slice(9)}` : undefined;
    const ctrl = id && b.cells.find(([, cell]) => cell.key.startsWith("gregtech:gt.blockmachines@") && cell.key.endsWith(id))?.[0];
    if (!ctrl) continue;
    const own = new Set(b.cells.map(([p]) => p.join()));
    if (o.clearance.includes("sky")) {
      for (let y = ctrl[1] + 1; y < H; y++) {
        const p: Vec3 = [ctrl[0], y, ctrl[2]];
        const cell = g.get(p);
        if (cell && !own.has(p.join())) { report(`${o.id}|sky`, `${where(o)} needs open sky above its controller`, `[${p}] holds ${name(cell)}`); break; }
      }
    }
    if (o.clearance.includes("below")) {
      const bk = BACK[o.facing];
      for (let y = ctrl[1] - 1; y >= 0; y--) {
        const p: Vec3 = [ctrl[0] + bk[0], y, ctrl[2] + bk[2]];
        const cell = g.get(p);
        if (cell && !own.has(p.join())) { report(`${o.id}|below`, `${where(o)} drills down from the block behind its controller; the column below must be free`, `[${p}] holds ${name(cell)}`); break; }
      }
    }
  }

  return [...groups.values()].map(({ head, n, first }) =>
    first ? `${head}: ${first}${n > 1 ? ` (and ${n - 1} more)` : ""}` : head);
}
