// ME networks in a design: which blocks and parts form each network, whether it has a controller
// and power, and which devices get a channel. Follows GTNH's AE2 (rv3-beta-1104-GTNH), read with
// javap:
//  - appeng.me.pathfinding.PathingCalculation: from every controller face (32 channels each), a
//    breadth-first search in three queues: DENSE_CAPACITY nodes (dense cable, controllers'
//    neighbours that are dense, quantum bridges...) first, then PREFERRED (normal cable, toggle
//    buses), then everything else; a node's queue is the higher of its parent's and its own, so a
//    route never climbs back to dense cable after leaving it. Each REQUIRE_CHANNEL node, as it is
//    reached, takes a channel along its search path if every node on the path has room (8, or 32
//    for DENSE_CAPACITY) and so does the controller face; a MULTIBLOCK (crafting CPU, spatial
//    pylons) takes one channel for all its blocks.
//  - appeng.me.pathfinding.AdHocChannelUpdater: no controller, more than 8 channel devices: none
//    gets a channel.
//  - PathGridCache: two controller structures, or one over 7 blocks: CONTROLLER_CONFLICT, no
//    channels at all.
// Which blocks are network nodes, need a channel or carry 32 comes from each tile's class chain
// (GridFlags in setFlags; DualityInterface for interfaces). Not modelled: P2P tunnel links,
// quantum bridges and wireless connectors (links the schematic cannot hold), interfaces turned
// with a wrench, and channels the connection between two nodes limits.
import type { Cell, Grid, Vec3 } from "./model";
import { machineOfCell } from "./machines";
import { ME_CABLES, ME_PARTS, meConnections } from "./ae2";

type BlockKind = { channel?: true; dense?: true; controller?: true; multi?: "crafting" | "pylon" | "quantum"; power?: true };
/** Network blocks by key without its meta. Absent: not on an ME network (inscriber, cell workbench, condenser...). */
const BLOCKS: Record<string, BlockKind> = {};
const add = (mod: string, names: string[], kind: BlockKind) => { for (const n of names) BLOCKS[`${mod}:${n}`] = kind; };
add("appliedenergistics2", ["tile.BlockController", "tile.BlockCreativeEnergyController"], { controller: true, dense: true, power: true });
add("appliedenergistics2", ["tile.BlockDrive", "tile.BlockChest", "tile.BlockInterface", "tile.BlockIOPort", "tile.BlockSecurity",
  "tile.BlockSpatialIOPort", "tile.BlockWireless", "tile.BlockPatternOptimizationMatrix", "tile.BlockStorageReshuffle",
  "tile.BlockSuperMEReplenisher"], { channel: true });
add("appliedenergistics2", ["tile.BlockSpatialLinkChamber"], { channel: true, dense: true });
add("appliedenergistics2", ["tile.BlockSpatialPylon"], { channel: true, multi: "pylon" });
add("appliedenergistics2", ["tile.BlockCraftingUnit", "tile.BlockAdvancedCraftingUnit", "tile.BlockCraftingStorage",
  "tile.BlockAdvancedCraftingStorage", "tile.BlockSingularityCraftingStorage", "tile.BlockCraftingMonitor"], { channel: true, multi: "crafting" });
add("appliedenergistics2", ["tile.BlockQuantumLinkChamber", "tile.BlockQuantumRing"], { dense: true, multi: "quantum" });
add("appliedenergistics2", ["tile.BlockSpatialNetworkRelay", "tile.BlockWirelessConnector", "tile.BlockWirelessHub"], { dense: true });
add("appliedenergistics2", ["tile.BlockEnergyAcceptor", "tile.BlockVibrationChamber", "tile.BlockCreativeEnergyCell"], { power: true });
add("appliedenergistics2", ["tile.BlockEnergyCell", "tile.BlockDenseEnergyCell", "tile.BlockCharger", "tile.BlockInscriber",
  "tile.BlockAdvancedInscriber", "tile.BlockMolecularAssembler", "tile.BlockQuartzGrowthAccelerator", "tile.BlockCrystalGrowthChamber"], {});
add("ae2fc", ["fluid_interface", "fluid_buffer", "fluid_auto_filler", "level_maintainer", "fluid_packet_decoder", "super_stock_replenisher"], { channel: true });
add("ae2thing", ["essentia_discretizer", "ex_io_port", "fluid_packet_encoder", "infusion_interface"], { channel: true });
add("ae2thing", ["wireless_distributor"], { dense: true });
add("ae2thing_ab", ["fluix_mana_pool"], { channel: true });
add("thaumicenergistics", ["thaumicenergistics.block.essentia.provider", "thaumicenergistics.block.infusion.provider",
  "thaumicenergistics.block.advanced.infusion.provider", "thaumicenergistics.block.arcane.assembler"], { channel: true });
add("thaumicenergistics", ["thaumicenergistics.block.essentia.vibration.chamber"], { power: true });

const baseKey = (key: string) => key.replace(/@\d+$/, "");
/** The network kind of a placed block: an AE block, or a GregTech ME hatch or bus (front only; the Crafting Input Proxy takes no channel). */
export function meBlockKind(cell: Cell): (BlockKind & { front?: number }) | undefined {
  if (cell.me) return undefined;
  const k = BLOCKS[baseKey(cell.key)];
  if (k) return k;
  const info = machineOfCell(cell.key);
  if (info && info.mod === "gregtech" && /\(ME\)|\bME\b/.test(info.display)) {
    const m = cell.tile ? /mFacing:(\d+)/.exec(cell.tile) : null;
    return { ...(/Proxy/.test(info.display) ? {} : { channel: true as const }), front: m ? Number(m[1]) : undefined };
  }
  return undefined;
}

const STEP: Vec3[] = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
const OPPOSITE = [1, 0, 3, 2, 5, 4];
// Parts that need no channel: cable anchor, quartz fiber, toggle buses (by their shape).
const NO_CHANNEL_SHAPES = new Set(["anchor", "fiber", "toggle"]);

interface Node {
  at: Vec3; name: string; cls: 0 | 1 | 2; cap: number; channel: boolean;
  controller?: boolean; multi?: string; power?: boolean; fiber?: boolean;
  links: number[];
}

export interface MENetwork {
  /** A block of the network, to find it by. */
  at: Vec3;
  /** Blocks and parts on it. */
  nodes: number;
  controller: boolean;
  /** Channel devices (a crafting CPU counts once). */
  devices: number;
  /** Devices that get a channel. */
  online: number;
  /** Devices left without a channel, with where they are. */
  offline: { name: string; at: Vec3 }[];
  /** Something feeds it power: an acceptor, a controller, a vibration chamber or a Quartz Fiber to another network. */
  powered: boolean;
  problems: string[];
}

/** Every ME network in a grid, with its channel use. */
export function meNetworks(grid: Grid): MENetwork[] {
  const nodes: Node[] = [];
  const blockAt = new Map<string, number>(), cableAt = new Map<string, number>();
  const pos = (p: Vec3) => p.join(",");
  const link = (a: number, b: number) => { if (!nodes[a].links.includes(b)) { nodes[a].links.push(b); nodes[b].links.push(a); } };

  for (const [at, cell] of grid.entries()) {
    if (cell.me) {
      const s = cell.me;
      let cable = -1;
      if (s.cable) {
        const info = ME_CABLES[s.cable[0]];
        cable = nodes.push({ at, name: info.display, cls: info.channels > 8 ? 0 : 1, cap: info.channels, channel: false, links: [] }) - 1;
        cableAt.set(pos(at), cable);
      }
      s.parts.forEach((p, side) => {
        if (p === null || p === undefined) return;
        const part = ME_PARTS[p];
        const n = nodes.push({ at, name: `${part.display} (${["down", "up", "north", "south", "west", "east"][side]})`, cls: 2, cap: 8,
          channel: !NO_CHANNEL_SHAPES.has(part.shape), fiber: part.shape === "fiber", links: [] }) - 1;
        if (cable >= 0) link(n, cable);
      });
      continue;
    }
    const k = meBlockKind(cell);
    if (!k) continue;
    const info = machineOfCell(cell.key);
    const n = nodes.push({ at, name: info?.display ?? cell.key, cls: k.dense ? 0 : 2, cap: k.dense ? 32 : 8, channel: !!k.channel,
      controller: k.controller, multi: k.multi, power: k.power, links: [] }) - 1;
    blockAt.set(pos(at), n);
  }
  const frontOf = (n: Node) => { const c = grid.get(n.at); const k = c && meBlockKind(c); return k?.front; };
  // Cable to whatever its cable runs out to; blocks to touching blocks (GregTech ME hatches on their front only).
  for (const ci of cableAt.values()) {
    const at = nodes[ci].at, bits = meConnections(grid, at, grid.get(at)!);
    for (let d = 0; d < 6; d++) {
      if (!(bits & (1 << d))) continue;
      const q = pos([at[0] + STEP[d][0], at[1] + STEP[d][1], at[2] + STEP[d][2]]);
      const o = cableAt.get(q) ?? blockAt.get(q);
      if (o !== undefined) link(ci, o);
    }
  }
  for (const bi of blockAt.values()) {
    const a = nodes[bi];
    for (let d = 0; d < 6; d++) {
      const o = blockAt.get(pos([a.at[0] + STEP[d][0], a.at[1] + STEP[d][1], a.at[2] + STEP[d][2]]));
      if (o === undefined) continue;
      const fa = frontOf(a), fb = frontOf(nodes[o]);
      if ((fa === undefined || fa === d) && (fb === undefined || fb === OPPOSITE[d])) link(bi, o);
    }
  }

  // Networks: connected nodes.
  const net = new Array<number>(nodes.length).fill(-1);
  const groups: number[][] = [];
  nodes.forEach((_, i) => {
    if (net[i] >= 0) return;
    const g: number[] = [], stack = [i];
    net[i] = groups.length;
    while (stack.length) { const n = stack.pop()!; g.push(n); for (const m of nodes[n].links) if (net[m] < 0) { net[m] = groups.length; stack.push(m); } }
    groups.push(g);
  });

  // Multiblocks (touching blocks of one kind) take one channel.
  const multiOf = new Map<number, number>();
  {
    let id = 0;
    nodes.forEach((n, i) => {
      if (!n.multi || multiOf.has(i)) return;
      const stack = [i]; multiOf.set(i, id);
      while (stack.length) {
        const c = stack.pop()!;
        for (const m of nodes[c].links) if (nodes[m].multi === n.multi && !multiOf.has(m)) { multiOf.set(m, id); stack.push(m); }
      }
      id++;
    });
  }

  const out: MENetwork[] = [];
  for (const g of groups) {
    const channelNodes = g.filter(i => nodes[i].channel);
    if (!channelNodes.length && !g.some(i => nodes[i].controller)) continue;
    const deviceKey = (i: number) => (multiOf.has(i) ? `m${multiOf.get(i)}` : `n${i}`);
    const devices = new Set(channelNodes.map(deviceKey));
    const controllers = g.filter(i => nodes[i].controller);
    const powered = g.some(i => nodes[i].power || nodes[i].fiber);
    const problems: string[] = [];
    const offline: { name: string; at: Vec3 }[] = [];
    const where = nodes[g[0]].at;
    let online = 0;

    if (!controllers.length) {
      if (devices.size > 8) {
        for (const i of channelNodes) offline.push({ name: nodes[i].name, at: nodes[i].at });
        problems.push(`ME network at [${where}] has no controller and ${devices.size} channel devices: over 8, so none of them works. Add an ME Controller, or split it into networks of 8 or fewer`);
      } else online = devices.size;
    } else {
      // Controller pieces: touching controller blocks.
      const pieces: number[][] = [];
      const seen = new Set<number>();
      for (const c of controllers) {
        if (seen.has(c)) continue;
        const piece: number[] = [], stack = [c]; seen.add(c);
        while (stack.length) { const x = stack.pop()!; piece.push(x); for (const m of nodes[x].links) if (nodes[m].controller && !seen.has(m)) { seen.add(m); stack.push(m); } }
        pieces.push(piece);
      }
      const tooBig = pieces.some(p => [0, 1, 2].some(a => Math.max(...p.map(i => nodes[i].at[a])) - Math.min(...p.map(i => nodes[i].at[a])) + 1 > 7));
      if (pieces.length > 1 || tooBig) {
        for (const i of channelNodes) offline.push({ name: nodes[i].name, at: nodes[i].at });
        problems.push(pieces.length > 1
          ? `ME network at [${where}] has ${pieces.length} separate controllers (at ${pieces.map(p => `[${nodes[p[0]].at}]`).join(", ")}): they conflict and no device gets a channel. Join them into one structure, or keep the networks apart`
          : `ME network at [${where}]: its controller is over 7 blocks along an axis, so no device gets a channel`);
      } else {
        // Search from every controller face, dense first.
        const used = new Array<number>(nodes.length).fill(0);
        const parent = new Array<number>(nodes.length).fill(-1);
        const face = new Array<number>(nodes.length).fill(-1);
        const faceUsed: number[] = [];
        const visited = new Set<number>(controllers);
        const queues: number[][] = [[], [], []];
        const cls = new Array<number>(nodes.length).fill(0);
        for (const c of controllers) for (const n of nodes[c].links) {
          if (visited.has(n)) continue;
          visited.add(n); face[n] = faceUsed.push(0) - 1; cls[n] = nodes[n].cls; queues[nodes[n].cls].push(n);
        }
        const gotMulti = new Set<number>();
        const full = new Map<number, string[]>(); // bottleneck node -> devices it stopped
        for (let q = 0; q < 3; q++) {
          const queue = queues[q];
          for (let qi = 0; qi < queue.length; qi++) {
            const n = queue[qi];
            if (nodes[n].channel) {
              const m = multiOf.get(n);
              if (m !== undefined && gotMulti.has(m)) { /* the multiblock already has its channel */ } else {
                let p = n, block = -1;
                while (p >= 0) { if (used[p] >= nodes[p].cap) { block = p; break; } p = parent[p]; }
                const f = face[n];
                if (block < 0 && faceUsed[f] >= 32) block = -2;
                if (block === -1) {
                  for (let x = n; x >= 0; x = parent[x]) used[x]++;
                  faceUsed[f]++;
                  if (m !== undefined) gotMulti.add(m);
                } else {
                  offline.push({ name: nodes[n].name, at: nodes[n].at });
                  const k = block === -2 ? -1 - f : block;
                  full.set(k, [...(full.get(k) ?? []), `${nodes[n].name} [${nodes[n].at}]`]);
                }
              }
            }
            for (const m of nodes[n].links) {
              if (visited.has(m) || nodes[m].controller) continue;
              visited.add(m); parent[m] = n; face[m] = face[n];
              const c = Math.max(q, nodes[m].cls);
              cls[m] = c; queues[c].push(m);
            }
          }
        }
        online = devices.size - new Set(offline.map(o => o.name + o.at)).size;
        for (const [k, list] of full) {
          const at = k >= 0 ? `${nodes[k].name} at [${nodes[k].at}] (${nodes[k].cap} channels)` : "a controller face (32 channels)";
          problems.push(`ME network at [${where}]: ${list.length} device${list.length > 1 ? "s get" : " gets"} no channel (${list.slice(0, 5).join(", ")}${list.length > 5 ? ", ..." : ""}): their shortest route to the controller is full at ${at}. Channels follow the shortest path, not an empty one: give them a route of their own (a dense line, another controller face) or move them`);
        }
      }
    }
    // Power is reported (powered), not a problem: a design is often a piece of a bigger network.
    out.push({ at: where, nodes: g.length, controller: controllers.length > 0, devices: devices.size, online, offline, powered, problems });
  }
  return out;
}

/** The problems of every ME network in a grid (for the design's problem list). */
export function meNetworkProblems(grid: Grid): string[] {
  return meNetworks(grid).flatMap(n => n.problems);
}

/** Warnings for machines and ME parts the pack deprecates or has no recipe for (one per item). */
export function itemStatusProblems(grid: Grid): string[] {
  const seen = new Map<string, { at: Vec3; why: string }>();
  const note = (name: string, at: Vec3, deprecated?: string, uncraftable?: boolean) => {
    if (seen.has(name) || (!deprecated && !uncraftable)) return;
    seen.set(name, { at, why: deprecated ?? "has no recipe in this pack (can't be made in survival)" });
  };
  for (const [at, cell] of grid.entries()) {
    if (cell.me) for (const p of cell.me.parts) { if (p !== null && p !== undefined) { const i = ME_PARTS[p]; note(i.display, at, i.deprecated, i.uncraftable); } }
    else { const m = machineOfCell(cell.key); if (m) note(m.display, at, m.deprecated, m.uncraftable); }
  }
  return [...seen].map(([name, { at, why }]) => `${name} at [${at}]: ${why}`);
}
