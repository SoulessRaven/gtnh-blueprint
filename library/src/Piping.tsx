// <Cable> and <Pipe>: GregTech cables, wires, fluid and item pipes (and
// TecTech laser pipes and optical fiber, beamline beam pipes, nanochip
// vacuum conveyors) laid along a route of straight runs in a <Structure>.
// They are drawn and exported the way GregTech stores them: each block
// connects along the route, its two ends connect into whatever is there, and
// the connections go into each pipe's tile entity (src/pipes.ts).
import { usePlaceBulk } from "./Structure";
import { CABLE_KINDS, findPipe, pipeCell, sideBits, sideTowards, SIDE_OPPOSITE, type PipeInfo, type Side } from "./pipes";
import type { Cell, Vec3 } from "./model";
import { GT_PAINTS, paintIndex, type Paint } from "./paint";

interface RunProps {
  /** Corners of the route: each step to the next point is a straight line along one axis. */
  path?: Vec3[];
  /** A single block, or with `to` the start of a straight run. */
  at?: Vec3;
  /** End of a straight run from `at` (inclusive). */
  to?: Vec3;
  /** Connect each end of the route into the block beyond it, in the direction the route runs (a machine, a hatch, another run). Default true. */
  ends?: boolean;
  /** Sides every block of the route also connects on, when something is there: a run under a row of machines with ["up"] feeds them all; a single block lists its sides here. */
  connect?: Side[];
  /** GregTech paint (spray can): "red", "light-blue"... (GT_PAINTS). A painted run does not connect to a painted pipe, machine or hatch of another colour; unpainted ones still join it. */
  paint?: Paint;
}

export interface CableProps extends RunProps {
  /** Cable, wire or optical fiber, by key ("gregtech:1246") or display name ("1x Tin Cable", "4x Copper Wire", "Optical Fiber Cable"). */
  cable: string;
}

export interface PipeProps extends RunProps {
  /** Fluid or item pipe (or laser vacuum pipe, beam pipe, vacuum conveyor pipe) by key ("gregtech:5101") or display name ("Small Bronze Fluid Pipe", "Tin Item Pipe"). */
  pipe: string;
}

const key = (p: Vec3) => p.join(",");

function PipeRun({ name, what, props }: { name: string; what: "cable" | "pipe"; props: RunProps }) {
  const place = usePlaceBulk();
  const info: PipeInfo | undefined = findPipe(name);
  const tag = what === "cable" ? "<Cable>" : "<Pipe>";
  if (!info) {
    place.problem(`${tag}: unknown ${what} "${name}" (try searchPipes("${name.split(/\s+/).slice(-2).join(" ")}"))`);
    return null;
  }
  const isCable = CABLE_KINDS.includes(info.kind);
  if (isCable !== (what === "cable")) place.problem(`${tag}: ${info.display} is a ${info.kind} ${isCable ? "cable" : "pipe"}; <${isCable ? "Cable" : "Pipe"}> is the component for it (placed anyway)`);

  const points = props.path ?? (props.at ? (props.to ? [props.at, props.to] : [props.at]) : []);
  if (!points.length) {
    place.problem(`${tag} ${info.display}: give path, or at (and to)`);
    return null;
  }
  // Every block of the route in order, and which sides each joins.
  const order: Vec3[] = [];
  const links = new Map<string, number>();
  const add = (p: Vec3) => { if (!links.has(key(p))) { links.set(key(p), 0); order.push(p); } };
  const link = (p: Vec3, side: number) => links.set(key(p), (links.get(key(p)) ?? 0) | (1 << side));
  add(points[0]);
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const diff = [0, 1, 2].filter(k => a[k] !== b[k]);
    if (diff.length > 1) {
      place.problem(`${tag} ${info.display}: the route from ${a.join(", ")} to ${b.join(", ")} is not a straight line along one axis; add a corner point`);
      return null;
    }
    if (!diff.length) continue;
    const k = diff[0], step = Math.sign(b[k] - a[k]);
    let cur = a;
    while (cur[k] !== b[k]) {
      const next = cur.slice() as Vec3;
      next[k] += step;
      const s = sideTowards(cur, next);
      link(cur, s);
      add(next);
      link(next, SIDE_OPPOSITE[s]);
      cur = next;
    }
  }
  if (props.ends !== false && order.length > 1) {
    const out = (end: Vec3, inner: Vec3) => link(end, sideTowards(inner, end));
    out(order[0], order[1]);
    out(order[order.length - 1], order[order.length - 2]);
  }
  const extra = sideBits(props.connect);
  const paint = paintIndex(props.paint);
  if (props.paint !== undefined && paint === undefined) place.problem(`${tag} ${info.display}: paint "${props.paint}" is not one of ${GT_PAINTS.map(p => p.name).join(", ")} (left unpainted)`);
  const cells: [Vec3, Cell][] = order.map(p => [p, pipeCell(info.key, (links.get(key(p)) ?? 0) | extra, paint)!]);
  const [w, h, l] = place.size;
  const inside = ([p]: [Vec3, Cell]) => p[0] >= 0 && p[1] >= 0 && p[2] >= 0 && p[0] < w && p[1] < h && p[2] < l;
  const outside = cells.filter(c => !inside(c));
  if (outside.length) place.problem(`${info.display} at ${outside[0][0].join(", ")} is outside the Structure`);
  place.place({ sig: `pipe:${info.key}:${points.map(key).join("|")}:${props.ends !== false}:${extra}:${paint ?? ""}`, cells: cells.filter(inside), kind: isCable ? "c" : "p" });
  return null;
}
/** A GregTech cable, wire or optical fiber along a route. Wires and cables connect to each other, and optical fiber only to optical fiber. */
export function Cable({ cable, ...props }: CableProps) {
  return <PipeRun name={cable} what="cable" props={props} />;
}

/** A GregTech fluid or item pipe (or laser vacuum pipe, beam pipe, vacuum conveyor pipe) along a route. Each connects only to pipes of its own kind. */
export function Pipe({ pipe, ...props }: PipeProps) {
  return <PipeRun name={pipe} what="pipe" props={props} />;
}
