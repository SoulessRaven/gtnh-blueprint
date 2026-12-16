// <MECable> and <MEPart>: Applied Energistics 2 cables and the parts on them
// (buses, terminals, panels, interfaces, planes, P2P tunnels, level emitters,
// and AE2 Fluid Crafting's fluid buses, dual interface and level terminal).
// Both place the same block, AE2's cable bus: a part placed where a cable runs
// goes on that cable (src/ae2.ts). Cables join by themselves, as in game.
import { usePlaceBulk } from "./Structure";
import { findMEPart, meCableIndex, meCell, meColorIndex, mePartIndex, ME_CABLES, ME_COLORS, type MEColor, type MECableType } from "./ae2";
import { SIDES, type Side } from "./pipes";
import type { Vec3 } from "./model";
import { insideSize, routeBlocks } from "./route";

export interface MECableProps {
  /** Corners of the route: each step to the next point is a straight line along one axis. */
  path?: Vec3[];
  /** A single block, or with `to` the start of a straight run. */
  at?: Vec3;
  /** End of a straight run from `at` (inclusive). */
  to?: Vec3;
  /** Default "covered". "glass", "covered", "smart" carry 8 channels; "dense-smart" and "dense-covered" 32. */
  type?: MECableType;
  /** Default "fluix" (joins every colour). A coloured cable joins only its own colour and Fluix, which keeps two networks apart side by side. */
  color?: MEColor;
  /** Parts on the blocks of this run, by side: { up: "ME Terminal" } on a single block; on a run, every block gets them (a row of import buses under machines). */
  parts?: Partial<Record<Side, string>>;
}

export interface MEPartProps {
  /** The block the part sits in (on a cable there, or alone). */
  at: Vec3;
  /** The side of that block it faces: "north", "up"... (a terminal on the north side faces north, read from the north). */
  side: Side;
  /** The part: "ME Terminal", "ME Import Bus", "ME Interface", "ME Dual Interface", "ME Fluid Storage Bus", "P2P Tunnel - ME"... (ME_PARTS lists them all). */
  part: string;
}

const key = (p: Vec3) => p.join(",");

/** An AE2 cable along a route (and parts on it). */
export function MECable({ path, at, to, type, color, parts }: MECableProps) {
  const place = usePlaceBulk();
  const t = meCableIndex(type), c = meColorIndex(color);
  if (t === undefined) { place.problem(`<MECable>: type "${type}" is not one of ${ME_CABLES.map(x => x.type).join(", ")}`); return null; }
  if (c === undefined) { place.problem(`<MECable>: color "${color}" is not one of ${ME_COLORS.join(", ")}`); return null; }
  const order = routeBlocks("<MECable>", path, at, to);
  if (typeof order === "string") { place.problem(order); return null; }
  const sideParts = partsBySide(parts, "<MECable>", place.problem);
  const cells = order.map(p => [p, meCell({ cable: [t, c], parts: sideParts })] as [Vec3, ReturnType<typeof meCell>]);
  const inside = insideSize(place.size);
  const outside = cells.filter(([p]) => !inside(p));
  if (outside.length) place.problem(`<MECable> at ${outside[0][0].join(", ")} is outside the Structure`);
  place.place({ sig: `me:${t}:${c}:${order.map(key).join("|")}:${sideParts.join(",")}`, cells: cells.filter(([p]) => inside(p)) });
  return null;
}

/** An AE2 part on one side of a block: on the cable there, or on its own. */
export function MEPart({ at, side, part }: MEPartProps) {
  const place = usePlaceBulk();
  const sideParts = partsBySide({ [side]: part }, "<MEPart>", place.problem);
  if (sideParts.every(p => p === null)) return null;
  place.place({ sig: `mepart:${key(at)}:${sideParts.join(",")}`, cells: [[at, meCell({ parts: sideParts })]] });
  return null;
}

function partsBySide(parts: Partial<Record<Side, string>> | undefined, tag: string, problem: (m: string) => void): (number | null)[] {
  const out: (number | null)[] = [null, null, null, null, null, null];
  for (const [side, name] of Object.entries(parts ?? {})) {
    const d = SIDES.indexOf(side as Side);
    if (d < 0) { problem(`${tag}: side "${side}" is not one of ${SIDES.join(", ")}`); continue; }
    const i = name ? mePartIndex(name) : undefined;
    if (i === undefined) { problem(`${tag}: unknown part "${name}" (ME_PARTS lists them; e.g. "ME Terminal", "ME Import Bus")`); continue; }
    out[d] = i;
  }
  return out;
}

export { findMEPart };
