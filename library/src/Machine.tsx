// <Machine>: one single-block machine (any GregTech machine, hatch, bus,
// transformer, tank..., or another mod's tile-entity block) placed in a
// <Structure>, with its real faces for the way it faces and its tile entity
// data for the exported .schematic.
import { usePlaceBulk } from "./Structure";
import { findMachine, machineCell, machinesNamed, paintable } from "./machines";
import { GT_PAINTS, paintIndex, type Paint } from "./paint";
import type { MachineFacing } from "./machines";
import type { Vec3 } from "./model";

export interface MachineProps {
  /** Machine key ("gregtech:31", "IC2:blockMachine@1") or display name ("Basic Macerator"). */
  machine: string;
  /** Where it goes in the Structure. */
  at: Vec3;
  /** Direction its front faces. Default "north". GregTech machines also face "up" or "down" (a muffler on a roof). */
  facing?: MachineFacing;
  /** End of a straight run (inclusive): the same machine in every block from `at` to `to`. */
  to?: Vec3;
  /** GregTech paint (spray can) for GregTech machines, hatches and buses: "red", "light-blue"... (GT_PAINTS). Pipes and cables painted another colour will not connect to it. */
  paint?: Paint;
}

export function Machine({ machine, at, facing = "north", to, paint }: MachineProps) {
  const place = usePlaceBulk();
  const info = findMachine(machine);
  if (!info) {
    place.problem(`unknown machine "${machine}" (try searchMachines("${machine.split(/\s+/)[0]}"))`);
    return null;
  }
  const same = info.key === machine ? [] : machinesNamed(machine);
  if (same.length > 1) place.problem(`"${machine}" names ${same.length} machines (${same.slice(0, 4).map(m => m.key).join(", ")}${same.length > 4 ? "…" : ""}); using ${info.key}. Pass a key to pick another.`);
  if ((facing === "up" || facing === "down") && !info.key.startsWith("gregtech:")) place.problem(`${info.display} only turns to north, east, south or west; placed facing north`);
  let dye = paintIndex(paint);
  if (paint !== undefined && dye === undefined) place.problem(`${info.display}: paint "${paint}" is not one of ${GT_PAINTS.map(p => p.name).join(", ")} (left unpainted)`);
  if (dye !== undefined && !paintable(info.key)) { place.problem(`${info.display} takes no GregTech paint (only GregTech machines, hatches and buses do); left unpainted`); dye = undefined; }
  const cell = machineCell(info.key, facing, dye)!;
  const end = to ?? at;
  const cells: [Vec3, typeof cell][] = [];
  const [x0, x1] = [Math.min(at[0], end[0]), Math.max(at[0], end[0])];
  const [y0, y1] = [Math.min(at[1], end[1]), Math.max(at[1], end[1])];
  const [z0, z1] = [Math.min(at[2], end[2]), Math.max(at[2], end[2])];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) cells.push([[x, y, z], cell]);
  const [w, h, l] = place.size;
  const outside = cells.filter(([p]) => p[0] < 0 || p[1] < 0 || p[2] < 0 || p[0] >= w || p[1] >= h || p[2] >= l);
  if (outside.length) place.problem(`${info.display} at ${outside[0][0].join(", ")} is outside the Structure`);
  // Storage blocks (chests, drawers, tanks...) count as building; every other machine as a machine (Copy for game).
  place.place({ sig: `machine:${info.key}@${at}/${end}/${facing}/${dye ?? ""}`, cells: cells.filter(c => !outside.includes(c)), kind: info.storage ? "b" : "m" });
  return null;
}
