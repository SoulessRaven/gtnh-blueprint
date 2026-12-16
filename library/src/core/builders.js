// Multiblocks that StructureLib cannot dump, built by code from the mod's own
// structure check, at any size the mod accepts. Shared by the library
// (<Multiblock>) and the Node tools (scripts/build-catalog.mjs reads `refs`).
//
// A builder:
//   key       "mod:block@meta" of the block that names the machine
//   display, mod, from (the addon, as MULTIBLOCKS.md groups them)
//   source    the mod class whose check the rules come from
//   sizes     what sizes it takes, in words
//   options   [{ name, values?, min?, max?, default, doc }]
//   defaultSize [w, h, l] facing north
//   refs      every block it may place (for the catalog)
//   build(size, options) -> { size, cells: [x, y, z, ref, turn?][], problems: string[] }
//
// Cells are in the machine's own frame: facing north (the controller's front,
// where there is one, faces -z), x east, y up, z south, origin at the low
// north-west corner. `turn` turns the block's item-form faces clockwise in
// quarter turns: item forms show their front on the south face, so a front
// facing north is turn 2.

import BLOODMAGIC_RITUALS from "./bloodmagic-rituals.json" with { type: "json" };

/** Turn that brings an item-form front (south face) to the given side. */
const FRONT = { north: 2, east: 3, south: 0, west: 1 };

function grid() {
  const cells = new Map();
  return {
    set(x, y, z, ref, turn) { cells.set(`${x},${y},${z}`, [x, y, z, ref, turn ?? 0]); },
    get(x, y, z) { return cells.get(`${x},${y},${z}`); },
    list() { return [...cells.values()]; },
  };
}

const int = (v, d) => (Number.isFinite(+v) ? Math.round(+v) : d);
const bool = (v, d) => (v === undefined ? d : v === true || v === "true" || v === 1);

// ---- Tinkers' Construct smeltery ---------------------------------------------
//
// tconstruct.smeltery.logic.SmelteryLogic (TConstruct 1.14.124-GTNH):
//  - alignInitialPlacement grows the inside from the block behind the
//    controller up to 6 steps, so the inside is 1..7 by 1..7.
//  - checkBricksOnLevel: the inside of a layer is air; every wall block but the
//    four corners is a smeltery block (any meta) or a seared tank / glass /
//    window. Corners are not checked.
//  - checkValidStructure: the controller's layer has at least one tank; more
//    layers count while each passes the same check (no height limit).
//  - validateBottom: under the inside, the layer below the lowest is smeltery
//    blocks with meta >= 2 (bricks, not a controller or drain).

const SMELTERY_BRICKS = {
  bricks: 2, stone: 4, cobblestone: 5, paver: 6, cracked: 7, road: 8, fancy: 9, chiseled: 10, creeper: 11,
};

const smeltery = {
  key: "TConstruct:Smeltery@0",
  display: "Smeltery",
  mod: "TConstruct",
  from: "Tinkers' Construct",
  source: "tconstruct.smeltery.logic.SmelteryLogic",
  sizes: "inside 1–7 × 1–7, any number of layers: outer [3–9, 2+, 3–9] (floor included)",
  defaultSize: [5, 3, 5],
  options: [
    { name: "nether", values: [false, true], default: false, doc: "Nether (scorched) seared blocks" },
    { name: "brick", values: Object.keys(SMELTERY_BRICKS), default: "bricks", doc: "wall and floor block" },
    { name: "corners", values: [true, false], default: true, doc: "fill the wall corners (the smeltery does not check them)" },
    { name: "tanks", min: 1, default: 1, doc: "seared tanks in the wall, from beside the controller" },
    { name: "drains", min: 0, default: 1, doc: "drains in the side walls, facing out" },
    { name: "glass", values: [false, true], default: false, doc: "seared glass in the wall above the first layer instead of bricks" },
  ],
  refs() {
    const out = [];
    for (const b of ["TConstruct:Smeltery", "TConstruct:SmelteryNether"]) {
      out.push(`${b}@0`, `${b}@1`);
      for (const m of Object.values(SMELTERY_BRICKS)) out.push(`${b}@${m}`);
    }
    for (const b of ["TConstruct:LavaTank", "TConstruct:LavaTankNether"]) out.push(`${b}@0`, `${b}@1`);
    return out;
  },
  build(size, o = {}) {
    const problems = [];
    let [w, h, l] = size ?? this.defaultSize;
    const clamp = (v, lo, hi, what) => {
      if (v < lo || v > hi) { problems.push(`Smeltery ${what} must be ${lo}–${hi}, not ${v}`); return Math.min(hi, Math.max(lo, v)); }
      return v;
    };
    w = clamp(int(w, 5), 3, 9, "width");
    l = clamp(int(l, 5), 3, 9, "length");
    h = clamp(int(h, 3), 2, 256, "height");
    const nether = bool(o.nether, false);
    const S = nether ? "TConstruct:SmelteryNether" : "TConstruct:Smeltery";
    const T = nether ? "TConstruct:LavaTankNether" : "TConstruct:LavaTank";
    const brickMeta = SMELTERY_BRICKS[o.brick ?? "bricks"];
    if (brickMeta === undefined) problems.push(`Smeltery brick "${o.brick}" is not one of ${Object.keys(SMELTERY_BRICKS).join(", ")}`);
    const brick = `${S}@${brickMeta ?? 2}`;
    const corners = bool(o.corners, true);
    const glass = bool(o.glass, false);
    let tanks = Math.max(1, int(o.tanks, 1));
    let drains = Math.max(0, int(o.drains, 1));

    const g = grid();
    const isCorner = (x, z) => (x === 0 || x === w - 1) && (z === 0 || z === l - 1);
    // Floor: the inside must be bricks; under the walls it is not checked.
    for (let x = 0; x < w; x++) for (let z = 0; z < l; z++) if (corners || !isCorner(x, z)) g.set(x, 0, z, brick);
    // Walls.
    for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) for (let z = 0; z < l; z++) {
      const edge = x === 0 || x === w - 1 || z === 0 || z === l - 1;
      if (!edge || (!corners && isCorner(x, z))) continue;
      g.set(x, y, z, glass && y > 1 && !isCorner(x, z) ? `${T}@1` : brick);
    }
    // Controller: middle of the north wall, first layer, front out.
    const cx = Math.floor(w / 2);
    g.set(cx, 1, 0, `${S}@0`, FRONT.north);
    // Wall spots on a layer, nearest the controller first (no corners).
    const ring = y => {
      const spots = [];
      for (let x = 1; x < w - 1; x++) spots.push([x, y, 0, "north"], [x, y, l - 1, "south"]);
      for (let z = 1; z < l - 1; z++) spots.push([0, y, z, "west"], [w - 1, y, z, "east"]);
      return spots.filter(([x, , z]) => !(y === 1 && x === cx && z === 0));
    };
    const taken = new Set([`${cx},1,0`]);
    const free = (spots, prefer) => spots
      .filter(([x, y, z]) => !taken.has(`${x},${y},${z}`))
      .sort((a, b) => prefer(a) - prefer(b));
    // Drains in the side walls (west, east, then the back), centred.
    for (let y = 1; y < h && drains > 0; y++) {
      const side = s => (s[3] === "west" || s[3] === "east" ? 0 : s[3] === "south" ? 1 : 2);
      for (const s of free(ring(y), s => side(s) * 100 + Math.abs(s[2] - (l - 1) / 2) + Math.abs(s[0] - (w - 1) / 2))) {
        if (drains <= 0 || side(s) === 2) break;
        g.set(s[0], s[1], s[2], `${S}@1`, FRONT[s[3]]);
        taken.add(`${s[0]},${s[1]},${s[2]}`);
        drains--;
      }
    }
    if (drains > 0) problems.push(`Smeltery: no room for ${drains} more drain(s) in the side and back walls`);
    // Tanks: the controller's layer first (one is required there), beside the controller.
    for (let y = 1; y < h && tanks > 0; y++) {
      for (const s of free(ring(y), s => Math.abs(s[0] - cx) + s[2] * 10)) {
        if (tanks <= 0) break;
        g.set(s[0], s[1], s[2], `${T}@0`);
        taken.add(`${s[0]},${s[1]},${s[2]}`);
        tanks--;
      }
    }
    if (tanks > 0) problems.push(`Smeltery: no room for ${tanks} more tank(s) in the walls`);
    return { size: [w, h, l], cells: g.list(), problems };
  },
};

// ---- Railcraft tanks -----------------------------------------------------------
//
// mods.railcraft.common.blocks.machine.beta.TileTankBase (Railcraft 9.17.37),
// with GTNH's config (irontank allow.stacking=true, maxsize=9):
//  - base 3, 5, 7 or 9 square, 4..8 high (buildPatterns: i = 4..8).
//  - bottom layer: rim 'B' (wall only), inside 'W' (wall, gauge or valve);
//    middle layers: corners 'B', edges 'W', inside air; top layer as the bottom.
//  - every metal (GenericMultiTankBase, the GTNH tanks) uses the same patterns.

//  - capacity (TileTankBase.onPatternChanged): litres per block (CAPACITY_PER_BLOCK_IRON/STEEL,
//    EnumMachineZeta/Eta getCapacity) x the tank's outer width x height x length.
const TANKS = [
  ["iron", "Iron Tank", "Railcraft:machine.beta", 0, 1, 2, 16000],
  ["steel", "Steel Tank", "Railcraft:machine.beta", 13, 14, 15, 32000],
  ["aluminium", "Aluminium Tank", "Railcraft:machine.zeta", 0, 1, 2, 64000],
  ["stainless", "Stainless Steel Tank", "Railcraft:machine.zeta", 3, 4, 5, 128000],
  ["titanium", "Titanium Tank", "Railcraft:machine.zeta", 6, 7, 8, 256000],
  ["tungstensteel", "Tungstensteel Tank", "Railcraft:machine.zeta", 9, 10, 11, 512000],
  ["palladium", "Palladium Tank", "Railcraft:machine.zeta", 12, 13, 14, 1024000],
  ["iridium", "Iridium Tank", "Railcraft:machine.eta", 0, 1, 2, 1536000],
  ["osmium", "Osmium Tank", "Railcraft:machine.eta", 3, 4, 5, 2048000],
  ["neutronium", "Neutronium Tank", "Railcraft:machine.eta", 6, 7, 8, 3072000],
];

function railcraftTank([id, display, block, wallMeta, gaugeMeta, valveMeta, litresPerBlock]) {
  const wall = `${block}@${wallMeta}`, gauge = `${block}@${gaugeMeta}`, valve = `${block}@${valveMeta}`;
  return {
    key: wall,
    display,
    mod: "Railcraft",
    from: "Railcraft",
    source: "mods.railcraft.common.blocks.machine.beta.TileTankBase",
    sizes: "[3|5|7|9, 4–8, same as width]",
    defaultSize: [3, 4, 3],
    litresPerBlock,
    options: [
      { name: "gauges", values: [true, false], default: true, doc: "gauges (glass) on every side spot of the middle layers; false: plain walls" },
      { name: "valves", min: 0, default: 1, doc: "valves on the north face, bottom middle layer first" },
    ],
    refs: () => [wall, gauge, valve],
    build(size, o = {}) {
      const problems = [];
      let [w, h, l] = size ?? this.defaultSize;
      w = int(w, 3); h = int(h, 4); l = int(l, w);
      if (![3, 5, 7, 9].includes(w) || l !== w) {
        problems.push(`${display}: the base must be 3×3, 5×5, 7×7 or 9×9, not ${w}×${l}`);
        w = l = [3, 5, 7, 9].reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a));
      }
      if (h < 4 || h > 8) { problems.push(`${display}: height must be 4–8, not ${h}`); h = Math.min(8, Math.max(4, h)); }
      const gauges = bool(o.gauges, true);
      let valves = Math.max(0, int(o.valves, 1));
      const g = grid();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let z = 0; z < l; z++) {
        const ex = x === 0 || x === w - 1, ez = z === 0 || z === l - 1;
        const cap = y === 0 || y === h - 1;
        if (!cap && !ex && !ez) continue; // air inside
        const sideSpot = !cap && (ex !== ez); // a middle-layer edge, not a corner
        g.set(x, y, z, sideSpot && gauges ? gauge : wall);
      }
      // Valves: north face, middle layers bottom up, middle outwards.
      const spots = [];
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) spots.push([x, y]);
      spots.sort((a, b) => a[1] - b[1] || Math.abs(a[0] - (w - 1) / 2) - Math.abs(b[0] - (w - 1) / 2));
      for (const [x, y] of spots) {
        if (valves <= 0) break;
        g.set(x, y, 0, valve);
        valves--;
      }
      if (valves > 0) problems.push(`${display}: only ${spots.length} valve spots on the north face`);
      return { size: [w, h, l], cells: g.list(), problems };
    },
  };
}

// ---- Railcraft steam turbine ----------------------------------------------------
//
// mods.railcraft.common.blocks.machine.alpha.TileSteamTurbine: 3 long, 2 wide,
// 2 high of turbine housing, along x or z (the two patterns).

const steamTurbine = {
  key: "Railcraft:machine.alpha@1",
  display: "Steam Turbine",
  mod: "Railcraft",
  from: "Railcraft",
  source: "mods.railcraft.common.blocks.machine.alpha.TileSteamTurbine",
  sizes: "[2, 2, 3] or [3, 2, 2]",
  defaultSize: [2, 2, 3],
  options: [],
  refs: () => ["Railcraft:machine.alpha@1"],
  build(size) {
    const problems = [];
    let [w, h, l] = size ?? this.defaultSize;
    const ok = h === 2 && ((w === 2 && l === 3) || (w === 3 && l === 2));
    if (!ok) { problems.push(`Steam Turbine is [2, 2, 3] or [3, 2, 2], not [${w}, ${h}, ${l}]`); [w, h, l] = [2, 2, 3]; }
    const g = grid();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let z = 0; z < l; z++) g.set(x, y, z, "Railcraft:machine.alpha@1");
    return { size: [w, h, l], cells: g.list(), problems };
  },
};


// ---- IndustrialCraft 2 reactors ------------------------------------------------
//
// ic2.core.block.reactor.tileentity.TileEntityNuclearReactorElectric (IC2 2.2.828):
//  - getReactorSize counts reactor chambers on the reactor's six faces (0..6).
//  - readyforpressurizedreactor: the 5x5x5 around the reactor has all six outer
//    faces (edges and corners too) of pressure vessels, access hatches,
//    redstone ports or fluid ports; the inner 3x3x3 holds only the reactor,
//    chambers, air or coolant.

const IC2 = {
  reactor: "IC2:blockGenerator@5", chamber: "IC2:blockReactorChamber@0", vessel: "IC2:blockreactorvessel@0",
  hatch: "IC2:blockReactorAccessHatch@0", fluidPort: "IC2:blockReactorFluidPort@0", redstonePort: "IC2:blockReactorRedstonePort@0",
};
// Chamber spots around the reactor, in the order they are filled.
const CHAMBER_SPOTS = [[-1, 0, 0], [1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

const ic2Reactor = {
  key: IC2.reactor,
  display: "Nuclear Reactor",
  mod: "IC2",
  from: "IndustrialCraft 2",
  source: "ic2.core.block.reactor.tileentity.TileEntityNuclearReactorElectric (getReactorSize)",
  sizes: "the box around the reactor and its chambers: [1–3, 1–3, 1–3], from `chambers`",
  defaultSize: [3, 3, 3],
  options: [
    { name: "chambers", min: 0, max: 6, default: 6, doc: "reactor chambers on the reactor's faces: west, east, up, down, south, north" },
  ],
  refs: () => [IC2.reactor, IC2.chamber],
  build(size, o = {}) {
    const problems = [];
    const n = Math.min(6, Math.max(0, int(o.chambers, 6)));
    if (size) problems.push("Nuclear Reactor: its size follows from `chambers`; size is ignored");
    const spots = CHAMBER_SPOTS.slice(0, n);
    const lo = [0, 1, 2].map(a => Math.min(0, ...spots.map(s => s[a])));
    const hi = [0, 1, 2].map(a => Math.max(0, ...spots.map(s => s[a])));
    const g = grid();
    g.set(0 - lo[0] || 0, 0 - lo[1] || 0, 0 - lo[2] || 0, IC2.reactor, FRONT.north);
    for (const [dx, dy, dz] of spots) g.set(dx - lo[0], dy - lo[1], dz - lo[2], IC2.chamber);
    return { size: [0, 1, 2].map(a => hi[a] - lo[a] + 1), cells: g.list(), problems };
  },
};

const ic2FluidReactor = {
  key: IC2.vessel,
  display: "Fluid Nuclear Reactor",
  mod: "IC2",
  from: "IndustrialCraft 2",
  source: "ic2.core.block.reactor.tileentity.TileEntityNuclearReactorElectric (readyforpressurizedreactor)",
  sizes: "[5, 5, 5]",
  defaultSize: [5, 5, 5],
  options: [
    { name: "chambers", min: 0, max: 6, default: 6, doc: "reactor chambers on the reactor's faces, inside the vessel" },
    { name: "fluidPorts", min: 0, default: 2, doc: "fluid ports, on the north face beside the access hatch first" },
    { name: "redstonePorts", min: 0, default: 0, doc: "redstone ports, under the access hatch first" },
  ],
  refs: () => Object.values(IC2),
  build(size, o = {}) {
    const problems = [];
    if (size && !(size[0] === 5 && size[1] === 5 && size[2] === 5)) problems.push("Fluid Nuclear Reactor is always [5, 5, 5]");
    const g = grid();
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) {
      if (x === 0 || x === 4 || y === 0 || y === 4 || z === 0 || z === 4) g.set(x, y, z, IC2.vessel);
    }
    g.set(2, 2, 2, IC2.reactor, FRONT.north);
    for (const [dx, dy, dz] of CHAMBER_SPOTS.slice(0, Math.min(6, Math.max(0, int(o.chambers, 6))))) g.set(2 + dx, 2 + dy, 2 + dz, IC2.chamber);
    g.set(2, 2, 0, IC2.hatch);
    // North face spots nearest the hatch, then the other faces' centres.
    const north = [];
    for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) if (!(x === 2 && y === 2)) north.push([x, y, 0]);
    const ring = [...north.sort((a, b) => Math.abs(a[1] - 2) - Math.abs(b[1] - 2) || Math.abs(a[0] - 2) - Math.abs(b[0] - 2)),
      [0, 2, 2], [4, 2, 2], [2, 2, 4], [2, 4, 2], [2, 0, 2]];
    const used = new Set();
    const put = (count, ref, prefer, what) => {
      let left = Math.max(0, count);
      for (const s of [...ring].sort(prefer)) {
        if (left <= 0) break;
        const k = s.join();
        if (used.has(k)) continue;
        used.add(k); g.set(s[0], s[1], s[2], ref); left--;
      }
      if (left > 0) problems.push(`Fluid Nuclear Reactor: no room for ${left} more ${what}`);
    };
    put(int(o.fluidPorts, 2), IC2.fluidPort, () => 0, "fluid port(s)");
    put(int(o.redstonePorts, 0), IC2.redstonePort, (a, b) => (a[1] - b[1]), "redstone port(s)");
    return { size: [5, 5, 5], cells: g.list(), problems };
  },
};

// ---- Applied Energistics 2 ----------------------------------------------------------
//
// appeng.me.cluster.implementations.CraftingCPUCalculator (AE2 rv3-beta-1104-GTNH):
//  - checkMultiblockScale: up to 17 along each axis (max - min <= 16).
//  - verifyInternalStructure / MBCalculator: every block of the cuboid is a
//    crafting block (TileCraftingTile: units, co-processors, storage,
//    monitors), with at least one storage.
// QuantumCalculator: a flat 3x3 (one axis 1 thick) of quantum rings around a
// quantum link chamber.

const AE = "appliedenergistics2:tile.";
const CPU_STORAGE = {
  "1k": `${AE}BlockCraftingStorage@0`, "4k": `${AE}BlockCraftingStorage@1`, "16k": `${AE}BlockCraftingStorage@2`, "64k": `${AE}BlockCraftingStorage@3`,
  "256k": `${AE}BlockAdvancedCraftingStorage@0`, "1024k": `${AE}BlockAdvancedCraftingStorage@1`, "4096k": `${AE}BlockAdvancedCraftingStorage@2`,
  "16384k": `${AE}BlockAdvancedCraftingStorage@3`, singularity: `${AE}BlockSingularityCraftingStorage@0`,
};
const CPU_COPROCESSOR = {
  1: `${AE}BlockCraftingUnit@1`, 4: `${AE}BlockCraftingUnit@2`, 16: `${AE}BlockCraftingUnit@3`,
  64: `${AE}BlockAdvancedCraftingUnit@0`, 256: `${AE}BlockAdvancedCraftingUnit@1`, 1024: `${AE}BlockAdvancedCraftingUnit@2`, 4096: `${AE}BlockAdvancedCraftingUnit@3`,
};
const CPU_UNIT = `${AE}BlockCraftingUnit@0`, CPU_MONITOR = `${AE}BlockCraftingMonitor@0`;

const ae2Cpu = {
  key: CPU_UNIT,
  display: "Crafting CPU",
  mod: "appliedenergistics2",
  from: "Applied Energistics 2",
  source: "appeng.me.cluster.implementations.CraftingCPUCalculator",
  sizes: "any cuboid up to [17, 17, 17]",
  defaultSize: [3, 3, 3],
  options: [
    { name: "storage", values: Object.keys(CPU_STORAGE), default: "64k", doc: "crafting storage size" },
    { name: "storages", min: 1, default: 1, doc: "crafting storage blocks (at least one), from the back" },
    { name: "coprocessor", values: Object.keys(CPU_COPROCESSOR).map(Number), default: 1, doc: "co-processor cores per block" },
    { name: "coprocessors", min: 0, default: 0, doc: "co-processing units, after the storage" },
    { name: "monitor", values: [true, false], default: true, doc: "a crafting monitor in the middle of the north face" },
  ],
  refs: () => [CPU_UNIT, CPU_MONITOR, ...Object.values(CPU_STORAGE), ...Object.values(CPU_COPROCESSOR)],
  build(size, o = {}) {
    const problems = [];
    let [w, h, l] = (size ?? this.defaultSize).map(v => int(v, 3));
    const fix = (v, what) => {
      if (v < 1 || v > 17) { problems.push(`Crafting CPU ${what} must be 1–17, not ${v}`); return Math.min(17, Math.max(1, v)); }
      return v;
    };
    w = fix(w, "width"); h = fix(h, "height"); l = fix(l, "length");
    const storage = CPU_STORAGE[o.storage ?? "64k"];
    if (!storage) problems.push(`Crafting CPU storage "${o.storage}" is not one of ${Object.keys(CPU_STORAGE).join(", ")}`);
    const cop = CPU_COPROCESSOR[o.coprocessor ?? 1];
    if (!cop) problems.push(`Crafting CPU coprocessor ${o.coprocessor} is not one of ${Object.keys(CPU_COPROCESSOR).join(", ")}`);
    const g = grid();
    // Fill order: back to front, bottom up, west to east.
    const order = [];
    for (let z = l - 1; z >= 0; z--) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) order.push([x, y, z]);
    const monitorAt = bool(o.monitor, true) ? [Math.floor((w - 1) / 2), Math.floor((h - 1) / 2), 0] : null;
    let storages = Math.max(1, int(o.storages, 1)), cops = Math.max(0, int(o.coprocessors, 0));
    for (const [x, y, z] of order) {
      if (monitorAt && x === monitorAt[0] && y === monitorAt[1] && z === monitorAt[2] && w * h * l > 1) { g.set(x, y, z, CPU_MONITOR, FRONT.north); continue; }
      if (storages > 0) { g.set(x, y, z, storage ?? CPU_STORAGE["64k"]); storages--; continue; }
      if (cops > 0) { g.set(x, y, z, cop ?? CPU_COPROCESSOR[1]); cops--; continue; }
      g.set(x, y, z, CPU_UNIT);
    }
    if (storages > 0 || cops > 0) problems.push(`Crafting CPU: ${w}×${h}×${l} has no room for ${storages} storage and ${cops} co-processor block(s) more`);
    return { size: [w, h, l], cells: g.list(), problems };
  },
};

const ae2Bridge = {
  key: `${AE}BlockQuantumLinkChamber@0`,
  display: "Quantum Network Bridge",
  mod: "appliedenergistics2",
  from: "Applied Energistics 2",
  source: "appeng.me.cluster.implementations.QuantumCalculator",
  sizes: "[3, 1, 3] lying flat, [3, 3, 1] standing (facing north)",
  defaultSize: [3, 1, 3],
  options: [],
  refs: () => [`${AE}BlockQuantumLinkChamber@0`, `${AE}BlockQuantumRing@0`],
  build(size) {
    const problems = [];
    let s = size ?? this.defaultSize;
    if (!["3,1,3", "3,3,1"].includes(s.join())) { problems.push(`Quantum Network Bridge is [3, 1, 3] or [3, 3, 1], not [${s.join(", ")}]`); s = [3, 1, 3]; }
    const g = grid();
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
      const at = s[1] === 1 ? [a, 0, b] : [a, b, 0];
      g.set(at[0], at[1], at[2], a === 1 && b === 1 ? `${AE}BlockQuantumLinkChamber@0` : `${AE}BlockQuantumRing@0`);
    }
    return { size: s, cells: g.list(), problems };
  },
};

// Spatial IO. appeng.me.cluster.implementations.SpatialPylonCalculator and
// appeng.me.cache.SpatialPylonCache (AE2 rv3-beta-1104-GTNH):
//  - A pylon cluster is found by growing a box from one pylon and needs every
//    block of it to be a pylon; checkMultiblockScale takes only a straight
//    line of 2 or more along one axis. So lines must not touch each other face
//    to face (they would merge into a box that is not a line), and a lone
//    pylon is unformed, which makes the whole region invalid.
//  - The region is the bounding box of every cluster: max - min must be over 1
//    on each axis, and every line must lie on that box's outer faces.
//  - The space moved is the inside, max - min - 1 each way
//    (ItemSpatialStorageCell.doSpatialTransition), and must fit the cell.
//  - Efficiency: pylon blocks / max(6, floor((dx*dz + dx*dy + dy*dz) * 3 / 8)),
//    capped at 1, with d = max - min. Power: (dx*dy*dz*1250)^1.35 (config).
// The Spatial IO Port can stand anywhere on the same network: not placed.
const SPATIAL_PYLON = `${AE}BlockSpatialPylon@0`;
const SPATIAL_CELLS = [2, 16, 128];
const ae2Spatial = {
  key: SPATIAL_PYLON,
  display: "Spatial IO Containment",
  mod: "appliedenergistics2",
  from: "Applied Energistics 2",
  source: "appeng.me.cache.SpatialPylonCache",
  sizes: "any box at least [3, 3, 3] (the space moved is the inside: size − 2 each way); the frame layout needs at least [4, 4, 4]",
  defaultSize: [6, 6, 6],
  options: [
    { name: "layout", values: ["full", "rails", "frame"], default: "full",
      doc: "full: rails plus every-other-row lines on the four side faces until efficiency is 100%; rails: four full-length lines on the edges along the axis; frame: all 12 edges with the corners left empty" },
    { name: "axis", values: ["auto", "x", "y", "z"], default: "auto", doc: "the direction of the lines in full and rails (auto: the longest side, height on a tie)" },
    { name: "cell", values: SPATIAL_CELLS, default: 16, doc: "spatial storage cell size the inside must fit (2³, 16³ or 128³)" },
  ],
  refs: () => [SPATIAL_PYLON],
  build(size, o = {}) {
    const problems = [];
    let [w, h, l] = (size ?? this.defaultSize).map(v => int(v, 6));
    const layout = ["full", "rails", "frame"].includes(o.layout) ? o.layout : "full";
    if (o.layout !== undefined && o.layout !== layout) problems.push(`Spatial IO layout "${o.layout}" is not one of full, rails, frame`);
    const min = layout === "frame" ? 4 : 3;
    const fix = (v, what) => {
      if (v < min) { problems.push(`Spatial IO ${what} must be at least ${min} for the ${layout} layout, not ${v}`); return min; }
      return v;
    };
    w = fix(w, "width"); h = fix(h, "height"); l = fix(l, "length");
    const dims = [w, h, l];
    const g = grid();
    let count = 0;
    const line = (a, from, to, fixed) => {
      // fixed: the coordinates on the two other axes, as [x, y, z] with the line axis ignored.
      for (let t = from; t <= to; t++) {
        const at = fixed.slice(); at[a] = t;
        g.set(at[0], at[1], at[2], SPATIAL_PYLON);
        count++;
      }
    };
    if (layout === "frame") {
      for (let a = 0; a < 3; a++) {
        const [b, c] = [0, 1, 2].filter(i => i !== a);
        for (const pb of [0, dims[b] - 1]) for (const pc of [0, dims[c] - 1]) {
          const fixed = [0, 0, 0]; fixed[b] = pb; fixed[c] = pc;
          line(a, 1, dims[a] - 2, fixed);
        }
      }
    } else {
      const want = { x: 0, y: 1, z: 2 }[o.axis];
      const longest = Math.max(...dims);
      const a = want ?? (h === longest ? 1 : dims.indexOf(longest));
      const [b, c] = [0, 1, 2].filter(i => i !== a);
      const put = (pb, pc) => { const fixed = [0, 0, 0]; fixed[b] = pb; fixed[c] = pc; line(a, 0, dims[a] - 1, fixed); };
      for (const pb of [0, dims[b] - 1]) for (const pc of [0, dims[c] - 1]) put(pb, pc);
      if (layout === "full") {
        // Stripes on the side faces, two apart so no two lines touch, taking
        // turns between the faces until the efficiency reaches 100%.
        const d = dims.map(v => v - 1);
        const need = Math.max(6, Math.floor(((d[0] * d[2] + d[0] * d[1] + d[1] * d[2]) * 3) / 8));
        const stripes = [];
        for (let k = 2; k <= dims[c] - 3; k += 2) for (const pb of [0, dims[b] - 1]) stripes.push([pb, k]);
        for (let k = 2; k <= dims[b] - 3; k += 2) for (const pc of [0, dims[c] - 1]) stripes.push([k, pc]);
        stripes.sort((p, q) => Math.min(p[0], p[1]) - Math.min(q[0], q[1]) || 0);
        for (const [pb, pc] of stripes) { if (count >= need) break; put(pb, pc); }
      }
    }
    const d = dims.map(v => v - 1);
    const need = Math.max(6, Math.floor(((d[0] * d[2] + d[0] * d[1] + d[1] * d[2]) * 3) / 8));
    const eff = Math.min(1, count / need);
    if (eff < 1) problems.push(`Spatial IO efficiency ${Math.round(eff * 100)}%: ${count} pylons of the ${need} needed for 100%`);
    const cell = SPATIAL_CELLS.includes(+o.cell) ? +o.cell : 16;
    if (o.cell !== undefined && !SPATIAL_CELLS.includes(+o.cell)) problems.push(`Spatial IO cell ${o.cell} is not one of ${SPATIAL_CELLS.join(", ")}`);
    const inside = dims.map(v => v - 2);
    if (inside.some(v => v > cell)) problems.push(`Spatial IO: the inside ${inside.join("×")} does not fit a ${cell}³ cell${cell < 128 ? ` (use ${SPATIAL_CELLS.find(c => inside.every(v => v <= c)) ?? "no"} cell)` : ""}`);
    return { size: dims, cells: g.list(), problems };
  },
};

// ---- Forestry alveary -------------------------------------------------------------
//
// forestry.apiculture.multiblock.AlvearyMultiblockSizeLimits: exactly 3x3x3,
// all 27 blocks alveary parts (any part anywhere: the rectangular base checks
// only the size). AlvearyController.isMachineWhole: the 3x3 above is wooden
// slabs (bottom half), and the ring around that layer is not opaque.

const ALVEARY_PARTS = {
  swarmer: "Forestry:alveary@2", fan: "Forestry:alveary@3", heater: "Forestry:alveary@4", hygroregulator: "Forestry:alveary@5",
  stabiliser: "Forestry:alveary@6", sieve: "Forestry:alveary@7",
  mutator: "ExtraBees:alveary@0", frameHousing: "ExtraBees:alveary@1", rainShield: "ExtraBees:alveary@2", lighting: "ExtraBees:alveary@3",
  stimulator: "ExtraBees:alveary@4", hatchery: "ExtraBees:alveary@5", transmission: "ExtraBees:alveary@6", unlighting: "ExtraBees:alveary@7",
};

const alveary = {
  key: "Forestry:alveary@0",
  display: "Alveary",
  mod: "Forestry",
  from: "Forestry",
  source: "forestry.apiculture.multiblock.AlvearyController",
  sizes: "[3, 4, 3]: 3×3×3 of alveary parts and a layer of wooden slabs on top",
  defaultSize: [3, 4, 3],
  options: [
    { name: "parts", default: {}, doc: `special parts by count, e.g. { fan: 2, heater: 1 }: ${Object.keys(ALVEARY_PARTS).join(", ")}; placed in the middle layer's side centres first` },
    { name: "slab", default: "minecraft:wooden_slab@0", doc: "the wooden slab on top (bottom half)" },
  ],
  refs: () => ["Forestry:alveary@0", ...Object.values(ALVEARY_PARTS), "minecraft:wooden_slab@0"],
  build(size, o = {}) {
    const problems = [];
    if (size && size.join() !== "3,4,3") problems.push("Alveary is always [3, 4, 3]");
    const g = grid();
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) g.set(x, y, z, "Forestry:alveary@0");
    const slab = typeof o.slab === "string" ? o.slab : "minecraft:wooden_slab@0";
    for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) g.set(x, 3, z, slab);
    // Side centres of the middle layer, then the other side blocks, then the rest.
    const spots = [[1, 1, 0], [2, 1, 1], [1, 1, 2], [0, 1, 1], [1, 0, 0], [2, 0, 1], [1, 0, 2], [0, 0, 1], [1, 2, 0], [2, 2, 1], [1, 2, 2], [0, 2, 1],
      [0, 1, 0], [2, 1, 0], [0, 1, 2], [2, 1, 2], [0, 0, 0], [2, 0, 0], [0, 0, 2], [2, 0, 2], [0, 2, 0], [2, 2, 0], [0, 2, 2], [2, 2, 2], [1, 0, 1], [1, 2, 1], [1, 1, 1]];
    let i = 0;
    for (const [name, count] of Object.entries(o.parts ?? {})) {
      const ref = ALVEARY_PARTS[name];
      if (!ref) { problems.push(`Alveary has no part "${name}"; parts: ${Object.keys(ALVEARY_PARTS).join(", ")}`); continue; }
      for (let k = 0; k < int(count, 0); k++) {
        if (i >= spots.length) { problems.push("Alveary: more parts than its 27 blocks"); break; }
        const [x, y, z] = spots[i++];
        g.set(x, y, z, ref);
      }
    }
    return { size: [3, 4, 3], cells: g.list(), problems };
  },
};

// ---- Draconic Evolution -------------------------------------------------------------
//
// ...tileentities.multiblocktiles.TileEnergyStorageCore (DE 1.5.37-GTNH)
// scanStructure, per tier (GTNH counts them 1-7; the code 0-6), around the core:
//   cube(r): every block within r but the centre; rings(a, b): the twelve
//   edge lines of a box (y/z offsets a and b, both ways); sides(a, b): a
//   (2a+1)² plate at distance b on each of the six sides.
//   1: cube(1) air            2: rings(1,1) air, sides(0,1) outer
//   3: cube(1) outer          4: cube(1) inner, sides(1,2) outer
//   5: cube(1) inner, sides(1,2) inner, sides(1,3) outer, rings(2,2) outer
//   6: cube(2) inner, sides(1,3) inner, sides(1,4) outer, rings(2,3) outer
//   7: cube(2) inner, sides(2,3) inner, sides(1,4) inner, sides(1,5) outer,
//      rings(2,4) outer, rings(3,3) outer
// Inner and outer blocks come from DraconicEvolution.Balance.cfg; GTNH sets
// Avaritia:Resource_Block@0 and DraconicEvolution:draconium@2.
// findStabilizers: four particle generators on the core's level, east, south,
// west and north, each the first one within 11 blocks.

const DE = "DraconicEvolution:";
const CORE_INNER = "Avaritia:Resource_Block@0", CORE_OUTER = `${DE}draconium@2`;

function coreShape(tier) {
  const out = new Map(); // "x,y,z" -> "inner" | "outer" | "air"
  const put = (x, y, z, what) => { if (x || y || z) out.set(`${x},${y},${z}`, what); };
  const cube = (r, what) => { for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) put(x, y, z, what); };
  const sides = (a, b, what) => {
    for (let i = -a; i <= a; i++) for (let j = -a; j <= a; j++) {
      put(i, j, -b, what); put(i, j, b, what);
      put(i, -b, j, what); put(i, b, j, what);
      put(-b, i, j, what); put(b, i, j, what);
    }
  };
  const rings = (a, b, what) => {
    const pairs = a === b ? [[a, b]] : [[a, b], [b, a]];
    for (let i = -a; i <= a; i++) for (const [p, q] of pairs) for (const sp of [-1, 1]) for (const sq of [-1, 1]) {
      put(i, sp * p, sq * q, what);
      put(sp * p, i, sq * q, what);
      put(sp * p, sq * q, i, what);
    }
  };
  switch (tier) {
    case 1: cube(1, "air"); break;
    case 2: rings(1, 1, "air"); sides(0, 1, "outer"); break;
    case 3: cube(1, "outer"); break;
    case 4: cube(1, "inner"); sides(1, 2, "outer"); break;
    case 5: cube(1, "inner"); sides(1, 2, "inner"); sides(1, 3, "outer"); rings(2, 2, "outer"); break;
    case 6: cube(2, "inner"); sides(1, 3, "inner"); sides(1, 4, "outer"); rings(2, 3, "outer"); break;
    case 7: cube(2, "inner"); sides(2, 3, "inner"); sides(1, 4, "inner"); sides(1, 5, "outer"); rings(2, 4, "outer"); rings(3, 3, "outer"); break;
  }
  return out;
}
const CORE_RADIUS = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 3, 6: 4, 7: 5 };

const energyCore = {
  key: `${DE}energyStorageCore@0`,
  display: "Energy Storage Core",
  mod: "DraconicEvolution",
  from: "Draconic Evolution",
  source: "com.brandon3055.draconicevolution.common.tileentities.multiblocktiles.TileEnergyStorageCore",
  sizes: "from `tier` and `stabilizerDistance`: a square 2d+1 wide, as tall as the tier's shell",
  defaultSize: [7, 3, 7],
  options: [
    { name: "tier", min: 1, max: 7, default: 1, doc: "storage tier, 1–7 as GTNH numbers them" },
    { name: "stabilizerDistance", min: 2, max: 11, default: 0, doc: "particle generators' distance from the core (0: just outside the shell)" },
  ],
  refs: () => [`${DE}energyStorageCore@0`, CORE_INNER, CORE_OUTER, `${DE}particleGenerator@0`],
  build(size, o = {}) {
    const problems = [];
    let tier = int(o.tier, 1);
    if (tier < 1 || tier > 7) { problems.push(`Energy Storage Core tier must be 1–7, not ${tier}`); tier = Math.min(7, Math.max(1, tier)); }
    const r = CORE_RADIUS[tier];
    let d = int(o.stabilizerDistance, 0) || r + 2;
    if (d <= r || d > 11) { problems.push(`Energy Storage Core tier ${tier}: stabilizers must be ${r + 1}–11 blocks from the core, not ${d}`); d = Math.min(11, Math.max(r + 1, d)); }
    if (size) problems.push("Energy Storage Core: its size follows from tier and stabilizerDistance; size is ignored");
    const half = Math.max(d, r), hy = tier <= 2 ? (tier === 2 ? 1 : 0) : r;
    const g = grid();
    const at = (x, y, z) => [x + half, y + hy, z + half];
    g.set(...at(0, 0, 0), `${DE}energyStorageCore@0`);
    for (const [k, what] of coreShape(tier)) {
      if (what === "air") continue;
      const [x, y, z] = k.split(",").map(Number);
      g.set(...at(x, y, z), what === "inner" ? CORE_INNER : CORE_OUTER);
    }
    for (const [dx, dz] of [[d, 0], [0, d], [-d, 0], [0, -d]]) g.set(...at(dx, 0, dz), `${DE}particleGenerator@0`);
    return { size: [2 * half + 1, 2 * hy + 1, 2 * half + 1], cells: g.list(), problems };
  },
};

// ...multiblocktiles.reactor.TileReactorCore / TileReactorStabilizer: four
// stabilizers facing the core, each finding it within 10 blocks
// (MAXIMUM_PART_DISTANCE) along its facing; validateStructure needs all four.
// An energy injector faces it the same way.
const reactor = {
  key: `${DE}reactorCore@0`,
  display: "Draconic Reactor",
  mod: "DraconicEvolution",
  from: "Draconic Evolution",
  source: "com.brandon3055.draconicevolution.common.tileentities.multiblocktiles.reactor.TileReactorCore",
  sizes: "from `distance`: [2d+1, d+1, 2d+1] with the injector below, [2d+1, 1, 2d+1] without",
  defaultSize: [9, 5, 9],
  options: [
    { name: "distance", min: 2, max: 10, default: 4, doc: "stabilizers' (and the injector's) distance from the core" },
    { name: "injector", values: [true, false], default: true, doc: "an energy injector under the core, facing up" },
  ],
  refs: () => [`${DE}reactorCore@0`, `${DE}reactorStabilizer@0`, `${DE}reactorEnergyInjector@0`],
  build(size, o = {}) {
    const problems = [];
    let d = int(o.distance, 4);
    if (d < 2 || d > 10) { problems.push(`Draconic Reactor distance must be 2–10, not ${d}`); d = Math.min(10, Math.max(2, d)); }
    const inj = bool(o.injector, true);
    if (size) problems.push("Draconic Reactor: its size follows from distance; size is ignored");
    const cy = inj ? d : 0;
    const g = grid();
    g.set(d, cy, d, `${DE}reactorCore@0`);
    // Each stabilizer's front faces the core.
    g.set(2 * d, cy, d, `${DE}reactorStabilizer@0`, FRONT.west);
    g.set(0, cy, d, `${DE}reactorStabilizer@0`, FRONT.east);
    g.set(d, cy, 2 * d, `${DE}reactorStabilizer@0`, FRONT.north);
    g.set(d, cy, 0, `${DE}reactorStabilizer@0`, FRONT.south);
    if (inj) g.set(d, 0, d, `${DE}reactorEnergyInjector@0`);
    return { size: [2 * d + 1, cy + 1, 2 * d + 1], cells: g.list(), problems };
  },
};

// ---- SGCraft Stargate ---------------------------------------------------------------
//
// gcewing.sg.blocks.SGBaseBlock.pattern (SGCraft 1.4.15-GTNH): a 5x5 upright
// ring around the base, read top row first (1 ring block, 2 chevron block,
// 0 not checked; the base is the bottom middle):
//   2 1 2 1 2 / 1 0 0 0 1 / 2 0 0 0 2 / 1 0 0 0 1 / 2 1 B 1 2
// The gate stands across the base's facing: facing north, it lies in x-y.

const stargate = {
  key: "SGCraft:stargateBase@0",
  display: "Stargate",
  mod: "SGCraft",
  from: "SGCraft",
  source: "gcewing.sg.blocks.SGBaseBlock (pattern)",
  sizes: "[5, 5, 1]; [5, 5, 4] with the dialling device",
  defaultSize: [5, 5, 1],
  options: [
    { name: "dhd", values: [false, true], default: false, doc: "a Stargate controller (DHD) 3 blocks in front of the base, facing it" },
  ],
  refs: () => ["SGCraft:stargateBase@0", "SGCraft:stargateRing@0", "SGCraft:stargateRing@1", "SGCraft:stargateController@0"],
  build(size, o = {}) {
    const problems = [];
    const dhd = bool(o.dhd, false);
    const want = dhd ? "5,5,4" : "5,5,1";
    if (size && size.join() !== want) problems.push(`Stargate is [${want.split(",").join(", ")}]${dhd ? " with its dialling device" : ""}`);
    const P = ["21212", "10001", "20002", "10001", "21012"];
    const g = grid();
    const z = dhd ? 3 : 0; // the gate at the back, the DHD in front (north)
    for (let row = 0; row < 5; row++) for (let x = 0; x < 5; x++) {
      const y = 4 - row, v = P[row][x];
      if (row === 4 && x === 2) g.set(x, y, z, "SGCraft:stargateBase@0", FRONT.north);
      else if (v === "1") g.set(x, y, z, "SGCraft:stargateRing@0");
      else if (v === "2") g.set(x, y, z, "SGCraft:stargateRing@1");
    }
    if (dhd) g.set(2, 0, 0, "SGCraft:stargateController@0", FRONT.south);
    return { size: [5, 5, dhd ? 4 : 1], cells: g.list(), problems };
  },
};

// ---- Galacticraft pads -------------------------------------------------------------
//
// micdoodle8.mods.galacticraft.core.tile.TileEntityLandingPadSingle: nine
// single pads in a 3x3 merge into one full launch pad (meta 0); the buggy
// fuelling pad (meta 1) works the same way. Place the nine singles.

const gcPad = (meta, display) => ({
  key: `GalacticraftCore:tile.landingPad@${meta}`,
  display,
  mod: "GalacticraftCore",
  from: "Galacticraft",
  source: "micdoodle8.mods.galacticraft.core.tile.TileEntityLandingPadSingle",
  sizes: "[3, 1, 3]",
  defaultSize: [3, 1, 3],
  options: [],
  refs: () => [`GalacticraftCore:tile.landingPad@${meta}`],
  build(size) {
    const problems = [];
    if (size && size.join() !== "3,1,3") problems.push(`${display} is always [3, 1, 3]`);
    const g = grid();
    for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) g.set(x, 0, z, `GalacticraftCore:tile.landingPad@${meta}`);
    return { size: [3, 1, 3], cells: g.list(), problems };
  },
});

// ---- Vanilla ---------------------------------------------------------------------------
//
// net.minecraft.tileentity.TileEntityBeacon (pyramid levels): levels 1..4, each
// a (2k+1)² layer k below the beacon of iron, gold, diamond or emerald blocks
// (any mix).
// net.minecraft.block.BlockPortal.Size (1.7.10): an obsidian frame whose
// inside is 2..21 wide and 3..21 high; the four corners are not checked.

const BEACON_BLOCKS = { iron: "minecraft:iron_block@0", gold: "minecraft:gold_block@0", diamond: "minecraft:diamond_block@0", emerald: "minecraft:emerald_block@0" };

const beacon = {
  key: "minecraft:beacon@0",
  display: "Beacon",
  mod: "minecraft",
  from: "Minecraft",
  source: "net.minecraft.tileentity.TileEntityBeacon",
  sizes: "from `levels`: [2k+1, k+1, 2k+1] for k = 1–4",
  defaultSize: [9, 5, 9],
  options: [
    { name: "levels", min: 1, max: 4, default: 4, doc: "pyramid levels" },
    { name: "block", values: Object.keys(BEACON_BLOCKS), default: "iron", doc: "pyramid block" },
  ],
  refs: () => ["minecraft:beacon@0", ...Object.values(BEACON_BLOCKS)],
  build(size, o = {}) {
    const problems = [];
    let k = int(o.levels, 4);
    if (k < 1 || k > 4) { problems.push(`Beacon levels must be 1–4, not ${k}`); k = Math.min(4, Math.max(1, k)); }
    const block = BEACON_BLOCKS[o.block ?? "iron"];
    if (!block) problems.push(`Beacon block "${o.block}" is not one of ${Object.keys(BEACON_BLOCKS).join(", ")}`);
    if (size && size.join() !== [2 * k + 1, k + 1, 2 * k + 1].join()) problems.push(`Beacon: its size follows from levels (${k} levels: [${2 * k + 1}, ${k + 1}, ${2 * k + 1}]); size is ignored`);
    const g = grid();
    for (let level = 1; level <= k; level++) {
      const y = k - level;
      for (let x = k - level; x <= k + level; x++) for (let z = k - level; z <= k + level; z++) g.set(x, y, z, block ?? BEACON_BLOCKS.iron);
    }
    g.set(k, k, k, "minecraft:beacon@0");
    return { size: [2 * k + 1, k + 1, 2 * k + 1], cells: g.list(), problems };
  },
};

const netherPortal = {
  key: "minecraft:portal@0",
  display: "Nether Portal",
  mod: "minecraft",
  from: "Minecraft",
  source: "net.minecraft.block.BlockPortal$Size",
  sizes: "[4–23, 5–23, 1] (frame included)",
  defaultSize: [4, 5, 1],
  options: [
    { name: "corners", values: [true, false], default: true, doc: "obsidian in the frame corners (not needed)" },
  ],
  refs: () => ["minecraft:obsidian@0"],
  build(size, o = {}) {
    const problems = [];
    let [w, h, l] = (size ?? this.defaultSize).map(v => int(v, 1));
    if (w < 4 || w > 23) { problems.push(`Nether Portal width must be 4–23, not ${w}`); w = Math.min(23, Math.max(4, w)); }
    if (h < 5 || h > 23) { problems.push(`Nether Portal height must be 5–23, not ${h}`); h = Math.min(23, Math.max(5, h)); }
    if (l !== 1) problems.push("Nether Portal is one block thick (length 1)");
    const corners = bool(o.corners, true);
    const g = grid();
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      const ex = x === 0 || x === w - 1, ey = y === 0 || y === h - 1;
      if (!ex && !ey) continue;
      if (ex && ey && !corners) continue;
      g.set(x, y, 0, "minecraft:obsidian@0");
    }
    return { size: [w, h, 1], cells: g.list(), problems };
  },
};

// ---- Thaumcraft 4 (formed with a wand) ------------------------------------------------
//
// thaumcraft.common.items.wands.WandManager (Thaumcraft 4.2.3.5). These build
// the blocks as placed before the wand forms them, which is what a schematic
// holds; wand the marked block in game.
//  - fitInfusionAltar: runic matrix two above an arcane pedestal; arcane stone
//    bricks on the four bottom corners, arcane stone on the four middle
//    corners; the rest air. Infusion pedestals go around, at the pedestal's level.
//  - fitArcaneFurnace (Infernal Furnace): 3x3x3, nether brick corners,
//    obsidian edges and floor centre, lava in the middle, air at the top centre,
//    iron bars in one middle-layer side centre (the front).
//  - createThaumatorium: a crucible with two alchemical constructs on it.
//  - createAdvancedAlchemicalFurnace: an alchemical furnace ringed by advanced
//    alchemical constructs; above, arcane alembics on the corners and
//    alchemical constructs on the edges.

// net.minecraft.item.ItemEnderEye.onItemUse: twelve frames round a 3x3 hole,
// three a side, corners empty, each facing in, all with an eye. A frame's
// meta is the Direction it faces (BlockEndPortalFrame.onBlockPlacedBy: 0
// south, 1 west, 2 north, 3 east); eyes (meta | 4) go in in game.
const END_FRAME = "minecraft:end_portal_frame";
const endPortal = {
  key: `${END_FRAME}@0`,
  display: "End Portal",
  mod: "minecraft",
  from: "Minecraft",
  source: "net.minecraft.item.ItemEnderEye",
  sizes: "[5, 1, 5]",
  defaultSize: [5, 1, 5],
  options: [],
  refs: () => [0, 1, 2, 3].map(m => `${END_FRAME}@${m}`),
  build(size) {
    const problems = [];
    if (size && size.join() !== "5,1,5") problems.push("End Portal is always [5, 1, 5]");
    const g = grid();
    for (let i = 1; i <= 3; i++) {
      g.set(i, 0, 0, `${END_FRAME}@0`); // north side faces south
      g.set(i, 0, 4, `${END_FRAME}@2`); // south side faces north
      g.set(0, 0, i, `${END_FRAME}@3`); // west side faces east
      g.set(4, 0, i, `${END_FRAME}@1`); // east side faces west
    }
    return { size: [5, 1, 5], cells: g.list(), problems };
  },
};

const TC = "Thaumcraft:";

const infusionAltar = {
  key: `${TC}blockStoneDevice@2`,
  display: "Infusion Altar",
  mod: "Thaumcraft",
  from: "Thaumcraft",
  source: "thaumcraft.common.items.wands.WandManager.fitInfusionAltar",
  sizes: "[3, 3, 3]; with pedestals [2r+1, 3, 2r+1]",
  defaultSize: [3, 3, 3],
  options: [
    { name: "pedestals", min: 0, max: 12, default: 0, doc: "arcane pedestals around the altar at its pedestal's level (N, S, E, W first, then the diagonals)" },
    { name: "radius", min: 2, max: 8, default: 3, doc: "distance of those pedestals from the centre" },
  ],
  refs: () => [`${TC}blockStoneDevice@2`, `${TC}blockStoneDevice@1`, `${TC}blockCosmeticSolid@6`, `${TC}blockCosmeticSolid@7`],
  build(size, o = {}) {
    const problems = [];
    const n = Math.min(12, Math.max(0, int(o.pedestals, 0)));
    const r = n ? Math.min(8, Math.max(2, int(o.radius, 3))) : 1;
    if (size && size.join() !== [2 * r + 1, 3, 2 * r + 1].join()) problems.push(`Infusion Altar: its size follows from pedestals and radius ([${2 * r + 1}, 3, ${2 * r + 1}] here); size is ignored`);
    const c = r; // centre
    const g = grid();
    g.set(c, 2, c, `${TC}blockStoneDevice@2`);
    g.set(c, 0, c, `${TC}blockStoneDevice@1`);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      g.set(c + dx, 0, c + dz, `${TC}blockCosmeticSolid@7`);
      g.set(c + dx, 1, c + dz, `${TC}blockCosmeticSolid@6`);
    }
    const ring = [[0, -r], [0, r], [r, 0], [-r, 0], [r, -r], [-r, r], [r, r], [-r, -r], [-Math.ceil(r / 2), -r], [Math.ceil(r / 2), r], [r, Math.ceil(r / 2)], [-r, -Math.ceil(r / 2)]];
    for (const [dx, dz] of ring.slice(0, n)) g.set(c + dx, 0, c + dz, `${TC}blockStoneDevice@1`);
    return { size: [2 * r + 1, 3, 2 * r + 1], cells: g.list(), problems };
  },
};

const infernalFurnace = {
  key: `${TC}blockArcaneFurnace@0`,
  display: "Infernal Furnace",
  mod: "Thaumcraft",
  from: "Thaumcraft",
  source: "thaumcraft.common.items.wands.WandManager.fitArcaneFurnace",
  sizes: "[3, 3, 3]",
  defaultSize: [3, 3, 3],
  options: [],
  refs: () => ["minecraft:nether_brick@0", "minecraft:obsidian@0", "minecraft:lava@0", "minecraft:iron_bars@0"],
  build(size) {
    const problems = [];
    if (size && size.join() !== "3,3,3") problems.push("Infernal Furnace is always [3, 3, 3]");
    const g = grid();
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) {
      const corner = x !== 1 && z !== 1, centre = x === 1 && z === 1;
      if (corner) g.set(x, y, z, "minecraft:nether_brick@0");
      else if (!centre) g.set(x, y, z, y === 1 && x === 1 && z === 0 ? "minecraft:iron_bars@0" : "minecraft:obsidian@0");
      else if (y === 0) g.set(x, y, z, "minecraft:obsidian@0");
      else if (y === 1) g.set(x, y, z, "minecraft:lava@0");
    }
    return { size: [3, 3, 3], cells: g.list(), problems };
  },
};

const thaumatorium = {
  key: `${TC}blockMetalDevice@10`,
  display: "Thaumatorium",
  mod: "Thaumcraft",
  from: "Thaumcraft",
  source: "thaumcraft.common.items.wands.WandManager.createThaumatorium",
  sizes: "[1, 3, 1]",
  defaultSize: [1, 3, 1],
  options: [],
  refs: () => [`${TC}blockMetalDevice@0`, `${TC}blockMetalDevice@9`],
  build(size) {
    const problems = [];
    if (size && size.join() !== "1,3,1") problems.push("Thaumatorium is always [1, 3, 1]");
    const g = grid();
    g.set(0, 0, 0, `${TC}blockMetalDevice@0`);
    g.set(0, 1, 0, `${TC}blockMetalDevice@9`);
    g.set(0, 2, 0, `${TC}blockMetalDevice@9`);
    return { size: [1, 3, 1], cells: g.list(), problems };
  },
};

// thaumcraft.common.items.wands.WandManager.fitNodeJar: a 3x3x3 of glass
// around an aura node, wooden slabs (any "slabWood") on top. The node is
// the world's, so the middle is left empty: build this around one.
const nodeJar = {
  key: `${TC}blockJar@2`,
  display: "Node in a Jar (forming)",
  mod: "Thaumcraft",
  from: "Thaumcraft",
  source: "thaumcraft.common.items.wands.WandManager.fitNodeJar",
  sizes: "[3, 4, 3] around an aura node",
  defaultSize: [3, 4, 3],
  options: [],
  refs: () => ["minecraft:glass@0", "minecraft:wooden_slab@0"],
  build(size) {
    const problems = [];
    if (size && size.join() !== "3,4,3") problems.push("Node in a Jar is always [3, 4, 3]");
    const g = grid();
    for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) {
      if (y === 3) g.set(x, y, z, "minecraft:wooden_slab@0");
      else if (!(y === 1 && x === 1 && z === 1)) g.set(x, y, z, "minecraft:glass@0");
    }
    return { size: [3, 4, 3], cells: g.list(), problems };
  },
};

const advancedAlchemicalFurnace = {
  key: `${TC}blockAlchemyFurnace@0`,
  display: "Advanced Alchemical Furnace",
  mod: "Thaumcraft",
  from: "Thaumcraft",
  source: "thaumcraft.common.items.wands.WandManager.createAdvancedAlchemicalFurnace",
  sizes: "[3, 2, 3]",
  defaultSize: [3, 2, 3],
  options: [],
  refs: () => [`${TC}blockStoneDevice@0`, `${TC}blockMetalDevice@1`, `${TC}blockMetalDevice@3`, `${TC}blockMetalDevice@9`],
  build(size) {
    const problems = [];
    if (size && size.join() !== "3,2,3") problems.push("Advanced Alchemical Furnace is always [3, 2, 3]");
    const g = grid();
    for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) {
      const centre = x === 1 && z === 1, corner = x !== 1 && z !== 1;
      g.set(x, 0, z, centre ? `${TC}blockStoneDevice@0` : `${TC}blockMetalDevice@3`);
      if (!centre) g.set(x, 1, z, corner ? `${TC}blockMetalDevice@1` : `${TC}blockMetalDevice@9`);
    }
    return { size: [3, 2, 3], cells: g.list(), problems };
  },
};

// ---- Blood Magic rituals ---------------------------------------------------------------
//
// Every ritual in AlchemicalWizardry.initRituals, with the stones its
// RitualEffect.getRitualComponentList() asks for, read from the jar by
// scripts/extract-bloodmagic-rituals.mjs into bloodmagic-rituals.json. The
// master ritual stone is at the layout's 0,0,0; each stone is a ritual stone
// whose meta is its element (0 blank, 1 water, 2 fire, 3 earth, 4 air, 5 dusk,
// 6 dawn). Rituals check all four turns, so any facing works.

const RITUAL_STONE = "AWWayofTime:ritualStone", MASTER_STONE = "AWWayofTime:masterStone@0";
const RITUAL_ELEMENT = ["blank", "water", "fire", "earth", "air", "dusk", "dawn"];

function ritual({ key, name, crystal, crystalNote, effect, components }) {
  const lo = [0, 0, 0], hi = [0, 0, 0];
  for (const c of components) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], c[i]); hi[i] = Math.max(hi[i], c[i]); }
  const size = [0, 1, 2].map(i => hi[i] - lo[i] + 1);
  const counts = {};
  for (const c of components) counts[RITUAL_ELEMENT[c[3]]] = (counts[RITUAL_ELEMENT[c[3]]] ?? 0) + 1;
  const stones = Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(", ");
  return {
    key: `AWWayofTime:masterStone/${key}`,
    display: name,
    mod: "AWWayofTime",
    from: "Blood Magic",
    source: `WayofTime.alchemicalWizardry.common.rituals.${effect}`,
    sizes: `[${size.join(", ")}]: master ritual stone and ${components.length} ritual stones (${stones}); ${crystal === 1 ? "weak" : "awakened"} activation crystal${crystalNote ? ` (${crystalNote})` : ""}`,
    defaultSize: size,
    options: [],
    ritual: { id: key, crystal, master: [0 - lo[0] || 0, 0 - lo[1] || 0, 0 - lo[2] || 0] },
    refs: () => [MASTER_STONE, ...new Set(components.map(c => `${RITUAL_STONE}@${c[3]}`))],
    build(want) {
      const problems = [];
      if (want && want.join() !== size.join()) problems.push(`${name} is always [${size.join(", ")}]`);
      const g = grid();
      const at = (x, y, z) => [x - lo[0], y - lo[1], z - lo[2]];
      g.set(...at(0, 0, 0), MASTER_STONE);
      for (const [x, y, z, t] of components) g.set(...at(x, y, z), `${RITUAL_STONE}@${t}`);
      return { size, cells: g.list(), problems };
    },
  };
}
const RITUALS = BLOODMAGIC_RITUALS.rituals.map(ritual);

// ---- Witchery altar ----------------------------------------------------------------------
//
// com.emoniph.witchery.blocks.BlockAltar.updateMultiblock: six altar blocks,
// each with two or three altar neighbours (north, south, east, west): a 3x2
// or 2x3 rectangle. TileEntityAltar.updateArtifacts counts one of each
// augment on top: a skull, a candelabra or torch, a chalice (and placed
// items, which carry NBT and are left to the player).

const witcheryAltar = {
  key: "witchery:altar@0",
  display: "Witchery Altar",
  mod: "witchery",
  from: "Witchery",
  source: "com.emoniph.witchery.blocks.BlockAltar",
  sizes: "[3, 1, 2] or [2, 1, 3]; [.., 2, ..] with augments on top",
  defaultSize: [3, 1, 2],
  options: [
    { name: "head", values: [false, true], default: false, doc: "a skull on top (skeleton +1, wither +2, player +3 power and recharge; the type is set in game)" },
    { name: "candle", values: ["none", "candelabra", "torch"], default: "none", doc: "candelabra +2 recharge, torch +1" },
    { name: "chalice", values: [false, true], default: false, doc: "chalice +1 power (+2 filled with redstone soup)" },
  ],
  refs: () => ["witchery:altar@0", "minecraft:skull@1", "witchery:candelabra@0", "minecraft:torch@0", "witchery:chalice@0"],
  build(size, o = {}) {
    const problems = [];
    let [w, , l] = size ?? this.defaultSize;
    if (!((w === 3 && l === 2) || (w === 2 && l === 3))) { problems.push(`Witchery Altar is 3 by 2 (or 2 by 3) blocks, not ${w} by ${l}`); [w, l] = [3, 2]; }
    const g = grid();
    for (let x = 0; x < w; x++) for (let z = 0; z < l; z++) g.set(x, 0, z, "witchery:altar@0");
    const tops = [];
    if (bool(o.head, false)) tops.push(["minecraft:skull@1", FRONT.north]);
    const candle = o.candle ?? "none";
    if (candle === "candelabra") tops.push(["witchery:candelabra@0"]);
    else if (candle === "torch") tops.push(["minecraft:torch@0"]);
    else if (candle !== "none") problems.push(`Witchery Altar: candle is none, candelabra or torch, not "${candle}"`);
    if (bool(o.chalice, false)) tops.push(["witchery:chalice@0"]);
    const spots = w === 3 ? [[1, 0], [0, 0], [2, 0]] : [[0, 1], [0, 0], [0, 2]];
    tops.forEach(([ref, turn], i) => g.set(spots[i][0], 1, spots[i][1], ref, turn));
    return { size: [w, tops.length ? 2 : 1, l], cells: g.list(), problems };
  },
};

// ---- Thaumic Horizons --------------------------------------------------------------------
//
// com.kentington.thaumichorizons.common.items.WandManagerTH.fitVat (Curative
// Vat): 3x4x3. Top and bottom layers greatwood planks with an alchemical
// construct in the middle; the two layers between are glass around water.
// Wand it to form.

const curativeVat = {
  key: "ThaumicHorizons:vat@0",
  display: "Curative Vat",
  mod: "ThaumicHorizons",
  from: "Thaumic Horizons",
  source: "com.kentington.thaumichorizons.common.items.WandManagerTH.fitVat",
  sizes: "[3, 4, 3]",
  defaultSize: [3, 4, 3],
  options: [],
  refs: () => [`${TC}blockWoodenDevice@6`, `${TC}blockMetalDevice@9`, "minecraft:glass@0", "minecraft:water@0"],
  build(size) {
    const problems = [];
    if (size && size.join() !== "3,4,3") problems.push("Curative Vat is always [3, 4, 3]");
    const g = grid();
    for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) {
      const centre = x === 1 && z === 1, shell = y === 0 || y === 3;
      g.set(x, y, z, shell ? (centre ? `${TC}blockMetalDevice@9` : `${TC}blockWoodenDevice@6`) : (centre ? "minecraft:water@0" : "minecraft:glass@0"));
    }
    return { size: [3, 4, 3], cells: g.list(), problems };
  },
};

// ---- Gadomancy ---------------------------------------------------------------------------
//
// makeo.gadomancy.common.registration.RegisteredMultiblocks (the "incomplete"
// patterns are what is built; a wand turns them into the complete ones):
//  - Node Manipulator: the manipulator with a randomization focus on it, ancient
//    stone pedestals on the four diagonals and ancient stone on top of them.
//  - Eldritch Portal Creator: the same with a redirection focus.
//  - Aura Pylon: the peak on top of a column of pylons, three at least to
//    form (auraPylonPattern); TileAuraPylon then runs from the top pylon (the
//    master) down to the bottom one (the essentia input), any height.

const GD = "gadomancy:";
const nodeManipulator = (focusMeta, keySuffix, display) => ({
  key: `${GD}BlockNodeManipulator@5${keySuffix}`,
  display,
  mod: "gadomancy",
  from: "Gadomancy",
  source: "makeo.gadomancy.common.registration.RegisteredMultiblocks",
  sizes: "[3, 2, 3]",
  defaultSize: [3, 2, 3],
  options: [],
  refs: () => [`${GD}BlockNodeManipulator@5`, `${GD}BlockStoneMachine@${focusMeta}`, `${TC}blockCosmeticSolid@15`, `${TC}blockCosmeticSolid@11`],
  build(size) {
    const problems = [];
    if (size && size.join() !== "3,2,3") problems.push(`${display} is always [3, 2, 3]`);
    const g = grid();
    g.set(1, 0, 1, `${GD}BlockNodeManipulator@5`);
    g.set(1, 1, 1, `${GD}BlockStoneMachine@${focusMeta}`);
    for (const [x, z] of [[0, 0], [2, 0], [0, 2], [2, 2]]) {
      g.set(x, 0, z, `${TC}blockCosmeticSolid@15`);
      g.set(x, 1, z, `${TC}blockCosmeticSolid@11`);
    }
    return { size: [3, 2, 3], cells: g.list(), problems };
  },
});

const auraPylon = {
  key: `${GD}BlockAuraPylon@1`,
  display: "Aura Pylon",
  mod: "gadomancy",
  from: "Gadomancy",
  source: "makeo.gadomancy.common.blocks.tiles.TileAuraPylon",
  sizes: "[1, pylons + 1, 1], pylons 3 or more",
  defaultSize: [1, 4, 1],
  options: [],
  refs: () => [`${GD}BlockAuraPylon@0`, `${GD}BlockAuraPylon@1`],
  build(size) {
    const problems = [];
    let h = size ? size[1] : 4;
    if (size && (size[0] !== 1 || size[2] !== 1)) problems.push("Aura Pylon is one block wide");
    if (h < 4) { problems.push(`Aura Pylon needs 3 pylons under the peak: height 4 or more, not ${h}`); h = 4; }
    const g = grid();
    for (let y = 0; y < h - 1; y++) g.set(0, y, 0, `${GD}BlockAuraPylon@0`);
    g.set(0, h - 1, 0, `${GD}BlockAuraPylon@1`);
    return { size: [1, h, 1], cells: g.list(), problems };
  },
};

// ---- Botania: Gaia Guardian -------------------------------------------------------------
//
// vazkii.botania.common.entity.EntityDoppleganger.spawn: an active beacon
// with four Gaia pylons (Botania:pylon meta 2) at PYLON_LOCATIONS, (±4, +1, ±4)
// from the beacon. The fight also needs an open arena of radius 12 around
// the beacon (RANGE; "badArena" otherwise), which is space, not blocks.

const gaiaRitual = {
  key: "Botania:pylon@2",
  display: "Gaia Guardian Ritual",
  mod: "Botania",
  from: "Botania",
  source: "vazkii.botania.common.entity.EntityDoppleganger",
  sizes: "from `levels`: [9, levels + 2, 9] (beacon pyramid of 1–4 levels); keep 12 blocks clear around the beacon",
  defaultSize: [9, 3, 9],
  options: [
    { name: "levels", min: 1, max: 4, default: 1, doc: "beacon pyramid levels" },
    { name: "block", values: Object.keys(BEACON_BLOCKS), default: "iron", doc: "pyramid block" },
  ],
  refs: () => ["Botania:pylon@2", "minecraft:beacon@0", ...Object.values(BEACON_BLOCKS)],
  build(size, o = {}) {
    const problems = [];
    let k = int(o.levels, 1);
    if (k < 1 || k > 4) { problems.push(`Gaia Guardian Ritual levels must be 1–4, not ${k}`); k = Math.min(4, Math.max(1, k)); }
    const block = BEACON_BLOCKS[o.block ?? "iron"];
    if (!block) problems.push(`Gaia Guardian Ritual block "${o.block}" is not one of ${Object.keys(BEACON_BLOCKS).join(", ")}`);
    const c = 4, h = k + 2;
    if (size && size.join() !== [9, h, 9].join()) problems.push(`Gaia Guardian Ritual: its size follows from levels ([9, ${h}, 9] here); size is ignored`);
    const g = grid();
    for (let level = 1; level <= k; level++) {
      const y = k - level;
      for (let x = c - level; x <= c + level; x++) for (let z = c - level; z <= c + level; z++) g.set(x, y, z, block ?? BEACON_BLOCKS.iron);
    }
    g.set(c, k, c, "minecraft:beacon@0");
    for (const [dx, dz] of [[4, 4], [4, -4], [-4, 4], [-4, -4]]) g.set(c + dx, k + 1, c + dz, "Botania:pylon@2");
    return { size: [9, h, 9], cells: g.list(), problems };
  },
};

export const BUILDERS = [smeltery, ...TANKS.map(railcraftTank), steamTurbine, ic2Reactor, ic2FluidReactor, ae2Cpu, ae2Bridge, ae2Spatial, alveary, energyCore, reactor, stargate,
  gcPad(0, "Rocket Launch Pad"), gcPad(1, "Buggy Fueling Pad"), beacon, netherPortal, endPortal,
  infusionAltar, infernalFurnace, thaumatorium, advancedAlchemicalFurnace, nodeJar, ...RITUALS,
  witcheryAltar, curativeVat,
  nodeManipulator(0, "", "Node Manipulator"), nodeManipulator(3, "/portal", "Eldritch Portal Creator"), auraPylon,
  gaiaRitual];

const byKey = new Map(BUILDERS.map(b => [b.key, b]));
export function findBuilder(key) {
  return byKey.get(key);
}

/** Every block any builder may place. */
export function builderRefs() {
  return [...new Set(BUILDERS.flatMap(b => b.refs()))].sort();
}
