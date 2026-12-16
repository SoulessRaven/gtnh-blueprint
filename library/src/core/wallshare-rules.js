// Wallsharing rules per machine (src/wallshare.ts uses them; so does
// scripts/multiblock-list.mjs for MULTIBLOCKS.md). Sources: the mods' code,
// the GTNH quest book and wiki; data/wallshare-research.md in the repo.
// Keys are MULTIBLOCKS keys. Share modes: "yes" (default), "no", "apart".

/** The general rules, as the mods and the GTNH quest book state them. */
export const WALLSHARE_RULES = [
  "GregTech multiblocks (GregTech, GT++, TecTech, BartWorks, GoodGenerator, KubaTech, kekztech, gtnhlanth, Twist Space Technology, Science Not Leisure) may share any of their sides: casings, glass, coils, hatches and buses. Each machine checks its own blocks; nothing owns a casing.",
  "A shared block must be one both machines accept there. A hatch can only be shared where both machines have a hatch spot that takes it.",
  "A shared block still counts toward each machine's minimum casing count.",
  "Maintenance and muffler hatches are always safe to share. Input and output hatches and buses can be shared (each machine reads and fills them).",
  "Energy hatches can be shared, but each only carries its amperage (2A for a normal one): every machine on it must be able to run on that power together, or they all power-fail.",
  "Hatches that serve one controller only (Rotor Assembly of the legacy XL turbines, TFFT Multi I/O Hatch, Vault Port Assembly, Vacuum Conveyor hatches, Pattern Access Hatch, Bottled Chaos Credential Hatch, a Quantum Computer's Optical Transmission Connector) cannot be shared: the machine that formed last takes them.",
  "A muffler hatch needs air in front of it (an advanced muffler: three blocks). Pipes and wires count as blocks. An Air Intake Hatch needs air in front of it too.",
  "Spots a machine needs empty (Mandatory Air in its hologram) must stay empty: the other machine may not put anything there.",
  "Output hatches and buses push into an inventory next to their front; a shared one pushes for every machine on it.",
  "Railcraft machines and tanks, Forestry alvearies, AE2 crafting CPUs and quantum bridges merge with any block of the same kind they touch: build them apart. Tinkers' smelteries, IC2 reactors, Draconic Evolution structures, Stargates and Thaumcraft's formed machines claim their blocks for one structure: do not share them.",
];

export const NOTES = {
  "gregtech:12600": ["Only one controller allowed, no wallsharing (its tooltip). Its casings are found by flooding every connected L.E.S.U. casing."],
  "gregtech:21001": ["No block that could be part of a Quantum Computer may touch its outside, or it fails (its tooltip)."],
  "gregtech:15311": ["Chained Quantum Computers cannot share the same Optical Transmission Connector (quest book)."],
  "gregtech:1172": ["Its size is found from the controller in the ceiling out to the plascrete rim (at most 15×15, 15 high). Walls take plascrete, tier 4+ glass, doors, hatches and a few config blocks; at most 30% may be other than plascrete; at least 20 plascrete. Two cleanrooms may share a plascrete wall."],
  "gregtech:19024": ["Like the GregTech Cleanroom, up to 63×63×63: its size is scanned from the controller, so a shared wall must be a valid wall for it."],
  "gregtech:1155": ["The igniter counts the connected logs under its cover of dirt, grass or similar: logs touching another pile's logs join that pile."],
  "gregtech:12730": ["Some spots must be air but carry no hologram hint, so the check cannot see them: keep its inside empty."],
  "gregtech:12738": ["Some spots must be air but carry no hologram hint, so the check cannot see them: keep its inside empty."],
  "gregtech:15533": ["The 4×2 area in front of the Engine Intake Casings must be air (its hologram marks it)."],
  "gregtech:15534": ["Its Engine Intake Casings must not be blocked in front (only air)."],
  "gregtech:19076": ["The controller needs a clear view of the sky."],
  "gregtech:863": ["Its Solar Heaters need to see the sky."],
  "gregtech:14003": ["The cable needs open sky above."],
  "gregtech:21135": ["Needs open sky above, like the Space Elevator."],
  "gregtech:14201": ["The mob spawner goes centred directly above it, within 10 blocks up and 5 sideways."],
  "gregtech:21020": ["Mines a meteor above itself over a wide radius; keep that area free of your own blocks, and chunkload it."],
  "gregtech:19072": ["Mines a meteor above itself over a wide radius; keep that area free of your own blocks, and chunkload it."],
  "gregtech:1160": ["Its input and output hatches must be on opposite sides (its tooltip)."],
  "gregtech:13115": ["Works in pairs: two wormhole generators linked to each other."],
  "gregtech:730": ["Must be within 16 blocks of a PCB Factory."],
  "gregtech:731": ["Must be within 16 blocks of a PCB Factory."],
  "gregtech:21113": ["Linked to its partner Steamgate."],
  "gregtech:14101": ["Can wallshare, but where the input bus goes decides which machines it feeds (quest book)."],
  "gregtech:32026": ["Turn one CoAL upside down to share the component casings (quest book)."],
  "gregtech:21121": ["Its tooltip warns: keep an eye on wallsharing."],
  "gregtech:13104": ["A TFFT Multi I/O Hatch binds to one TFFT: do not share it."],
  "gregtech:21168": ["A Vault Port Assembly binds to one vault: do not share it."],
  "gregtech:9500": ["Vacuum Conveyor hatches bind to one controller: do not share them."],
  "gregtech:996": ["Its Air Intake Hatches need air in front."],
  "TConstruct:Smeltery@0": ["Each brick, drain and tank belongs to one smeltery: two smelteries cannot share a wall."],
  "IC2:blockGenerator@5": ["Reactor chambers join the first reactor next to them: do not let two reactors share or touch chambers."],
  "IC2:blockreactorvessel@0": ["Access hatches and ports serve the first reactor they find in the 3×3×3 around them: do not share them."],
  "appliedenergistics2:tile.BlockCraftingUnit@0": ["Every crafting unit touching another joins one CPU: keep separate CPUs apart."],
  "appliedenergistics2:tile.BlockQuantumLinkChamber@0": ["Its blocks join any quantum ring blocks touching them: keep two bridges apart."],
  "appliedenergistics2:tile.BlockSpatialPylon@0": ["Pylons touching each other merge into one cluster, and every pylon on a network adds to one region: keep a second set of pylons off the network and not touching."],
  "Forestry:alveary@0": ["Touching alveary blocks merge into one alveary: keep two apart."],
  "DraconicEvolution:energyStorageCore@0": ["Its pylons and stabilizers bind to one core."],
  "DraconicEvolution:reactorCore@0": ["Its stabilizers and injectors bind to one reactor core."],
  "SGCraft:stargateBase@0": ["The ring blocks merge into one gate base."],
  "witchery:altar@0": ["Each altar block remembers one core; touching altars join."],
  "Thaumcraft:blockStoneDevice@2": ["Pedestals are found by searching around the matrix: one pedestal can serve two altars."],
  "Thaumcraft:blockArcaneFurnace@0": ["Forming turns its blocks into the furnace: they cannot be shared."],
  "Thaumcraft:blockMetalDevice@10": ["Forming turns its blocks into the thaumatorium: they cannot be shared."],
  "Thaumcraft:blockAlchemyFurnace@0": ["Forming turns its blocks into the furnace: they cannot be shared."],
  "Thaumcraft:blockJar@2": ["Forming consumes the structure."],
  "ThaumicHorizons:vat@0": ["The vat walls belong to one vat; pedestals are found by searching around it."],
  "gadomancy:BlockAuraPylon@1": ["A pylon column has one master block."],
  "gadomancy:BlockNodeManipulator@5": ["Needs its pillars and pedestals at fixed spots around it."],
  "gadomancy:BlockNodeManipulator@5/portal": ["Needs its pillars and pedestals at fixed spots around it."],
  "minecraft:beacon@0": ["Each beacon counts its pyramid on its own: beacons can share pyramid blocks."],
  "minecraft:portal@0": ["Each portal checks its own frame: two portals can share a frame column."],
};
export const DRILLS = [1157, 141, 142, 149, 148, 15567, 1158, 1177, 1178, 1179, 143, 144];
for (const id of DRILLS) (NOTES[`gregtech:${id}`] ??= []).push("Its mining pipe goes down from the block behind the controller, and it works the ground below: leave that column free.");
for (const id of [865, 866, 31073, 31074, 31076]) (NOTES[`gregtech:${id}`] ??= []).push("Its Rotor Assembly binds to one turbine: do not share it.");
for (const id of [9403, 9404, 9405, 9406, 9408, 9409, 9412, 9414]) (NOTES[`gregtech:${id}`] ??= []).push("Must be within 64 blocks of the Water Purification Plant, linked with a data stick.");
for (const id of [15412, 15413, 15414, 15415]) (NOTES[`gregtech:${id}`] ??= []).push("A module of the Forge of the Gods: built into it.");

export const MODES = {
  "gregtech:12600": "no", "gregtech:21001": "apart",
  "TConstruct:Smeltery@0": "no", "IC2:blockGenerator@5": "apart", "IC2:blockreactorvessel@0": "no",
  "appliedenergistics2:tile.BlockCraftingUnit@0": "apart", "appliedenergistics2:tile.BlockQuantumLinkChamber@0": "apart", "appliedenergistics2:tile.BlockSpatialPylon@0": "apart",
  "Forestry:alveary@0": "apart", "DraconicEvolution:energyStorageCore@0": "no", "DraconicEvolution:reactorCore@0": "no",
  "SGCraft:stargateBase@0": "apart", "witchery:altar@0": "apart",
  "Thaumcraft:blockArcaneFurnace@0": "no", "Thaumcraft:blockMetalDevice@10": "no", "Thaumcraft:blockAlchemyFurnace@0": "no", "Thaumcraft:blockJar@2": "no",
  "ThaumicHorizons:vat@0": "no", "gadomancy:BlockAuraPylon@1": "no", "gadomancy:BlockNodeManipulator@5": "no", "gadomancy:BlockNodeManipulator@5/portal": "no",
};
export const CLEARANCE = {
  "gregtech:19076": ["sky"], "gregtech:14003": ["sky"], "gregtech:21135": ["sky"],
};
for (const id of DRILLS) CLEARANCE[`gregtech:${id}`] = ["below"];


/** Share mode, notes and clearance for a machine key. */
export function wallshareRule(key) {
  const share = MODES[key] ?? (key.startsWith("Railcraft:") ? "apart" : "yes");
  const notes = [...(NOTES[key] ?? [])];
  if (key.startsWith("Railcraft:")) notes.unshift("Railcraft multiblock blocks keep one master each, and a ring around the pattern must not hold another block of the same kind: build two apart.");
  return { share, notes, clearance: CLEARANCE[key] ?? [] };
}
