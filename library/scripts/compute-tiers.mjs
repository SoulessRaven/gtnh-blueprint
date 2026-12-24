// The earliest stage at which each item can be made, from the helper mod's
// recipe dump (/blueprintrecipes -> blueprint-recipes.zip, unzipped to
// data/recipes-2.9.2/).
//
//   node scripts/compute-tiers.mjs [../data/recipes-2.9.2]
//
// Writes tiers.json there: { stages, items: { "mod:name@meta": [stage, via] } }.
// Stages: 0 Stone (by hand: crafting table, furnace, no GregTech machine),
// 1 Steam (steam machines and primitive multiblocks such as the Bricked Blast
// Furnace), 2 LV, 3 MV, 4 HV, 5 EV, 6 IV, 7 LuV, 8 ZPM, 9 UV, 10 UHV, 11 UEV,
// 12 UIV, 13 UMV, 14 UXV, 15 MAX. The quest book's "Tier 0 - Stone Age" and
// "Tier 0.5 - Steam" draw the same line: making bronze and the coke oven are
// Stone Age, steel (Bricked Blast Furnace) is Steam.
//
// The rule (the user's: "what I can make during each tier and what the
// machines I have allow"): an item's stage is the cheapest of its recipes,
// and a recipe's stage is the highest of
//  - each ingredient's stage (the cheapest choice in a slot);
//  - the machine: a crafting table or furnace is Stone; a GregTech recipe
//    needs a machine that runs its recipe map at its EU/t, and is at least
//    Steam: a single steam machine (up to 32 EU/t: MTEBasicMachineBronze looks
//    recipes up at LV voltage) at max(machine stage, Steam), a steam multiblock
//    (up to V[tierRecipes], its own limit) at max(machine stage, Steam), an
//    electric basic machine of voltage tier t (EU/t up to V[t] x the recipe
//    map's amperage, see AMPERAGE) at max(machine stage, stage of t), a
//    multiblock at max(machine stage, the lowest tier whose two 2 A hatches
//    (4 x V[t]) cover the EU/t; Steam when it uses no EU);
//  - a machine's stage is its item's; a multiblock's is the highest of its
//    controller and the blocks of its structure (multiblocks/, the dump of
//    /blueprintmultiblocks), in the variant that is cheapest to build. Hatches
//    are not counted: the EU/t rule covers the energy hatches;
//  - for the blast furnace, the coils its heat needs (approximate bands);
//  - the assembly line, the AE2 Inscriber and Avaritia's Xtreme Crafting table:
//    their own block's stage.
// tierRecipes (machines.json) is MTESteamMultiBlockBase.getTierRecipes() of the
// unbuilt machine. Many steam multiblocks take their limit from the casings they
// are built with (a Large Steam Crusher: bronze MV, steel HV), and the unbuilt
// value is the lowest casing's (checked on built machines, 2026-12-18), so the
// rule uses the lowest casing's limit: what a player can build first. Two
// machines' getTierRecipes() is not their limit: see STEAM_LIMITS.
// Things found in the world are Stone (see FOUND below): every ore counts,
// which is optimistic for ores found only on other planets (no rockets yet).
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeVariant } from "../src/core/multiblock-codec.js";

const here = dirname(fileURLToPath(import.meta.url));
const dir = (process.argv[2]?.startsWith("--") ? undefined : process.argv[2]) ?? join(here, "../../data/recipes-2.9.2");
const STAGES = ["Stone", "Steam", "LV", "MV", "HV", "EV", "IV", "LuV", "ZPM", "UV", "UHV", "UEV", "UIV", "UMV", "UXV", "MAX"];
// V[t]: the most EU/t of voltage tier t (0 ULV, 1 LV ... 14 MAX). Voltage tier t is stage t + 1.
const V = [8, 32, 128, 512, 2048, 8192, 32768, 131072, 524288, 2097152, 8388608, 33554432, 134217728, 536870912, 2147483647];
// Recipe maps whose basic machines take more than 1 A (RecipeMap.getAmperage(); every other map with real recipes is 1).
const AMPERAGE = { "gt.recipe.thermalcentrifuge": 2, "gt.recipe.massfab": 8 };
// Steam multiblocks whose getTierRecipes() is not their real limit (read in GT Not Leisure's code, and both say so in
// their tooltips): class -> voltage tier for every map, or per map.
//  - The Large Steam Mixer's is its casing tier, still 0 when unbuilt; built with bronze casings it is 1 (LV).
//  - The Steam Manufacturer's is 14 (no limit), which holds for its own recipes, but it refuses assembler recipes
//    above MV. (With an HV Assembler in the controller it takes HV ones, which that assembler runs by itself.)
const STEAM_LIMITS = { LargeSteamMixer: 1, SteamManufacturer: { "gt.recipe.assembler": 2 } };
const INF = 99;
const STONE = 0, STEAM = 1;
/** The stage of voltage tier t (1 LV ... 14 MAX); 0 (no EU: primitive or steam) is Steam. */
const voltStage = t => Math.max(STEAM, t + 1);

const items = JSON.parse(readFileSync(join(dir, "items.json"), "utf8"));
const alts = JSON.parse(readFileSync(join(dir, "alts.json"), "utf8"));
const machines = JSON.parse(readFileSync(join(dir, "machines.json"), "utf8"));
// NEI tabs that are not a way to make things: melting and grinding things back down (TConstruct's
// smeltery, which with the casting table would skip the blast furnace; the SAG Mill), loot and
// rewards (vending machine, loot bags, quests, scrapbox, villagers, mob drops), information (ore
// veins, documentation, aspects), copying (Thaumic replicator), repairs, and filling containers
// (Forestry bottler, IC2 fluid canner: NEI does not list the fluid going in, so a cell of anything
// would look like an empty cell), and CropsNH crops (every crop shows as the same generic seed:
// which crop is in the NBT, so a rare crop would look as easy as wheat).
const NEI_SKIP = /RecipeHandlerMelting|SagMill|vendingmachine|enhancedlootbags|bq_quest|Scrapbox|villagertrades|mobsinfo|gtneioreplugin|InfoHandler|^information$|lexica|aspects?$|items_containing_aspect|replicator|^repair$|Profiler|StructureCompat|GTNEIMultiblock|neicustomdiagram|FluidRegistry|OreDictionary|ToolMaterials|BeeBreeding|TreeBreeding|FlowerBreeding|ButterflyBreeding|mutationPool|infusedseeds|necromancy|Decayables|bottler|fluidcanner|^cropsnh/i;
const recipes = readFileSync(join(dir, "recipes.jsonl"), "utf8").split("\n").filter(Boolean).map((l, rid) => ({ ...JSON.parse(l), rid })) // rid: line in recipes.jsonl
  // NEI tabs that list things with no ingredients are information (ore veins, mob drops, uses), not ways to make them.
  .filter(r => r.t !== "nei" || ((r.in ?? []).length > 0 && !NEI_SKIP.test(r.map)));
// NEI tabs (other mods' machines and workstations): id -> catalyst item indexes.
const neiTabs = new Map(existsSync(join(dir, "nei.json")) ? JSON.parse(readFileSync(join(dir, "nei.json"), "utf8")).map(t => [t.id, t.catalysts ?? []]) : []);
// A one-output recipe may be written flat ([item, count]) by the first version of the command.
for (const r of recipes) if (r.out?.length && typeof r.out[0] === "number") r.out = [r.out];

const indexOf = new Map(items.map((k, i) => [k, i]));
const id = key => { let i = indexOf.get(key); if (i === undefined) { i = items.length; items.push(key); indexOf.set(key, i); } return i; };
const nameOf = k => k.slice(0, k.lastIndexOf("@"));

/** Voltage tier of an EU/t: 0 for none (primitive machines: coke oven, bricked blast furnace), else at least LV. */
// A multiblock adds up its energy hatches: two hatches of a tier at 2 A each give 4 x V[t],
// so a 480 EU/t blast furnace recipe (stainless steel) runs on two MV hatches.
const multiTier = eut => { const e = Math.abs(eut ?? 0); if (e === 0) return 0; let t = 1; while (t < V.length - 1 && 4 * V[t] < e) t++; return t; };
const voltTier = eut => { const e = Math.abs(eut ?? 0); if (e === 0) return 0; let t = 1; while (t < V.length - 1 && V[t] < e) t++; return t; };

// Blast furnace heat -> the stage of the coils (cupronickel 1801, kanthal 2701, nichrome 3601,
// TPV 4501, HSS-G 5401, HSS-S 6301, naquadah 7201, naquadah alloy 8101, trinium 9001,
// electrum flux 9901, awakened draconium 10801, infinity 11701, hypogen 12601, eternal 13501).
// Pairs are [heat, voltage tier]; heatStage gives the stage.
const COILS = [[1800, 1], [2700, 2], [3600, 3], [4500, 4], [5400, 5], [6300, 6], [7200, 7], [8100, 8], [9000, 8], [9900, 9], [10800, 10], [11700, 11], [12600, 12], [13500, 13]];
const heatStage = h => { for (const [max, t] of COILS) if (h <= max) return voltStage(t); return voltStage(14); };

const STONE_MACHINES = new Set(["MTECokeOven"]);
// Recipe map -> machines that run it: { item, kind: stone | steam | steammulti | basic | multi, tier }; tier is the
// voltage tier of the recipes it runs (a steam multiblock's tierRecipes, 1 for a single steam machine).
const mapMachines = new Map();
for (const m of machines) {
  const steam = m.chain.includes("MTEBasicMachineBronze") || m.chain.includes("MTESteamMultiBlockBase");
  const multi = m.chain.includes("MTEMultiBlockBase");
  // No tier (multiblocks, primitive machines such as the Bricked Blast Furnace): the recipe's voltage decides.
  // The brick Coke Oven is Stone Age in the quest book ("Getting (Char)coal"), unlike the Bricked Blast Furnace.
  const kind = STONE_MACHINES.has(m.chain[0]) ? "stone" : steam ? (multi ? "steammulti" : "steam") : multi || m.tier === undefined ? "multi" : "basic";
  if (kind === "steammulti" && m.tierRecipes === undefined) throw new Error(`${m.item}: no tierRecipes in machines.json; dump again with the current helper mod`);
  const limit = STEAM_LIMITS[m.chain[0]];
  const tierOf = map => kind === "steammulti" ? (typeof limit === "number" ? limit : limit?.[map] ?? m.tierRecipes) : kind === "steam" ? 1 : m.tier ?? 1;
  for (const map of m.maps) {
    if (!mapMachines.has(map)) mapMachines.set(map, []);
    mapMachines.get(map).push({ item: id(m.item), kind, tier: tierOf(map) });
  }
}

// Twist Space Technology's "Extreme Craft Recipe Transcript" map holds the recipes of Avaritia's Xtreme Crafting table
// (9x9, by hand), which the dump has nowhere else. machines.json names only TST's late crafting machine for it; the table
// itself makes them as soon as it can be made (kind "stone": its own stage, no EU).
mapMachines.get("tst.recipe.VisualExtremeCraftRecipeMap.name")?.push({ item: id("Avaritia:Dire_Crafting@0"), kind: "stone", tier: 1 });

// Thaumcraft wands: Thaumcraft's own WandRecipe (a rod and two caps at an arcane worktable; the
// wand's NBT says which) is not in the dump, so any recipe needing a wand had no stage. Give every
// wand the cheapest wand: a wooden rod and iron caps. Approximate: a recipe that wants a better
// wand (its NBT) comes out earlier than it is.
{
  const rod = alts.push([id("Thaumcraft:WandRod@0")]) - 1, cap = alts.push([id("Thaumcraft:WandCap@0")]) - 1;
  for (const k of [...items]) if (k.startsWith("Thaumcraft:WandCasting@") && !k.endsWith("@*"))
    recipes.push({ t: "craft", in: [[rod, 1], [cap, 2]], out: [[id(k), 1]], rid: -1, wand: true });
}
const stage = new Float64Array(items.length + 1024).fill(INF);
const via = new Array(stage.length);
const rid = new Int32Array(stage.length).fill(-1);
const produced = new Set();
for (const r of recipes) for (const o of r.out ?? []) produced.add(o[0]);
// Found in the world (stage 0): vanilla items no recipe makes, ores, natural blocks and drops,
// what world-harvesting machines (tree farm, mob crusher, fishing) give, and AE2's
// meteorite presses and sky stone, Ancient Debris (scattered in the Nether like small ores, says the
// quest book; without it the fusion reactor waits for its own products), and GregTech's Programmed Circuit (a setting, not used up;
// it is crafted from basic parts). Anything else no recipe makes (loot, creative or debug
// items) stays unknown, so it cannot make something else look cheap.
const HARVEST = /treefarm|TreeGrowth|entity_crusher|fishing/i; // not the meteor tower: it drops metal blocks
const NATURAL = /(^|[^a-z])(ore|ores|log|logs|wood|sapling|leaves|leaf|flower|seed|seeds|crop|berry|berries|mushroom|plant|sand|gravel|dirt|grass|clay|feather|bone|slime|egg|hide|pelt|string|honey|comb|pollen|vine|cactus|reed|kelp|meat|fish)([^a-z]|$)/i;
const FOUND = new Set(["appliedenergistics2:item.ItemMultiMaterial@13", "appliedenergistics2:item.ItemMultiMaterial@14", "appliedenergistics2:item.ItemMultiMaterial@15", "appliedenergistics2:item.ItemMultiMaterial@19", "appliedenergistics2:tile.BlockSkyStone@0", "appliedenergistics2:tile.BlockSkyChest@0", "etfuturum:ancient_debris@0"]);
// The item name alone (not the mod: "GalacticraftCore" is no ore), split into lower-case words.
const words = k => k.slice(k.indexOf(":") + 1).replace(/@.*/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
// Garden and farm crops (Pam's HarvestCraft, Natura, Biomes O' Plenty, Botania's flowers; not CropsNH,
// whose crops need breeding and blocks under them: its NEI tabs say what each needs),
// Witchery's garlic) that no recipe makes: picked or grown.
// Also Thaumcraft's aspects as NEI shows them in infusion and crucible recipes, and essentia phials
// and wisp essence: essentia comes from melting found things in an alchemical furnace or from wisps.
const FARMED = /^(harvestcraft|Natura|BiomesOPlenty):|^Botania:flower@|^witchery:garlic@|^aspectrecipeindex:aspect@|^thaumcraftneiplugin:Aspect@|^Thaumcraft:(ItemEssence|ItemWispEssence)@|^ThaumicTinkerer:mobAspect@|^MagicBees:pollen@|^Forestry:ash@/;
// Tools a recipe keeps (count 0) that no recipe makes: TConstruct casts and patterns, made on a
// casting table, which the dump does not cover.
const kept = new Set(), usedUp = new Set();
for (const r of recipes) for (const [a, n] of r.in ?? []) for (const i of alts[a]) (n === 0 ? kept : usedUp).add(i);
const harvested = new Set();
for (const r of recipes) if (r.t === "gt" && HARVEST.test(r.map)) for (const o of r.out ?? []) harvested.add(o[0]);
for (let i = 0; i < items.length; i++) {
  const k = items[i];
  if (FOUND.has(k) || /^gregtech:gt\.integrated_circuit@/.test(k) || harvested.has(i) || /gt\.blockores|:ore[A-Z._]|[a-z.]Ore[A-Z@._]|_ore|ore_/.test(k) || (!produced.has(i) && (k.startsWith("minecraft:") || NATURAL.test(words(k)) || FARMED.test(k) || (kept.has(i) && !usedUp.has(i)) || /^TConstruct:(Cast|metalPattern|woodPattern)@/.test(k)))
    // Vanilla drops and plants (eggs, feathers, string...) are found even where some late recipe also makes them.
    || (k.startsWith("minecraft:") && NATURAL.test(words(k)))) { stage[i] = STONE; via[i] = "found"; }
}
const fluidStage = new Map();
const fluidProduced = new Set(recipes.flatMap(r => (r.fout ?? []).map(f => f[0])));

// Wildcard "@*" choices take the cheapest meta of that item.
const byName = new Map();
items.forEach((k, i) => { const n = nameOf(k); if (!byName.has(n)) byName.set(n, []); byName.get(n).push(i); });
const itemStage = i => {
  const k = items[i];
  if (k.endsWith("@*")) { let best = stage[i]; for (const j of byName.get(nameOf(k)) ?? []) if (stage[j] < best) best = stage[j]; return best; }
  return stage[i];
};
// GregTech recipes keep one example item per ore dictionary slot ("any HV circuit" is stored as
// the HV circuit placeholder) and accept every item of that name in game. The dump has the ore
// dictionary names only as the choices crafting recipes offer, so a circuit placeholder input
// also takes the smallest such choice that holds it (every circuit of that tier).
const oreGroup = new Map();
alts.forEach((l, a) => { if (l.length > 1) for (const i of l) { const g = oreGroup.get(i); if (g === undefined || alts[g].length > l.length) oreGroup.set(i, a); } });
// Only for the circuit placeholders: elsewhere the smallest choice can be a mixed one (a recipe
// that takes "a Naquadah block or any Naquadah ore"), which would let a cheap ore stand in.
const gtAlt = a => (alts[a].length === 1 && /^dreamcraft:Circuit[A-Z]/.test(items[alts[a][0]]) && oreGroup.has(alts[a][0]) ? oreGroup.get(alts[a][0]) : a);
for (const r of recipes) if (r.t === "gt" || r.t === "asl") r.in = (r.in ?? []).map(([a, n]) => [gtAlt(a), n]);
const altStage = a => { let best = INF; for (const i of alts[a]) { const s = itemStage(i); if (s < best) best = s; } return best; };
const fluid = f => fluidProduced.has(f) ? (fluidStage.get(f) ?? INF) : STONE;

// Multiblock structures: controller item -> one list of block items per different set of blocks a variant uses.
// A block the recipe dump does not name stays its text key; the first solve below sorts those out.
const structures = new Map();
{
  const mbDir = join(here, "../multiblocks");
  // Only what can hold a recipe back: machines that run a map, NEI's workstations, the assembly line.
  const runs = new Set([...[...mapMachines.values()].flat().map(m => m.item), ...[...neiTabs.values()].flat(), id("gregtech:gt.blockmachines@1170")]);
  const blockId = k => indexOf.get(k) ?? k; // a name the dump does not have stays text
  for (const f of readdirSync(mbDir)) {
    const text = readFileSync(join(mbDir, f), "utf8");
    const own = JSON.parse(text.match(/"key":("(?:[^"\\]|\\.)*")/)[1]).replace(/^gregtech:(\d+)$/, "gregtech:gt.blockmachines@$1");
    const controller = indexOf.get(own);
    if (controller === undefined || !runs.has(controller)) continue;
    const m = JSON.parse(text);
    if (!m.variants.length) continue;
    // A machine block's metadata is not its id: that is in its tile data.
    const cellItem = m.cells.map(([b, , t]) => {
      const k = m.blocks[b];
      if (b === 0) return undefined;
      const mte = k.startsWith("gregtech:gt.blockmachines@") ? m.tiles[t]?.nbt?.match(/mID:(\d+)/)?.[1] : undefined;
      const key = mte ? `gregtech:gt.blockmachines@${mte}` : k;
      return key === own ? undefined : blockId(key);
    });
    const sets = new Map(), memo = new Map(), cellsOf = [];
    m.variants.forEach((variant, v) => {
      const seen = cellsOf[v] = new Uint8Array(m.cells.length);
      if (variant.from !== undefined && !variant.ops && !variant.diff) { // another variant with cells swapped: no need to decode it
        const to = new Map();
        for (let i = 0; i < (variant.swap ?? []).length; i += 2) to.set(variant.swap[i], variant.swap[i + 1]);
        cellsOf[variant.from].forEach((used, c) => { if (used) seen[to.get(c) ?? c] = 1; });
      } else if (variant.grid) { for (let i = 0; i < variant.grid.length; i += 2) if (variant.grid[i]) seen[variant.grid[i + 1]] = 1; }
      else for (const c of decodeVariant(m, v, memo).grid) seen[c] = 1;
      const used = [...new Set(cellItem.filter((i, c) => seen[c] && i !== undefined))];
      sets.set(used.map(String).sort().join(), used);
    });
    structures.set(controller, [...sets.values()]);
  }
}
// Controller item -> the stage of the blocks of its cheapest variant; worked out at the start of each pass.
const structureStage = new Map();
function updateStructures() {
  for (const [c, variants] of structures) {
    let best = INF;
    for (const v of variants) { let x = STONE; for (const b of v) if (stage[b] > x) x = stage[b]; if (x < best) best = x; }
    structureStage.set(c, best);
  }
}
/** The stage a machine can be had: its item's, and for a multiblock its structure's too. */
const builtStage = i => Math.max(stage[i], structureStage.get(i) ?? STONE);

const inscriber = id("appliedenergistics2:tile.BlockInscriber@0");
const assemblyLine = id("gregtech:gt.blockmachines@1170");

function machineStage(r) {
  if (r.t === "craft" || r.t === "furnace") return STONE;
  if (r.t === "inscriber") return stage[inscriber];
  // Thaumcraft: the arcane worktable, crucible and infusion altar are made with a wand from
  // found blocks, so the ingredients decide (research is not modelled).
  if (r.t === "thaum") return STONE;
  // Other mods: the cheapest of the machines or workstations NEI shows beside the tab; none = by hand.
  if (r.t === "nei") { const c = neiTabs.get(r.map) ?? []; return c.length ? Math.min(...c.map(builtStage)) : STONE; }
  if (r.t === "gt" && HAND_CHISEL.test(r.map)) return STONE; // the hand chisel does the same
  if (r.t === "asl") return Math.max(builtStage(assemblyLine), voltStage(voltTier(r.eut)), r.research !== undefined ? itemStage(r.research) : STONE);
  const best = mapStage(r.map, Math.abs(r.eut ?? 0));
  return r.sv && /blastfurnace/i.test(r.map) ? Math.max(best, heatStage(r.sv)) : best;
}

// Stages only change between passes for this: a pass that uses a stale value is followed by another.
const mapStages = new Map();
/** The stage of the cheapest machine that runs a recipe map at an EU/t. */
function mapStage(map, eut) {
  const key = `${map}|${eut}`;
  let s = mapStages.get(key);
  if (s === undefined) mapStages.set(key, (s = cheapestMachine(map, eut)));
  return s;
}

function cheapestMachine(map, eut) {
  const list = mapMachines.get(map);
  if (!list) return INF; // a map no GregTech machine runs (ore processing info, fake recipes)
  let best = INF;
  for (const m of list) {
    const s = builtStage(m.item);
    let need;
    if (m.kind === "stone") need = s;
    else if (m.kind === "steam" || m.kind === "steammulti") { if (eut > V[m.tier]) continue; need = Math.max(s, STEAM); }
    else if (m.kind === "basic") { if (V[m.tier] * (AMPERAGE[map] ?? 1) < eut) continue; need = Math.max(s, voltStage(Math.max(m.tier, 1))); }
    else need = Math.max(s, voltStage(multiTier(eut)));
    if (need < best) best = need;
  }
  return best;
}

function recipeStage(r) {
  let s = machineStage(r);
  if (s >= INF) return INF;
  for (const [a] of r.in ?? []) { const x = altStage(a); if (x > s) s = x; if (s >= INF) return INF; }
  for (const [f] of r.fin ?? []) { const x = fluid(f); if (x > s) s = x; if (s >= INF) return INF; }
  return s;
}

// Fake recipes are NEI pictures; the Industrial Chisel's are the hand chisel's conversions, which are real.
const HAND_CHISEL = /industrialchisel/i;
const usable = recipes.filter(r => !r.fake || HAND_CHISEL.test(r.map ?? ""));
const MAX_PASSES = 200;
/** Lowers stages until nothing moves; returns the number of passes. */
function solve(withStructures) {
  for (let passes = 1; passes <= MAX_PASSES; passes++) {
    let changed = false;
    mapStages.clear();
    if (withStructures) updateStructures();
    for (const r of usable) {
      const s = recipeStage(r);
      if (s >= INF) continue;
      const how = r.wand ? "wand (cheapest)" : r.t === "gt" ? r.map.replace(/^gt\.recipe\./, "") : r.t;
      for (const [o, , chance] of r.out ?? []) {
        if (chance !== undefined && chance < 2500) continue; // a rare byproduct is not a way to make it
        if (s < stage[o]) { stage[o] = s; via[o] = how; rid[o] = r.rid; changed = true; }
      }
      for (const [f] of r.fout ?? []) if (s < (fluidStage.get(f) ?? INF)) { fluidStage.set(f, s); changed = true; }
    }
    if (!changed) { mapStages.clear(); return passes; }
  }
  throw new Error(`stages still moving after ${MAX_PASSES} passes`);
}
// First without the structures, to learn which of their blocks no recipe reaches. Those say nothing about when the
// machine can be built: a variant that uses one is left out if another variant does not, else the block is ignored.
const found = { stage: stage.slice(), via: via.slice() };
solve(false);
const alone = stage.slice();
for (const [c, variants] of structures) {
  const known = b => typeof b === "number" && alone[b] < INF;
  const whole = variants.filter(v => v.every(known));
  structures.set(c, whole.length ? whole : variants.map(v => v.filter(known)));
}
stage.set(found.stage); rid.fill(-1); fluidStage.clear();
found.via.forEach((v, i) => { via[i] = v; });
const passes = solve(true);

const out = {};
let unreached = 0;
const counts = new Array(STAGES.length).fill(0);
items.forEach((k, i) => {
  if (k.endsWith("@*")) return;
  if (stage[i] >= INF) { unreached++; return; }
  out[k] = rid[i] >= 0 ? [stage[i], via[i], rid[i]] : [stage[i], via[i]];
  counts[stage[i]]++;
});
const fluids = {};
for (const [f, s] of fluidStage) fluids[f] = s;
writeFileSync(join(dir, "tiers.json"), JSON.stringify({ stages: STAGES, items: out, fluids }));
console.log(`${passes} passes; ${Object.keys(out).length} items with a stage, ${unreached} no recipe reaches`);
console.log(STAGES.map((s, i) => `${s} ${counts[i]}`).join(", "));

// node scripts/compute-tiers.mjs --explain <item key>... [--depth N] [--all] [--fake]
// Why an item has its stage: the recipe that gives it, what decides that recipe (its machine, its voltage, coil heat
// or one ingredient), then the same for that, down to --depth steps (default 4). --all lists every other recipe that
// makes the item too, --fake also NEI's picture-only ones (shimmer, recycling views).
const ex = process.argv.indexOf("--explain");
if (ex > 0) {
  const args = process.argv.slice(ex + 1);
  const flag = f => args.includes(f);
  const di = args.indexOf("--depth");
  const depth = di >= 0 ? Number(args[di + 1]) : 4;
  const keys = args.filter((a, j) => !a.startsWith("--") && !(di >= 0 && j === di + 1));
  const name = s => (s >= INF ? "none" : STAGES[s]);
  const byRid = new Map(recipes.map(r => [r.rid, r]));
  /** The cheapest choice of an ingredient slot. */
  const cheapest = a => alts[a].reduce((b, i) => (itemStage(i) < itemStage(b) ? i : b), alts[a][0]);
  /** The machine behind machineStage(r), and why it needs that stage. */
  function machineOf(r) {
    if (r.t === "craft" || r.t === "furnace" || r.t === "thaum") return { need: STONE, why: "by hand" };
    if (r.t === "inscriber") return { item: inscriber, need: builtStage(inscriber), why: "machine" };
    if (r.t === "nei") {
      const c = neiTabs.get(r.map) ?? [];
      if (!c.length) return { need: STONE, why: "by hand (no machine beside the tab)" };
      const item = c.reduce((b, i) => (builtStage(i) < builtStage(b) ? i : b), c[0]);
      return { item, need: builtStage(item), why: "cheapest machine beside the tab" };
    }
    if (r.t === "gt" && HAND_CHISEL.test(r.map)) return { need: STONE, why: "the hand chisel" };
    const eut = Math.abs(r.eut ?? 0);
    if (r.t === "asl") {
      const v = voltStage(voltTier(r.eut)), research = r.research !== undefined ? itemStage(r.research) : STONE;
      const need = Math.max(builtStage(assemblyLine), v, research);
      return { item: assemblyLine, need, why: need === research && research > Math.max(builtStage(assemblyLine), v) ? `research item ${items[r.research]}` : need === v && v > builtStage(assemblyLine) ? `${eut} EU/t` : "machine" };
    }
    let best = { need: INF, why: "no machine runs this map at this EU/t" };
    for (const m of mapMachines.get(r.map) ?? []) {
      const s = builtStage(m.item);
      let need, why;
      if (m.kind === "stone") { need = s; why = "machine"; }
      else if (m.kind === "steam" || m.kind === "steammulti") { if (eut > V[m.tier]) continue; need = Math.max(s, STEAM); why = "steam machine"; }
      else if (m.kind === "basic") { if (V[m.tier] * (AMPERAGE[map(r)] ?? 1) < eut) continue; need = Math.max(s, voltStage(Math.max(m.tier, 1))); why = need > s ? `${eut} EU/t needs a ${STAGES[need]} machine` : "machine"; }
      else { need = Math.max(s, voltStage(multiTier(eut))); why = need > s ? `${eut} EU/t on two 2 A hatches` : "machine"; }
      if (need < best.need) best = { item: m.item, need, why };
    }
    if (r.sv && /blastfurnace/i.test(r.map) && heatStage(r.sv) > best.need) best = { ...best, need: heatStage(r.sv), why: `${r.sv} K needs those coils` };
    return best;
  }
  function map(r) { return r.map; }
  const seen = new Set();
  function explain(i, left, pad) {
    const k = items[i];
    const s = itemStage(i);
    if (seen.has(i)) { console.log(`${pad}${k}: ${name(s)} (above)`); return; }
    seen.add(i);
    if (s >= INF) { console.log(`${pad}${k}: no recipe reaches it`); return; }
    if (via[i] === "found" || rid[i] < 0) { console.log(`${pad}${k}: ${name(s)}, ${via[i] === "found" ? "found in the world" : `via ${via[i]}`}`); return; }
    const r = byRid.get(rid[i]);
    const m = machineOf(r);
    const ins = (r.in ?? []).map(([a, n]) => ({ item: cheapest(a), n, more: alts[a].length - 1, s: altStage(a) }));
    const fl = (r.fin ?? []).map(([f, n]) => ({ f, n, s: fluid(f) }));
    const where = r.map ? ` ${r.map.replace(/^gt\.recipe\./, "")}` : "";
    const eu = r.eut ? `, ${Math.abs(r.eut)} EU/t` : "";
    console.log(`${pad}${k}: ${name(s)} (recipe ${r.rid}: ${r.t}${where}${eu})`);
    const mach = m.item !== undefined ? `${items[m.item]} ${name(builtStage(m.item))}` : m.why;
    const top = [m.need, ...ins.map(x => x.s), ...fl.map(x => x.s)].reduce((a, b) => Math.max(a, b), STONE);
    console.log(`${pad}  machine: ${mach}${m.item !== undefined && m.need > builtStage(m.item) ? `, needs ${name(m.need)}: ${m.why}` : ""}${m.need === top && top > STONE ? "  <- decides" : ""}`);
    let decider = m.need === top && top > STONE ? { machine: true } : null;
    for (const x of ins) {
      const mark = !decider && x.s === top && top > STONE ? "  <- decides" : "";
      if (mark) decider = x;
      console.log(`${pad}  ${x.n}x ${items[x.item]}${x.more ? ` (or ${x.more} more)` : ""}: ${name(x.s)}${mark}`);
    }
    for (const x of fl) {
      const mark = !decider && x.s === top && top > STONE ? "  <- decides" : "";
      if (mark) decider = x;
      console.log(`${pad}  ${x.n ?? ""} ${x.f}: ${name(x.s)}${mark}`);
    }
    if (left <= 1 || !decider || decider.f) return;
    if (!decider.machine) return explain(decider.item, left - 1, pad + "    ");
    if (m.item === undefined || m.need > builtStage(m.item)) return; // voltage or heat, not the machine, decides
    const st = structureStage.get(m.item) ?? STONE;
    if (st > stage[m.item]) {
      const variant = (structures.get(m.item) ?? []).find(v => v.reduce((a, b) => Math.max(a, typeof b === "number" ? stage[b] : STONE), STONE) === st);
      const block = variant?.find(b => typeof b === "number" && stage[b] === st);
      console.log(`${pad}    ${items[m.item]}'s structure: ${name(st)}, cheapest variant${block !== undefined ? `, held back by ${items[block]}` : ""}`);
      if (block !== undefined) explain(block, left - 1, pad + "    ");
    } else explain(m.item, left - 1, pad + "    ");
  }
  for (const key of keys) {
    const i = items.indexOf(key);
    console.log("");
    if (i < 0) { console.log(`${key}: not in the dump`); continue; }
    explain(i, depth, "");
    if (!flag("--all")) continue;
    console.log("  every recipe that makes it:");
    for (const r of recipes) {
      if (!(r.out ?? []).some(o => o[0] === i) || (r.fake && !flag("--fake"))) continue;
      const ins = (r.in ?? []).map(([a, n]) => `${items[alts[a][0]]}${alts[a].length > 1 ? `(+${alts[a].length - 1})` : ""}x${n}=${name(altStage(a))}`);
      const fl = (r.fin ?? []).map(([f]) => `${f}=${name(fluid(f))}`);
      console.log(`    ${r.fake ? "[fake] " : ""}${r.rid}: ${r.t} ${r.map ?? ""} eut ${r.eut ?? "-"}: machine ${name(machineStage(r))} -> ${name(recipeStage(r))} | ${[...ins, ...fl].filter(x => !/=(Stone|Steam)$/.test(x)).join(", ")}`);
    }
  }
}
