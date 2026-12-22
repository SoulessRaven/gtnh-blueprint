// Turns a BlueprintDump zip (unpacked) into the library's block catalog and
// texture atlas:
//   src/generated/catalog.json  key "registry:name@meta" -> block info
//   src/generated/atlas.png     every face texture, downscaled to 16x16
//   src/generated/atlas.webp    the same, lossless WebP: what the bundle inlines
//
// Only blocks a building can use are kept: no tile entities, no fluids or
// plants or redstone parts, a known shape, and every face texture found.
//
// Blocks that only appear inside multiblock machines (multiblocks/*.json, from
// scripts/build-multiblocks.mjs, and the built machines of src/core/builders.js) are added too, in a separate `machines` table
// that the palette and search leave out, plus composed GregTech machine faces
// (`gt`: "mID/facing" -> six atlas tiles).
//
// usage: node scripts/build-catalog.mjs [../data/dump-2.9.2] [../data/multiblocks-2.9.2] [../data/extras-2.9.2] [../data/machines-2.9.2] [../data/pipes-2.9.2] [--fresh-atlas]
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { PNG } from "pngjs";
import { builderRefs } from "../src/core/builders.js";
import { topLevelEntries } from "../src/core/snbt.js";
import { stripOwner } from "./lib/strip-owner.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2).filter(a => !a.startsWith("--"));
const dumpDir = args[0] ?? join(here, "../../data/dump-2.9.2");
const mbDir = args[1] ?? join(here, "../../data/multiblocks-2.9.2");
// Textures read from mod jars for block states the dumps never placed
// (scripts/extract-bloodmagic-rituals.mjs writes the ritual stones here).
const extrasDir = args[2] ?? join(here, "../../data/extras-2.9.2");
// The single-block machine dump (/blueprintmachines): every GregTech machine
// and every other block with a tile entity, placed facing each way.
const machinesDir = args[3] ?? join(here, "../../data/machines-2.9.2");
// GregTech's pipes, cables and wires (/blueprintmachines start pipes).
const pipesDir = args[4] ?? join(here, "../../data/pipes-2.9.2");
// GregTech frame boxes (/blueprintframes): one block, metadata = material ID.
const framesDir = args[5] ?? join(here, "../../data/frames-2.9.2");
// Logistics Pipes (scripts/extract-lp.py).
const lpDir = join(here, "../../data/lp-2.9.2");
const lpData = existsSync(join(lpDir, "lp.json")) ? JSON.parse(readFileSync(join(lpDir, "lp.json"), "utf8")) : null;
// AE2 cables and parts (scripts/extract-ae2.py).
const ae2Dir = join(here, "../../data/ae2-2.9.2");
const ae2Data = existsSync(join(ae2Dir, "ae2.json")) ? JSON.parse(readFileSync(join(ae2Dir, "ae2.json"), "utf8")) : null;
// Earliest stage per item (scripts/compute-tiers.mjs over the /blueprintrecipes dump).
const tiersFile = join(here, "../../data/recipes-2.9.2/tiers.json");
const tierItems = existsSync(tiersFile) ? JSON.parse(readFileSync(tiersFile, "utf8")).items : {};
const tierByName = new Map();
for (const [k, [s]] of Object.entries(tierItems)) { const n = k.slice(0, k.lastIndexOf("@")); if (!tierByName.has(n) || s < tierByName.get(n)) tierByName.set(n, s); }
/** The stage (0 Stone, 1 Steam, 2 LV ... 15 MAX) of a block or machine key; a meta the recipes never name takes its block's cheapest. */
function stageOf(key) {
  const gt = /^gregtech:(\d+)$/.exec(key);
  const k = gt ? `gregtech:gt.blockmachines@${gt[1]}` : key.includes("@") ? key : `${key}@0`;
  const hit = tierItems[k];
  if (hit) return { stage: hit[0] };
  if (gt) return {};
  // Storage Drawers in the add-on woods (Misc, Forestry, Natura, Biomes O' Plenty): the dump has
  // no recipe that makes them, and they are the oak drawer of the same shape in another wood.
  const wood = /^StorageDrawers[A-Za-z]+:(full|half)Drawers([124])/.exec(k);
  if (wood && !tierByName.has(k.slice(0, k.lastIndexOf("@")))) return stageOf(`StorageDrawers:${wood[1]}Drawers${wood[2]}@0`);
  const s = tierByName.get(k.slice(0, k.lastIndexOf("@")));
  return s === undefined ? {} : { stage: s };
}
const mbOut = join(here, "../multiblocks");
const outDir = join(here, "../src/generated");
mkdirSync(outDir, { recursive: true });

const variants = JSON.parse(readFileSync(join(dumpDir, "blocks.json"), "utf8"));

const SHAPES = new Set(["cube", "slab", "stairs", "pillar", "pane", "wall", "fence", "fencegate",
  "door", "trapdoor", "carpet", "torch", "ladder"]);
const SKIP_MATERIAL = new Set(["water", "lava", "fire", "portal", "web", "cake", "plants", "vine",
  "tnt", "piston", "dragonEgg"]);
// Blocks that pass every test below but are no building block: their own
// renderer draws a post, pipe or pedestal while the item reports a full cube,
// or they explode, move, or are invisible.
const SKIP_NAMES = new Set([
  "BuildCraft|Factory:plainPipeBlock",
  "IC2:blockDynamite", "IC2:blockDynamiteRemote", "IC2:blockITNT", "IC2:blockFenceIron",
  "IC2:blockMiningPipe", "IC2:blockMiningTip", "IC2:blockRubber",
  "Railcraft:post.metal", "Railcraft:post.metal.platform", "Railcraft:lantern.stone",
  "Railcraft:frame", "Railcraft:track.elevator",
  "TwilightForest:tile.TFTrophyPedestal", "TwilightForest:tile.Slider",
  "TwistSpaceTechnology:MetaBlock01", "sciencenotleisure:player_leash",
]);
// Light the dump can't see: blocks that give light only in a world (their
// getLightValue(world, x, y, z) override). Lapis Caelestis (Extra Utilities
// BlockGreenScreen) gives floor((r + g + b) / 3 * 15) of its colour, read from
// extrautilities-1.2.12 with javap; the user confirmed in game that it lights.
const WORLD_LIGHT = {
  "ExtraUtilities:greenscreen": [15, 7, 10, 6, 10, 5, 11, 7, 12, 10, 9, 5, 3, 2, 5, 0],
};

const MATERIAL_TAG = {
  rock: "stone", wood: "wood", iron: "metal", anvil: "metal", glass: "glass", ice: "ice",
  packedIce: "ice", ground: "earth", sand: "earth", clay: "earth", grass: "earth", cloth: "cloth",
  carpet: "cloth", leaves: "leaves", redstoneLight: "lamp", snow: "snow", craftedSnow: "snow",
};

function texturePath(icon) {
  const i = icon.indexOf(":");
  const [domain, rawPath] = i < 0 ? ["minecraft", icon] : [icon.slice(0, i), icon.slice(i + 1)];
  // The dumper writes sheet icons like "ic2:blockOreTin:1" with "_" for the
  // characters Windows file names cannot hold; older dumps kept them as is.
  for (const root of [dumpDir, mbDir, extrasDir, machinesDir, pipesDir, framesDir, ae2Dir, lpDir])
  for (const path of new Set([rawPath.replace(/[:*?"<>|]/g, "_"), rawPath]))
  for (const d of [domain, domain.toLowerCase()]) {
    const p = join(root, "textures", d, path + ".png");
    if (existsSync(p)) return p;
  }
  return null;
}

/** A display name without Minecraft formatting codes ("§b64k§r Crafting Storage"). */
const plain = s => s.replace(/\u00a7./g, "");

function shapeOf(v) {
  if (v.family === "cube" || v.family === "cube-transparent") return "cube";
  if (v.family === "other") {
    const b = v.bounds;
    return b && b.join() === "0,0,0,1,1,1" ? "cube" : null;
  }
  return SHAPES.has(v.family) ? v.family : null;
}

// ---- pick the blocks --------------------------------------------------

const picked = [];
for (const v of variants) {
  if (SKIP_NAMES.has(v.name)) continue;
  // Doors are the one family kept despite a tile entity: MalisisDoors adds
  // one for the swing animation and recreates it when the door is placed.
  if (v.hasTileEntity && v.family !== "door") continue;
  // Still water and lava sources are kept as "liquid" for pools and moats; other fluids are not building blocks.
  const liquid = (v.name === "minecraft:water" || v.name === "minecraft:lava") && v.meta === 0;
  if (SKIP_MATERIAL.has(v.material) && !liquid) continue;
  if (v.material === "circuits" && v.family !== "torch") continue;
  const shape = liquid ? "liquid" : shapeOf(v);
  if (!shape) continue;
  if (!v.icons.every(Boolean)) continue;
  const paths = v.icons.map(texturePath);
  if (!paths.every(Boolean)) continue;
  // Door items only report the lower half's textures; find the upper half's.
  if (shape === "door") {
    const upper = paths.map(p => {
      for (const [a, b] of [["lower", "upper"], ["bottom", "top"]]) {
        const q = p.replace(new RegExp(a + "(?=[^/]*$)"), b);
        if (q !== p && existsSync(q)) return q;
      }
      return p;
    });
    paths.push(...upper);
  }
  picked.push({ v, shape, paths });
}

// ---- frame boxes -------------------------------------------------------

// gt.blockframes stores the material ID as metadata, which the block dump
// (metas 0-15) mostly missed. Every frame draws the material's frameGt icon
// (for most materials the shared NONE one) tinted with the material colour,
// so a one-layer frame is that texture plus the block tint; one with an
// untinted overlay (fiery, nuclear, some custom materials) is a composed tile.
const frameList = existsSync(join(framesDir, "frames.json")) ? JSON.parse(readFileSync(join(framesDir, "frames.json"), "utf8")) : [];
const frameTextures = existsSync(join(framesDir, "gt-textures.json")) ? JSON.parse(readFileSync(join(framesDir, "gt-textures.json"), "utf8")) : {};
const framesSkipped = [];
if (frameList.length) {
  for (let i = picked.length - 1; i >= 0; i--) if (picked[i].v.name === "gregtech:gt.blockframes") picked.splice(i, 1);
  for (const f of frameList) {
    const layers = (frameTextures[f.faces]?.[2] ?? []).map(l => ({ path: texturePath(l.icon), tint: l.tint })).filter(l => l.path);
    if (!layers.length) { framesSkipped.push(f.display); continue; }
    const one = layers.length === 1;
    const src = one ? layers[0].path : { layers: layers.map(l => (l.tint && l.tint.toLowerCase() !== "#ffffff" ? l : { path: l.path })) };
    picked.push({
      v: { name: "gregtech:gt.blockframes", meta: f.meta, display: f.display, opaque: false, renderPass: 0, light: 0,
        color: one ? layers[0].tint : undefined, frame: f.material ?? true },
      shape: "cube", paths: Array(6).fill(src),
    });
  }
}

// ---- multiblock-only blocks ---------------------------------------------

// Every block and GregTech face the converted multiblocks use.
const mbRefs = new Set(), gtKeys = new Set();
if (existsSync(mbOut)) for (const f of readdirSync(mbOut)) {
  if (!f.endsWith(".json")) continue;
  const m = JSON.parse(readFileSync(join(mbOut, f), "utf8"));
  for (const b of m.blocks) if (b !== "air") mbRefs.add(b);
  for (const t of m.tiles) if (t?.gt) gtKeys.add(t.gt);
}
// Blocks the built machines (src/core/builders.js) may place.
for (const ref of builderRefs()) mbRefs.add(ref);
const pickedKeys = new Set(picked.map(p => `${p.v.name}@${p.v.meta}`));
const byKey = new Map(variants.map(v => [`${v.name}@${v.meta}`, v]));
const readIcons = dir => existsSync(join(dir, "block-icons.json")) ? JSON.parse(readFileSync(join(dir, "block-icons.json"), "utf8")) : {};
// Every block-icons-*.json / block-names-*.json the extract-* scripts wrote.
const readAll = (dir, prefix) => existsSync(dir)
  ? Object.assign({}, ...readdirSync(dir).filter(f => f.startsWith(prefix) && f.endsWith(".json")).sort().map(f => JSON.parse(readFileSync(join(dir, f), "utf8"))))
  : {};
const extraIcons = readAll(extrasDir, "block-icons");
const blockIcons = { ...readIcons(mbDir), ...extraIcons };
const extraNames = readAll(extrasDir, "block-names");
const gtTextures = existsSync(join(mbDir, "gt-textures.json")) ? JSON.parse(readFileSync(join(mbDir, "gt-textures.json"), "utf8")) : {};
// A plain grey machine face for blocks whose texture the dumps could not save.
const FALLBACK = { fill: [90, 95, 105] };
// Metas the dumps never placed that look the same as another (only the
// facing differs): use that one's name and textures.
const SAME_AS = {
  "minecraft:end_portal_frame@1": "minecraft:end_portal_frame@0",
  "minecraft:end_portal_frame@2": "minecraft:end_portal_frame@0",
  "minecraft:end_portal_frame@3": "minecraft:end_portal_frame@0",
};
// Names for blocks the dump only knows by an untranslated key.
const NAMES = { "minecraft:skull@1": "Mob Head (on the floor)" };
const machinePicked = [];
for (const ref of [...mbRefs].sort()) {
  if (pickedKeys.has(ref) || ref.startsWith("minecraft:air")) continue;
  const v = byKey.get(ref) ?? byKey.get(SAME_AS[ref]);
  const icons = blockIcons[ref] ?? v?.icons ?? [];
  const sources = [0, 1, 2, 3, 4, 5].map(i => (icons[i] && texturePath(icons[i])) || FALLBACK);
  machinePicked.push({ ref, v, sources, missing: sources.some(s => s === FALLBACK) });
}
// GregTech faces: layers drawn bottom to top, each multiplied by its tint.
const gtSources = new Map();
for (const key of [...gtKeys].sort()) {
  const sides = gtTextures[key];
  if (!sides) continue;
  gtSources.set(key, sides.map(layers => {
    const ls = layers.map(l => ({ path: texturePath(l.icon), tint: l.tint })).filter(l => l.path);
    return ls.length ? { layers: ls } : FALLBACK;
  }));
}

// ---- single-block machines ----------------------------------------------

const FACINGS = ["north", "east", "south", "west"];
const SIDE_OF = { north: 2, south: 3, west: 4, east: 5 };
/** Faces after turning `turns` quarter turns clockwise (as multiblocks.ts turnFaces). */
const turnFaces = (f, turns) => {
  const out = f.slice();
  for (const d of FACINGS) out[SIDE_OF[FACINGS[(FACINGS.indexOf(d) + turns) % 4]]] = f[SIDE_OF[d]];
  return out;
};
const snbtEntries = topLevelEntries;

const machineList = existsSync(join(machinesDir, "machines.json")) ? JSON.parse(readFileSync(join(machinesDir, "machines.json"), "utf8")) : [];
// Which sides a power cable joins on each GregTech machine class (scripts/extract-energy-sides.py).
const energySides = existsSync(join(machinesDir, "energy-sides.json")) ? JSON.parse(readFileSync(join(machinesDir, "energy-sides.json"), "utf8")) : {};
const machineGtTextures = existsSync(join(machinesDir, "gt-textures.json")) ? JSON.parse(readFileSync(join(machinesDir, "gt-textures.json"), "utf8")) : {};
const singleSkipped = [];
const singles = []; // { entry, facings: { north: { ref, sources[6], bounds, nbt } ... } }
for (const e of machineList) {
  const P = e.placements ?? {};
  if (!P.north) { singleSkipped.push(`${e.key} ${e.display}: ${(e.errors ?? ["not placed"])[0]}`); continue; }
  if (pickedKeys.has(P.north.block)) continue; // already a plain catalog block (doors)
  const gt = e.key.startsWith("gregtech:");
  const facings = {};
  if (gt) {
    const sides = machineGtTextures[P.north.gt];
    const north = (sides ?? []).map(layers => {
      const ls = layers.map(l => ({ path: texturePath(l.icon), ...(l.tint && l.tint.toLowerCase() !== "#ffffff" ? { tint: l.tint } : {}) })).filter(l => l.path);
      return ls.length ? { layers: ls } : FALLBACK;
    });
    const src = north.length === 6 ? north : Array(6).fill(FALLBACK);
    FACINGS.forEach((f, turns) => {
      facings[f] = { ref: P.north.block, sources: turnFaces(src, turns), bounds: null, nbt: P.north.nbt };
    });
  } else {
    for (const f of FACINGS) {
      const p = P[f] ?? P.north;
      // Icons read from the jars win (the dump only saw placeholders). Some
      // blocks report dirt when they have no texture of their own (Binnie's
      // unformed alveary parts and storage): not dirt, so leave them grey.
      const icons = (extraIcons[p.block] ?? (p.icons ?? []).map(i => (i === "dirt" && !/dirt/i.test(p.block) ? null : i)));
      const b = p.bounds && p.bounds.join() !== "0,0,0,1,1,1" ? p.bounds.map(v => Math.round(v * 1000) / 1000) : null;
      facings[f] = { ref: p.block, sources: [0, 1, 2, 3, 4, 5].map(i => (icons[i] && texturePath(icons[i])) || FALLBACK), bounds: b, nbt: p.nbt };
    }
  }
  singles.push({ e, gt, facings });
}
// ---- pipes, cables and wires ---------------------------------------------
// GregTech draws every face of a pipe with one of two textures: "open" on a
// side that is connected, "closed" on one that is not (the dump checked all
// six sides look alike). Frame boxes (also pipes in code) are left out: the
// gt.blockframes blocks are the frames players build with.
const PIPE_KIND = { fluid: "fluid", item: "item", laser: "laser", data: "optical", beamline: "beam", factory: "conveyor" };
const pipeList = existsSync(join(pipesDir, "machines.json")) ? JSON.parse(readFileSync(join(pipesDir, "machines.json"), "utf8")) : [];
const pipeGtTextures = existsSync(join(pipesDir, "gt-textures.json")) ? JSON.parse(readFileSync(join(pipesDir, "gt-textures.json"), "utf8")) : {};
const pipeTile = key => {
  const layers = (pipeGtTextures[key]?.[0] ?? []).map(l => ({ path: texturePath(l.icon), ...(l.tint && l.tint.toLowerCase() !== "#ffffff" ? { tint: l.tint } : {}) })).filter(l => l.path);
  return layers.length ? { layers } : FALLBACK;
};
// Painted (GregTech spray cans): the dye colour takes the place of the tint
// on the layer GregTech colours (the material on pipe bodies and bare wire,
// the insulation on cables, the bar on TecTech and conveyor pipes); the item
// pipe restrictor and the TecTech pipe bodies keep theirs. The viewer
// multiplies a "paint base" tile, those layers untinted, by the dye. A
// cable's open end goes fully untinted (its wire too), which keeps the tile
// count down.
const KEEPS_TINT = /PIPE_RESTRICTOR|EM_DATA|EM_LASER|CC_PIPE/;
const pipePaintTile = key => {
  const layers = (pipeGtTextures[key]?.[0] ?? []).map(l => ({ path: texturePath(l.icon), ...(KEEPS_TINT.test(l.icon) && l.tint && l.tint.toLowerCase() !== "#ffffff" ? { tint: l.tint } : {}) })).filter(l => l.path);
  return layers.length ? { layers } : FALLBACK;
};
const pipesIn = [];
for (const e of pipeList) {
  const P = e.placements?.north;
  if (!e.pipe || e.pipe.kind === "frame" || !P) continue;
  const st = e.pipe.stats ?? {};
  const kind = e.pipe.kind === "cable" ? (st.mInsulated ? "cable" : "wire") : PIPE_KIND[e.pipe.kind] ?? e.pipe.kind;
  pipesIn.push({ e, P, kind, open: pipeTile(P.gtOpen), closed: pipeTile(P.gtClosed), paintOpen: pipePaintTile(P.gtOpen), paintClosed: pipePaintTile(P.gtClosed) });
}

// ---- atlas -------------------------------------------------------------

const TILE = 16;
// Atlas slots stay put between builds: src/generated/atlas-order.json keeps
// each texture's slot (its path under the repo, or a composed tile's JSON), a
// texture no longer used leaves a gap, and a new one goes at the end. So a new
// texture changes the atlas, not every face index in catalog.json and
// machines.json (which the design system publishes as separate data scripts).
// Delete the order file (or pass --fresh-atlas) to pack the atlas from scratch.
const ORDER_FILE = join(outDir, "atlas-order.json");
const REPO = join(here, "../..") + "/";
const orderKey = k => k.split(REPO).join("");
const fresh = process.argv.includes("--fresh-atlas") || !existsSync(ORDER_FILE);
const oldOrder = fresh ? [] : JSON.parse(readFileSync(ORDER_FILE, "utf8"));
const oldSlot = new Map(oldOrder.map((k, i) => [k, i]).filter(([k]) => k !== null));
const tileIndex = new Map(); // texture path, or a composed tile's JSON -> atlas index
const tiles = []; // atlas index -> tile source; a gap where an old texture is no longer used
let nextSlot = oldOrder.length;
const addTile = src => {
  const k = typeof src === "string" ? src : JSON.stringify(src);
  if (!tileIndex.has(k)) {
    const slot = oldSlot.get(orderKey(k)) ?? nextSlot++;
    tileIndex.set(k, slot);
    tiles[slot] = src;
  }
  return tileIndex.get(k);
};
for (const p of picked) for (const path of p.paths) addTile(path);
for (const p of machinePicked) p.faces = p.sources.map(addTile);
const gtFaces = {};
for (const [key, sides] of gtSources) gtFaces[key] = sides.map(addTile);
for (const m of singles) for (const f of Object.values(m.facings)) f.faces = f.sources.map(addTile);
for (const p of pipesIn) { p.openTile = addTile(p.open); p.closedTile = addTile(p.closed); }
// After every other tile, so painting adds slots at the end of the atlas.
for (const p of pipesIn) { p.paintOpenTile = addTile(p.paintOpen); p.paintClosedTile = addTile(p.paintClosed); }
// AE2 cables (one texture per colour) and parts (front, sides, back).
const aeTile = icon => { const p = texturePath(icon); if (!p) throw new Error(`AE2 texture ${icon} not found`); return addTile(p); };
// Items the pack keeps but no longer wants used, or can't make. Checked in game and in the jars
// (2026-12-14): ae2thing's deprecation tooltip, Thaumic Energistics' AEPartsEnum deprecated flag.
// The Essentia Discretizer's recipe (an IV circuit) was read from NEI by the user: the dump lacks it.
const DEPRECATED_TE = "deprecated: since 2.9.0 Thaumic Energistics carries essentia on its own channel; the ME terminals and buses handle it";
const ITEM_STATUS = {
  "ae2thing:essentia_discretizer@0": { deprecated: DEPRECATED_TE, stage: 6 /* IV */ },
  "ae2thing:infusion_interface@0": { deprecated: "deprecated in ae2thing (red tooltip in game)" },
  "ae2thing:part_thaumatorium_interface@0": { deprecated: "deprecated in ae2thing (red tooltip in game)" },
  "ae2thing:part_infusion_pattern_terminal@0": { deprecated: "deprecated in ae2thing (red tooltip in game)" },
  "thaumicenergistics:part.base@1": { deprecated: DEPRECATED_TE },
  "thaumicenergistics:part.base@4": { deprecated: DEPRECATED_TE },
  "thaumicenergistics:part.base@7": { deprecated: DEPRECATED_TE },
  "thaumicenergistics:part.base@8": { deprecated: DEPRECATED_TE },
  "ae2thing_ab:fluix_mana_pool@0": { uncraftable: true },
  "ae2thing:part_wireless_connector_terminal@0": { uncraftable: true },
};
const statusOf = key => { const s = ITEM_STATUS[key]; return s ? { ...(s.stage !== undefined ? { stage: s.stage } : {}), ...(s.deprecated ? { deprecated: s.deprecated } : {}), ...(s.uncraftable ? { uncraftable: true } : {}) } : {}; };
const ae2Out = ae2Data && {
  block: ae2Data.block, colors: ae2Data.colors, shapes: ae2Data.shapes,
  cables: ae2Data.cables.map(c => ({
    type: c.type, display: c.display, base: c.base, thickness: c.thickness, channels: c.channels,
    tiles: c.textures.map(aeTile),
    stages: ae2Data.colors.map((_, i) => stageOf(`${ae2Data.cableItem}@${c.base + i}`).stage ?? null),
  })),
  parts: ae2Data.parts.map(p => ({
    name: p.name, display: p.display, item: p.item, id: p.id, damage: p.damage, shape: p.shape,
    front: aeTile(p.front), sides: aeTile(p.sides), back: aeTile(p.back),
    ...aePartStage(p), ...statusOf(`${p.item}@${p.damage}`),
  })),
  cableItem: ae2Data.cableItem, cableItemId: ae2Data.cableItemId,
};
// Logistics Pipes: centre (with the kind's mark) and body tiles, or a request table's six faces.
const lpTile = icon => { const p = texturePath(icon); if (!p) throw new Error(`LP texture ${icon} not found`); return addTile(p); };
const lpSolidFaces = (lpData?.solid ?? []).map(b => b.faces.map(lpTile));
const lpOut = lpData && {
  block: lpData.block, tile: lpData.tile, thickness: lpData.thickness,
  pipes: lpData.pipes.map(p => ({
    name: p.name, display: p.display, item: p.item, id: p.id, kind: p.kind,
    ...(p.faces ? { faces: p.faces.map(lpTile) } : { center: lpTile(p.center), body: lpTile(p.body) }),
    ...stageOf(`${p.item}@0`),
  })),
};

/** A tile source as an image: a texture file, a solid fill, or tinted layers composed at 16x16. */
function loadTile(src) {
  if (typeof src === "string") return PNG.sync.read(readFileSync(src));
  const img = { width: TILE, height: TILE, data: new Uint8Array(TILE * TILE * 4) };
  if (src.fill) {
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const edge = x === 0 || y === 0 || x === TILE - 1 || y === TILE - 1;
      const o = (y * TILE + x) * 4;
      src.fill.forEach((c, i) => { img.data[o + i] = edge ? c * 0.7 : c; });
      img.data[o + 3] = 255;
    }
    return img;
  }
  for (const l of src.layers) {
    const p = PNG.sync.read(readFileSync(l.path));
    const size = Math.min(p.width, p.height), step = size / TILE;
    const t = l.tint ? [1, 3, 5].map(i => parseInt(l.tint.slice(i, i + 2), 16) / 255) : [1, 1, 1];
    for (let ty = 0; ty < TILE; ty++) for (let tx = 0; tx < TILE; tx++) {
      let r = 0, g = 0, b = 0, a = 0, c = 0;
      for (let y = Math.floor(ty * step); y < Math.floor((ty + 1) * step); y++)
        for (let x = Math.floor(tx * step); x < Math.floor((tx + 1) * step); x++) {
          const i = (y * p.width + x) * 4;
          r += p.data[i]; g += p.data[i + 1]; b += p.data[i + 2]; a += p.data[i + 3]; c++;
        }
      const al = a / c / 255, o = (ty * TILE + tx) * 4;
      const under = img.data[o + 3] / 255, outA = al + under * (1 - al);
      [r / c * t[0], g / c * t[1], b / c * t[2]].forEach((v, i) => {
        img.data[o + i] = outA ? (v * al + img.data[o + i] * under * (1 - al)) / outA : 0;
      });
      img.data[o + 3] = outA * 255;
    }
  }
  return img;
}
tiles.length = Math.max(tiles.length, nextSlot);
const order = Array.from({ length: tiles.length }, (_, i) => (tiles[i] === undefined ? null : orderKey(typeof tiles[i] === "string" ? tiles[i] : JSON.stringify(tiles[i]))));
writeFileSync(ORDER_FILE, JSON.stringify(order, null, 0).replace(/","/g, '",\n"') + "\n");
const gaps = order.filter(k => k === null).length;
const cols = Math.ceil(Math.sqrt(tiles.length));
const rows = Math.ceil(tiles.length / cols);
const atlas = new PNG({ width: cols * TILE, height: rows * TILE });
const avgColor = new Map(); // atlas index -> [r, g, b] of opaque pixels
const contrast = new Map(); // atlas index -> spread of pixel brightness (0 flat .. ~0.5 checkerboard)

tiles.forEach((path, idx) => {
  const src = loadTile(path);
  const size = Math.min(src.width, src.height);
  const step = size / TILE;
  const ox = (idx % cols) * TILE, oy = Math.floor(idx / cols) * TILE;
  let sr = 0, sg = 0, sb = 0, n = 0, sl = 0, sl2 = 0;
  for (let ty = 0; ty < TILE; ty++) for (let tx = 0; tx < TILE; tx++) {
    // Box-average the source pixels this tile pixel covers (HD packs).
    let r = 0, g = 0, b = 0, a = 0, c = 0;
    for (let y = Math.floor(ty * step); y < Math.floor((ty + 1) * step); y++)
      for (let x = Math.floor(tx * step); x < Math.floor((tx + 1) * step); x++) {
        const i = (y * src.width + x) * 4;
        r += src.data[i]; g += src.data[i + 1]; b += src.data[i + 2]; a += src.data[i + 3]; c++;
      }
    const o = ((oy + ty) * atlas.width + ox + tx) * 4;
    atlas.data[o] = r / c; atlas.data[o + 1] = g / c; atlas.data[o + 2] = b / c; atlas.data[o + 3] = a / c;
    if (a / c > 128) {
      sr += r / c; sg += g / c; sb += b / c; n++;
      const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / c / 255;
      sl += l; sl2 += l * l;
    }
  }
  avgColor.set(idx, n ? [sr / n, sg / n, sb / n] : [128, 128, 128]);
  contrast.set(idx, n ? Math.sqrt(Math.max(0, sl2 / n - (sl / n) ** 2)) : 0);
});
// pngjs defaults to run-length deflate; the default strategy at level 9 makes
// the atlas about 40% smaller (it is inlined in the bundle).
writeFileSync(join(outDir, "atlas.png"), PNG.sync.write(atlas, { deflateLevel: 9, deflateStrategy: 0 }));
// The bundle inlines atlas.webp: lossless, every pixel checked equal to the PNG.
execFileSync("python3", [join(here, "lib/atlas-webp.py"), join(outDir, "atlas.png"), join(outDir, "atlas.webp")], { stdio: "inherit" });

// ---- tags --------------------------------------------------------------

function hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function colorTags(rgb) {
  const [h, s, l] = hsl(rgb);
  const tone = l > 0.62 ? "light" : l < 0.3 ? "dark" : "mid";
  let hue = "gray";
  if (s > 0.18) {
    hue = h < 15 || h >= 345 ? "red" : h < 40 ? "orange" : h < 65 ? "yellow" : h < 160 ? "green"
      : h < 200 ? "cyan" : h < 255 ? "blue" : h < 290 ? "purple" : "pink";
    if (hue === "orange" && l < 0.45 && s < 0.6) hue = "brown";
  }
  return [tone, hue];
}
const NAME_TAGS = [
  [/brick/i, "brick"], [/tile|tiles/i, "tile"], [/plank/i, "planks"], [/pillar|column/i, "pillar"],
  [/lamp|light|glow/i, "lamp"], [/glass/i, "glass"], [/marble/i, "marble"], [/concrete/i, "concrete"],
  [/smooth|polished/i, "smooth"], [/carved|ornate|engraved|decor/i, "ornate"], [/cobble|rough/i, "rough"],
];

// ---- catalog -----------------------------------------------------------

const catalog = {};
const tileKey = p => (typeof p === "string" ? p : JSON.stringify(p));
for (const { v, shape, paths } of picked) {
  const faces = paths.map(p => tileIndex.get(tileKey(p)));
  // The side colour as drawn: the texture's average times the block tint.
  const tintRgb = v.color && v.color.toLowerCase() !== "#ffffff" ? [1, 3, 5].map(i => parseInt(v.color.slice(i, i + 2), 16) / 255) : null;
  const side = tintRgb ? avgColor.get(faces[2]).map((c, i) => c * tintRgb[i]) : avgColor.get(faces[2]);
  const tags = new Set(colorTags(side));
  if (v.frame) tags.add("frame");
  const m = MATERIAL_TAG[v.material]; if (m) tags.add(m);
  for (const [re, t] of NAME_TAGS) if (re.test(v.display ?? "")) tags.add(t);
  const light = WORLD_LIGHT[v.name]?.[v.meta] ?? v.light;
  if (light > 0) tags.add("light-source");
  const key = `${v.name}@${v.meta}`;
  catalog[key] = {
    name: v.name, meta: v.meta, display: plain(v.display ?? v.name), shape,
    mod: v.name.split(":")[0],
    faces: faces.slice(0, 6), // atlas tile per side: down, up, north, south, west, east
    upperFaces: shape === "door" ? faces.slice(6) : undefined,
    alpha: v.renderPass === 1 ? "blend" : v.opaque ? "opaque" : "cutout",
    // The block colour multiplier: leaves and grass, and blocks that share one
    // texture across colours (Lapis Caelestis, Botania unstable blocks...).
    tint: v.color && v.color.toLowerCase() !== "#ffffff" ? v.color : undefined,
    light: light || undefined,
    tags: [...tags],
    ...stageOf(key),
    color: "#" + side.map(c => Math.round(c).toString(16).padStart(2, "0")).join(""),
    // Standard deviation of the side texture's brightness: busy, speckled or
    // checkered textures read as noise in a gradient.
    contrast: Math.round(contrast.get(faces[2]) * 1000) / 1000,
  };
}
const machines = {};
for (const { ref, v, faces, missing } of machinePicked) {
  const at = ref.lastIndexOf("@");
  const side = avgColor.get(faces[2]);
  machines[ref] = {
    name: ref.slice(0, at), meta: Number(ref.slice(at + 1)), display: plain(extraNames[ref] ?? NAMES[ref] ?? v?.display ?? ref),
    shape: "cube", mod: ref.split(":")[0], faces,
    alpha: v ? (v.renderPass === 1 ? "blend" : v.opaque ? "opaque" : "cutout") : "cutout",
    light: v?.light || undefined, tags: ["machine"], ...stageOf(ref),
    color: "#" + side.map(c => Math.round(c).toString(16).padStart(2, "0")).join(""),
    ...(missing ? { untextured: true } : {}),
  };
}
writeFileSync(join(outDir, "catalog.json"), JSON.stringify({ tile: TILE, cols, rows, blocks: catalog, machines, gt: gtFaces }));
// Single-block machines: one entry each, with what changes per facing.
// Format (src/machines.ts reads it):
//   tiles     distinct tile data texts; GregTech ones with "mID:#"
//   machines  { key, display, tier?, tooltip?, cutout?, light?, model?, untextured?, hatch? (role), sole?,
//               gt? (GregTech: block gt.blockmachines@0, other facings are north turned,
//                    mFacing / mMainFacing follow the facing, mID from the key),
//               block, faces, bounds?, tile? (index into tiles),
//               east?/south?/west? { block?, faces?, bounds?, tile?: { key: SNBT value } },
//               fixed? (looks the same every way) }
const plainText = t => t.replace(/§./g, "");
// GregTech hatches: what kind of hatch (multiblock hint dots name the kinds a
// spot takes) and whether it binds to one controller only (wallsharing).
const HATCH_ROLE = {
  MTEHatchMufflerAdvanced: "muffler-advanced", MTEHatchMuffler: "muffler", MTEHatchFluidGenerator: "air-intake",
  MTEHatchMaintenance: "maintenance", MTEHatchEnergyTunnel: "laser-target", MTEHatchDynamoTunnel: "laser-source",
  MTEHatchDynamo: "dynamo", MTEHatchEnergyMulti: "energy-multi", MTEHatchEnergy: "energy", MTEHatchInputBus: "input-bus", MTEHatchInput: "input-hatch",
  MTEHatchOutputBus: "output-bus", MTEHatchOutput: "output-hatch",
};
// One controller each: the last machine to form takes the hatch from the other.
const SOLE_HATCH = new Set(["MTEHatchTurbine", "MTEHatchTFFT", "VaultPortHatch", "MTEHatchVacuumConveyor", "TST_PatternAccessHatch", "TST_BottledChaosRecipeTokenHatch"]);
function hatchOf(chain = []) {
  if (!chain.includes("MTEHatch")) return {};
  const role = chain.map(c => HATCH_ROLE[c]).find(Boolean) ?? "other";
  // The Optical Transmission Connector itself (not its wireless kin): the quest book warns chained Quantum Computers cannot share one.
  const sole = chain.some(c => SOLE_HATCH.has(c)) || chain[0] === "MTEHatchDataOutput";
  return { hatch: role, ...(sole ? { sole: true } : {}) };
}
// Which GregTech faces pipes attach to, by class: a hatch or bus works through
// its front only; a basic machine (macerator, furnace...) never on its front
// (the face with the screen). Others (tanks, buffers, hulls) take them on every
// side. Power cables follow `power` instead (see powerOf).
function frontOf(chain = []) {
  if (chain.includes("MTEHatch")) return { front: "only" };
  if (chain.includes("MTEBasicMachine")) return { front: "never" };
  return {};
}
// Where a power cable joins: the sides the machine takes power in or sends it
// out (energy-sides.json, read from the jars); absent = every side.
function powerOf(e) {
  const rule = e.key.startsWith("gregtech:") ? energySides[e.class] : undefined;
  return rule && rule !== "all" ? { power: rule } : {};
}
// What a storage block holds (`storage` on the machine row). Sizes read from
// the mods (IronChestType, Et Futurum's TileEntityBarrel.BarrelType, Iron
// Tanks' TankType x 1000 L) and the pack's configs (StorageDrawers.cfg
// baseStorage, JABBA.cfg stacksSize); GregTech tanks and chests from their
// "Stores N items" / "Stores N L of fluid" tooltip.
//   slots: inventory slots (a stack each)   drawers + stacks: slots holding stacks x one item's stack size each
//   items: a fixed item count (one item type)   litres: fluid (one fluid type)
const IRON_CHEST = [54, 81, 108, 45, 72, 108, 108, 1, 135, 135, 72]; // meta order of IronChestType
const BARREL = { barrel: 27, iron_barrel: 54, gold_barrel: 81, diamond_barrel: 108, copper_barrel: 45, silver_barrel: 72, steel_barrel: 72, obsidian_barrel: 108, darksteel_barrel: 135, netherite_barrel: 135 };
const IRON_TANK = { ironTank: 32, goldTank: 48, diamondTank: 64, copperTank: 27, silverTank: 43, obsidianTank: 64, emeraldTank: 96, stainlesssteelTank: 128, titaniumTank: 256, tungstensteelTank: 512 };
const DRAWERS = { full1: [1, 64], full2: [2, 32], full4: [4, 16], half2: [2, 16], half4: [4, 8] }; // StorageDrawers.cfg baseStorage (GTNH)
// An AE2 part's stage: its own recipe only. A P2P tunnel no recipe makes (the EU tunnel: you attune an
// ME P2P tunnel with an IC2 cable in world) takes the ME P2P tunnel's, not its item's cheapest meta.
function aePartStage(p) {
  const st = tierItems[`${p.item}@${p.damage}`];
  if (st) return { stage: st[0] };
  if (/P2P/.test(p.display)) {
    const me = ae2Data?.parts.find(q => q.display === "P2P Tunnel - ME");
    const s = me && tierItems[`${me.item}@${me.damage}`];
    return s ? { stage: s[0] } : {};
  }
  // No borrowing from other damage values: one item carries many parts (Thaumic Energistics'
  // part.base), and a part no recipe makes must not take a sibling's stage.
  return {};
}
const CHEST_SLOTS = {
  "Thaumcraft:blockChestHungry@0": 27, "ExtraUtilities:chestFull@0": 27, "ExtraUtilities:chestMini@0": 1,
  "EnderIO:blockVacuumChest@0": 27, "CarpentersBlocks:blockCarpentersSafe@0": 27,
};
// Single-block tanks, from each mod's tile entity (javap) or the pack's config.
const TANK_LITRES = {
  "BuildCraft|Factory:tankBlock@0": 16000,      // buildcraft.factory.TileTank (stacked tanks pool)
  "EnderIO:blockTank@0": 16000,                 // crazypants.enderio.machine.tank.TileTank
  "EnderIO:blockTank@1": 32000,                 //   pressurized
  "ExtraUtilities:drum@0": 256000,              // TileEntityDrum.defaultCapacity
  "ExtraUtilities:drum@1": 65536000,            //   Bedrockium Drum
  "TConstruct:LavaTank": 4000,                  // LavaTankLogic.tankCapacity, every meta
  "TConstruct:LavaTankNether": 4000,
  "ae2fc:certus_quartz_tank@0": 32000,          // TileCertusQuartzTank (stacked tanks pool)
  "Forestry:factory2@1": 30000,                 // TileRaintank
  "EnderStorage:enderChest@4096": 256000,       // EnderStorage.cfg enderTankSize=256
};
function storageOf(key, tooltip) {
  const [mod, rest] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  const [name, meta] = [rest.replace(/@\d+$/, ""), Number(/@(\d+)$/.exec(rest)?.[1] ?? 0)];
  if (key === "minecraft:chest@0" || key === "minecraft:trapped_chest@0") return { slots: 27 };
  if (mod === "IronChest" && name === "BlockIronChest" && IRON_CHEST[meta]) return { slots: IRON_CHEST[meta] };
  if (mod === "etfuturum" && BARREL[name]) return { slots: BARREL[name] };
  if (mod === "irontank" && IRON_TANK[name]) return { litres: IRON_TANK[name] * 1000 };
  if (mod === "JABBA" && name === "barrel") return { drawers: 1, stacks: 64 };
  // Ender chests: the pack's EnderStorage.cfg item.storage-size=1 (3x9); vanilla's is 27 too.
  if (key === "minecraft:ender_chest@0" || key === "EnderStorage:enderChest@0") return { slots: 27 };
  // Other chests (getSizeInventory / the inventory each tile makes, javap): Thaumcraft's Hungry
  // Chest, Twilight Forest's chests (vanilla chests), Extra Utilities' chests, EnderIO's Vacuum Chest,
  // the Carpenter's Safe (27; 54 with its capacity upgrade).
  if (CHEST_SLOTS[key] !== undefined) return { slots: CHEST_SLOTS[key] };
  if (mod === "TwilightForest" && /^tile\.TFChest/.test(name)) return { slots: 27 };
  const litres = TANK_LITRES[key] ?? TANK_LITRES[`${mod}:${name}`];
  if (litres) return { litres };
  if (mod.startsWith("StorageDrawers")) {
    const m = /^(full|half)(?:Drawers|Custom)([124])/.exec(name);
    const d = m && DRAWERS[m[1] + m[2]];
    if (d) return { drawers: d[0], stacks: d[1] };
  }
  if (mod === "gregtech" && tooltip) {
    const m = /^Stores ([\d,]+) ?(items|L of fluid)/.exec(tooltip);
    if (m) { const n = Number(m[1].replace(/,/g, "")); return m[2] === "items" ? { items: n } : { litres: n }; }
  }
  return undefined;
}
// Item stacks keep the numeric item id, which for mod items differs between worlds (src/itemids.ts).
// A machine's starting inventory (the Door Controller's key) is emptied when it holds a mod item
// (id 4096 and up); vanilla ids (books, buckets) are the same in every world and stay.
function dropModItems(text) {
  let out = "", i = 0;
  for (;;) {
    const at = text.indexOf("Items:[", i);
    if (at < 0) return out + text.slice(i);
    let depth = 0, j = at + 6, inStr = false;
    for (; j < text.length; j++) {
      const c = text[j];
      if (inStr) { if (c === "\\") j++; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === "[" || c === "{") depth++; else if (c === "]" || c === "}") { depth--; if (depth === 0) break; }
    }
    const list = text.slice(at, j + 1);
    const mod = [...list.matchAll(/\bid:(\d+)s\b/g)].some(m => Number(m[1]) >= 4096);
    out += text.slice(i, at) + (mod ? "Items:[]" : list);
    i = j + 1;
  }
}
const tileTexts = [], tileIndexOf = new Map();
const tileRef = t => { if (!tileIndexOf.has(t)) { tileIndexOf.set(t, tileTexts.length); tileTexts.push(t); } return tileIndexOf.get(t); };
const machinesOut = [];
// Placed by their own components, with the tile data that makes them work: as bare machines they paste empty.
const OWN_COMPONENT = new Set(["appliedenergistics2:tile.BlockCableBus@0", "LogisticsPipes:logisticsPipeBlock@0"]);
for (const { e, gt, facings } of singles) {
  if (OWN_COMPONENT.has(e.key)) continue;
  const north = facings.north;
  const nbtNorth = north.nbt ? dropModItems(stripOwner(north.nbt)) : undefined;
  const baseMap = nbtNorth ? new Map(snbtEntries(nbtNorth) ?? []) : null;
  const tooltip = (e.tooltip ?? []).map(plainText).filter(Boolean)[0];
  const out = {
    key: e.key, display: plainText(e.display ?? e.key),
    ...(e.tierName ? { tier: e.tierName } : {}),
    ...(tooltip ? { tooltip } : {}),
    ...(!gt && !e.render?.opaque ? { cutout: true } : {}),
    ...(e.render?.light ? { light: e.render.light } : {}),
    ...(e.render?.tesr ? { model: true } : {}),
    ...(north.sources.some(x => x === FALLBACK) ? { untextured: true } : {}),
    ...hatchOf(e.chain),
    ...frontOf(e.chain),
    ...powerOf(e),
    ...stageOf(e.key),
  };
  const storage = storageOf(e.key, tooltip);
  if (storage) out.storage = storage;
  if (gt) {
    out.gt = true;
    out.faces = north.faces;
    if (nbtNorth) out.tile = tileRef(nbtNorth.replace(/mID:\d+/, "mID:#"));
  } else {
    out.block = north.ref;
    out.faces = north.faces;
    if (north.bounds) out.bounds = north.bounds;
    if (nbtNorth) out.tile = tileRef(nbtNorth);
    let turns = false;
    for (const f of FACINGS.slice(1)) {
      const x = facings[f], o = {};
      if (x.ref !== north.ref) o.block = x.ref;
      if (x.faces.join() !== north.faces.join()) o.faces = x.faces;
      if (JSON.stringify(x.bounds) !== JSON.stringify(north.bounds)) o.bounds = x.bounds ?? [0, 0, 0, 1, 1, 1];
      if (x.nbt && baseMap) {
        const diff = {};
        for (const [k, v] of snbtEntries(dropModItems(stripOwner(x.nbt))) ?? []) if (baseMap.get(k) !== v) diff[k] = v;
        if (Object.keys(diff).length) o.tile = diff;
      }
      if (Object.keys(o).length) { out[f] = o; turns = true; }
    }
    if (!turns) out.fixed = true;
  }
  machinesOut.push(out);
}
// Logistics Pipes' blocks the machine dump missed (scripts/extract-lp.py): Power Junction,
// Security Station, crafting tables, Statistics Table, power providers. Same faces on every side.
(lpData?.solid ?? []).forEach((b, i) => {
  const key = `${lpData.solidBlock}@${b.meta}`;
  if (machinesOut.some(m => m.key === key)) return;
  // Exact keys from the mod's code: a meta no recipe makes (the EU Power Provider) gets no stage.
  const st = tierItems[key];
  machinesOut.push({ key, display: b.display, ...(st ? { stage: st[0] } : {}), block: key, faces: lpSolidFaces[i], tile: tileRef(`{id:"${b.tile}"}`), fixed: true });
});
// LP's solid block mixes stages across metas; the Soldering Station (meta 0, from the dump) has no
// recipe in this pack, so it must not borrow the junction's.
for (const m of machinesOut) if (lpData && m.key.startsWith(`${lpData.solidBlock}@`) && !tierItems[m.key]) delete m.stage;
for (const m of machinesOut) Object.assign(m, statusOf(m.key));
machinesOut.sort((a, b) => a.key.localeCompare(b.key, "en", { numeric: true }));
const machinesText = JSON.stringify({ tiles: tileTexts, machines: machinesOut });
writeFileSync(join(outDir, "machines.json"), machinesText);
console.log(`single machines: ${machinesOut.length} (${machinesOut.filter(m => m.gt).length} GregTech), ${singleSkipped.length} not placed, ${machinesOut.filter(m => m.untextured).length} with an untextured face; ${tileTexts.length} distinct tile data, ${(machinesText.length / 1024).toFixed(0)} KB`);
writeFileSync(join(outDir, "machines-skipped.txt"), singleSkipped.join("\n") + "\n");

// Pipes, cables and wires. Format (src/pipes.ts reads it):
//   tiles  distinct tile data texts, with "mID:#" (mConnections is set on export)
//   pipes  { key, display, kind, thickness (0..1 of a block), tier?, tooltip (lines),
//            block, open, closed (atlas tiles), tile (index into tiles), untextured?,
//            voltage?, amperage?, loss? (cables and wires: EU/t, A, EU per block per A),
//            capacity?, heat?, gasProof?, channels? (fluid pipes: L/s, K),
//            restrictive? (item pipes) }
const pipeTiles = [], pipeTileIndex = new Map();
const pipesOut = [];
for (const { e, P, kind, open, closed, openTile, closedTile, paintOpenTile, paintClosedTile } of pipesIn) {
  const st = e.pipe.stats ?? {};
  const nbt = P.nbt ? stripOwner(P.nbt).replace(/mID:\d+/, "mID:#") : null;
  if (nbt && !pipeTileIndex.has(nbt)) { pipeTileIndex.set(nbt, pipeTiles.length); pipeTiles.push(nbt); }
  const out = {
    key: e.key, display: plainText(e.display ?? e.key), kind, thickness: Math.round(e.pipe.thickness * 1000) / 1000,
    ...(e.tierName ? { tier: e.tierName } : {}),
    tooltip: (e.tooltip ?? []).map(plainText).filter(Boolean),
    block: P.block, open: openTile, closed: closedTile,
    ...(paintOpenTile !== openTile ? { paintOpen: paintOpenTile } : {}), ...(paintClosedTile !== closedTile ? { paintClosed: paintClosedTile } : {}),
    ...(nbt ? { tile: pipeTileIndex.get(nbt) } : {}),
    ...(open === FALLBACK || closed === FALLBACK ? { untextured: true } : {}),
    ...stageOf(e.key),
  };
  if (kind === "cable" || kind === "wire") Object.assign(out, { voltage: st.mVoltage, amperage: st.mAmperage, loss: st.mCableLossPerMeter });
  if (kind === "fluid") Object.assign(out, { capacity: st.mCapacity * 20, heat: st.mHeatResistance, gasProof: !!st.mGasProof, channels: st.mPipeAmount ?? 1 });
  if (kind === "item" && st.mIsRestrictive) out.restrictive = true;
  pipesOut.push(out);
}
pipesOut.sort((a, b) => a.key.localeCompare(b.key, "en", { numeric: true }));
const pipesText = JSON.stringify({ tiles: pipeTiles, pipes: pipesOut });
writeFileSync(join(outDir, "pipes.json"), pipesText);
if (lpOut) {
  writeFileSync(join(outDir, "lp.json"), JSON.stringify(lpOut));
  console.log(`logistics pipes: ${lpOut.pipes.length} pipes, ${lpOut.pipes.filter(p => p.stage !== undefined).length} with a stage`);
}
if (ae2Out) {
  writeFileSync(join(outDir, "ae2.json"), JSON.stringify(ae2Out));
  console.log(`ae2: ${ae2Out.cables.length} cable types, ${ae2Out.parts.length} parts`);
}
const kindCount = {};
for (const p of pipesOut) kindCount[p.kind] = (kindCount[p.kind] ?? 0) + 1;
console.log(`pipes: ${pipesOut.length} ${JSON.stringify(kindCount)}, ${pipesOut.filter(p => p.untextured).length} untextured, ${pipeTiles.length} tile data, ${(pipesText.length / 1024).toFixed(0)} KB`);

if (frameList.length) console.log(`frame boxes: ${frameList.length - framesSkipped.length} of ${frameList.length}${framesSkipped.length ? ` (no texture: ${framesSkipped.join(", ")})` : ""}`);
console.log(`multiblocks: ${machinePicked.length} machine-only blocks (${machinePicked.filter(p => p.missing).length} with a missing face), ${Object.keys(gtFaces).length} GregTech faces`);

const byShape = {};
for (const b of Object.values(catalog)) byShape[b.shape] = (byShape[b.shape] ?? 0) + 1;
console.log(`${Object.keys(catalog).length} blocks, ${tiles.length - gaps} textures${gaps ? ` (+${gaps} unused slots)` : ""}, atlas ${atlas.width}x${atlas.height}${fresh ? " (packed fresh)" : ""}`);
console.log(byShape);
