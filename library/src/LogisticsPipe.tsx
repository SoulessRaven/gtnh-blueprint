// <LogisticsPipe>: Logistics Pipes along a route (src/logistics.ts).
import { usePlaceBulk } from "./Structure";
import { lpCell, lpIndex } from "./logistics";
import { insideSize, routeBlocks } from "./route";
import type { Vec3 } from "./model";

export interface LogisticsPipeProps {
  /** The pipe: "Basic Logistics Pipe", "Request Logistics Pipe", "Provider Logistics Pipe Mk2", "Crafting Logistics Pipe Mk3", "Logistics Chassis Mk2", "Logistics Fluid Basic Pipe", "Unrouted Transport Pipe", "Logistics Request Table"... (LOGISTICS_PIPES lists them). Default "Basic Logistics Pipe". */
  pipe?: string;
  /** Corners of the route: each step to the next point is a straight line along one axis. */
  path?: Vec3[];
  /** A single block, or with `to` the start of a straight run. */
  at?: Vec3;
  /** End of a straight run from `at` (inclusive). */
  to?: Vec3;
}

/** Logistics Pipes along a route; place special pipes (provider, crafting, chassis...) on it afterwards with `at`. */
export function LogisticsPipe({ pipe = "Basic Logistics Pipe", path, at, to }: LogisticsPipeProps) {
  const place = usePlaceBulk();
  const i = lpIndex(pipe);
  if (i === undefined) { place.problem(`<LogisticsPipe>: unknown pipe "${pipe}" (LOGISTICS_PIPES lists them; e.g. "Basic Logistics Pipe", "Provider Logistics Pipe")`); return null; }
  const order = routeBlocks("<LogisticsPipe>", path, at, to);
  if (typeof order === "string") { place.problem(order); return null; }
  const inside = insideSize(place.size);
  const outside = order.filter(p => !inside(p));
  if (outside.length) place.problem(`<LogisticsPipe> at ${outside[0].join(", ")} is outside the Structure`);
  const cell = lpCell(i);
  place.place({ sig: `lp:${i}:${order.map(p => p.join()).join("|")}`, cells: order.filter(inside).map(p => [p, cell]) });
  return null;
}
