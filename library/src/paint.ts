// GregTech paint: the 16 spray-can colours (gregtech.api.enums.Dyes) that
// GregTech machines, hatches, buses, pipes, cables and wires can be painted.
//
// In game the colour is saved in the block's tile entity (mColor: the dye
// number + 1, 0 unpainted). A painted pipe or cable does not connect to a
// painted GregTech block of another colour (MetaPipeEntity.connectableColor);
// anything unpainted, on either side, still connects. So paint colour-codes
// runs that must stay apart: two red and blue cables side by side, a red
// pipe that only feeds the red hatch.

/** A GregTech paint colour, by its dye name. */
export type Paint =
  | "black" | "red" | "green" | "brown" | "blue" | "purple" | "cyan" | "light-gray"
  | "gray" | "pink" | "lime" | "yellow" | "light-blue" | "magenta" | "orange" | "white";

/** The 16 paints in dye order (index = GregTech's colour number), with the colour GregTech tints with. */
export const GT_PAINTS: { name: Paint; display: string; color: string }[] = [
  ["black", "Black", "#202020"], ["red", "Red", "#ff0000"], ["green", "Green", "#00ff00"], ["brown", "Brown", "#604000"],
  ["blue", "Blue", "#0020ff"], ["purple", "Purple", "#800080"], ["cyan", "Cyan", "#00ffff"], ["light-gray", "Light Gray", "#c0c0c0"],
  ["gray", "Gray", "#808080"], ["pink", "Pink", "#ffc0c0"], ["lime", "Lime", "#80ff80"], ["yellow", "Yellow", "#ffff00"],
  ["light-blue", "Light Blue", "#6080ff"], ["magenta", "Magenta", "#ff00ff"], ["orange", "Orange", "#ff8000"], ["white", "White", "#ffffff"],
].map(([name, display, color]) => ({ name: name as Paint, display, color }));

const squash = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const byName = new Map(GT_PAINTS.map((p, i) => [squash(p.name), i]));

/** The dye number (0..15) of a paint name ("light-blue", "Light Blue", "lightBlue"), or undefined. */
export function paintIndex(paint: string | undefined): number | undefined {
  return paint === undefined ? undefined : byName.get(squash(paint));
}

/** The paint on a cell: its `paint`, or the mColor in its tile entity (multiblock data); -1 unpainted. */
export function paintOf(cell: { paint?: number; tile?: string }): number {
  if (cell.paint !== undefined) return cell.paint;
  const m = cell.tile ? /mColor:(\d+)b/.exec(cell.tile) : null;
  return m && +m[1] > 0 ? +m[1] - 1 : -1;
}

/** Whether a pipe painted `a` and a GregTech neighbour painted `b` connect (-1: unpainted). */
export function paintsConnect(a: number, b: number): boolean {
  return a < 0 || b < 0 || a === b;
}

/** A GregTech tile entity's text with its paint set. */
export function paintTile(tile: string, paint: number): string {
  return tile.replace(/mColor:-?\d+b/, `mColor:${paint + 1}b`);
}
