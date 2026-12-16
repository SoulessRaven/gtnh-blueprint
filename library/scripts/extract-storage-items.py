#!/usr/bin/env python3
"""Storage items that are not blocks: AE2 cards and cells, LP modules and
upgrades, drawer / barrel / chest / tank upgrades. A design cannot show them,
but a plan has to count them, so each gets its key, its in-game name, the
stage it can be made at, and what it does.

Usage: python3 -I extract-storage-items.py <mods dir> <config dir> <tiers.json> <out.json>

Names come from each mod's en_US.lang. Stages come from tiers.json, which
compute-tiers.mjs builds from the 2.9.2 recipe dump. Numbers come from the
mods' configs (read here) and their code. The code numbers were read with
javap from the 2.9.2 jars and are written below with the class they came
from. Re-read those classes when a jar changes.
"""
import json
import os
import re
import sys
import zipfile

MODS, CONFIG, TIERS, OUT = sys.argv[1:5]

tiers = json.load(open(TIERS))
STAGES = tiers["stages"]
TIER_ITEMS = tiers["items"]


def stage(key):
    t = TIER_ITEMS.get(key)
    return STAGES[t[0]] if t else None


def jar(prefix):
    for n in sorted(os.listdir(MODS)):
        if n.lower().startswith(prefix.lower()) and n.endswith(".jar"):
            return os.path.join(MODS, n)
    raise SystemExit(f"no jar {prefix}* in {MODS}")


def lang(prefix, path):
    d = {}
    with zipfile.ZipFile(jar(prefix)) as z:
        for line in z.read(path).decode("utf8", "replace").splitlines():
            if "=" in line and not line.startswith("#"):
                k, v = line.split("=", 1)
                d[k.strip()] = re.sub(r"§.|%s", "", v.strip())
    return d


def cfg(name):
    return open(os.path.join(CONFIG, name), encoding="utf8", errors="replace").read()


def cfg_int(text, key):
    m = re.search(rf"I:{key}=(\d+)", text)
    return int(m.group(1)) if m else None


items = []


def add(key, name, mod, kind, rule, **extra):
    row = {"key": key, "name": name, "mod": mod, "kind": kind, "stage": stage(key), "rule": rule}
    if key not in TIER_ITEMS:
        row["noRecipe"] = True
    row.update({k: v for k, v in extra.items() if v is not None})
    items.append(row)


# --- AE2 upgrade cards ------------------------------------------------------
AE = lang("appliedenergistics2", "assets/appliedenergistics2/lang/en_US.lang")
FC = lang("ae2fc", "assets/ae2fc/lang/en_US.lang")
TE = lang("thaumicenergistics", "assets/thaumicenergistics/lang/en_US.lang")
TH = lang("ae2thing", "assets/ae2thing/lang/en_US.lang")
AB = lang("ae2thing", "assets/ae2thing_ab/lang/en_US.lang")

# appeng.items.materials.MaterialType: card name -> ItemMultiMaterial damage.
CARD_META = {
    "CardRedstone": 26, "CardCapacity": 27, "CardFuzzy": 29, "CardSpeed": 30, "CardInverter": 31,
    "CardCrafting": 53, "CardPatternCapacity": 54, "CardOreFilter": 55, "CardSuperSpeed": 56,
    "CardAdvancedBlocking": 63, "CardSticky": 64, "CardLockCrafting": 65, "CardFakeCrafting": 66,
    "CardSuperluminalSpeed": 67, "CardVoidOverflow": 68, "CardDistribution": 69,
}
UPGRADE_CARD = {
    "REDSTONE": "CardRedstone", "CAPACITY": "CardCapacity", "FUZZY": "CardFuzzy", "SPEED": "CardSpeed",
    "INVERTER": "CardInverter", "CRAFTING": "CardCrafting", "PATTERN_CAPACITY": "CardPatternCapacity",
    "ORE_FILTER": "CardOreFilter", "SUPERSPEED": "CardSuperSpeed", "ADVANCED_BLOCKING": "CardAdvancedBlocking",
    "STICKY": "CardSticky", "LOCK_CRAFTING": "CardLockCrafting", "FAKE_CRAFTING": "CardFakeCrafting",
    "SUPERLUMINALSPEED": "CardSuperluminalSpeed", "VOID_OVERFLOW": "CardVoidOverflow",
    "DISTRIBUTION": "CardDistribution",
}
CARD_RULE = {
    "CardRedstone": "Adds a redstone mode: the device runs only with, without, or on a pulse of redstone.",
    "CardCapacity": "Opens more filter slots: buses 1 → 5 → 9 with 0/1/2 cards; storage bus and formation plane 18 + 9 per card, up to 63.",
    "CardFuzzy": "Filter matches by damage range or ignores NBT, instead of the exact item.",
    "CardSpeed": "Acceleration Card. Buses: items per operation 1 → 8, 32, 64, 96 with 1–4 cards. IO Port, Inscriber, Assembler and Growth Chamber: faster work.",
    "CardInverter": "Filter becomes a blacklist.",
    "CardCrafting": "Export bus and level emitter can ask the network to craft what they need; interface can request crafts for its stock.",
    "CardPatternCapacity": "Each card opens 9 more pattern slots on an interface (9 → 36 with 3).",
    "CardOreFilter": "Filter by ore dictionary name instead of item slots.",
    "CardSuperSpeed": "Hyper-Acceleration Card. Adds to a bus's items per operation: +16, +128, +1024, +8192 with 1–4 cards. Also IO Port.",
    "CardAdvancedBlocking": "Interface blocking mode gains a loose mode: block on any item that is in this ME system.",
    "CardSticky": "Items already stored here go here first; a sticky cell or bus is filled before others.",
    "CardLockCrafting": "Interface holds back patterns: until a redstone pulse, until the result comes back, or while redstone is high/low.",
    "CardFakeCrafting": "When this interface pushes a job's final recipe, the crafting job counts as finished without waiting for the result to come back.",
    "CardSuperluminalSpeed": "Adds to a bus's items per operation: +131072, +1048576, +8388608, +67108864 with 1–4 cards. Also IO Port.",
    "CardVoidOverflow": "Cell destroys items that would not fit, instead of refusing them.",
    "CardDistribution": "Cell splits its bytes evenly between its partitioned types.",
}
# Registration.class (AE2), CommonProxy.class (ae2fc), AEPartsEnum (Thaumic Energistics):
# Upgrades.X.registerItem(device, max). Devices are ae2.json part names or catalog keys.
AE_CELLS = {
    "cell1k": "appliedenergistics2:item.ItemBasicStorageCell.1k@0",
    "cell4k": "appliedenergistics2:item.ItemBasicStorageCell.4k@0",
    "cell16k": "appliedenergistics2:item.ItemBasicStorageCell.16k@0",
    "cell64k": "appliedenergistics2:item.ItemBasicStorageCell.64k@0",
    "cell256k": "appliedenergistics2:item.ItemAdvancedStorageCell.256k@0",
    "cell1024k": "appliedenergistics2:item.ItemAdvancedStorageCell.1024k@0",
    "cell4096k": "appliedenergistics2:item.ItemAdvancedStorageCell.4096k@0",
    "cell16384k": "appliedenergistics2:item.ItemAdvancedStorageCell.16384k@0",
    "cellContainer": "appliedenergistics2:item.ItemExtremeStorageCell.Container@0",
    "cellQuantum": "appliedenergistics2:item.ItemExtremeStorageCell.Quantum@0",
    "cellSingularity": "appliedenergistics2:item.ItemExtremeStorageCell.Singularity@0",
    "cellUniverse": "appliedenergistics2:item.ItemExtremeStorageCell.Universe@0",
}
AE_CELLS_ALL = list(AE_CELLS.values())
VOIDCELL = "appliedenergistics2:item.ItemVoidStorageCell@0"
PORTABLE = "appliedenergistics2:item.ToolPortableCell@0"
VIEWCELL = "appliedenergistics2:item.ItemViewCell@0"
CANNON = "appliedenergistics2:item.ToolMassCannon@0"
IFACE_B = "appliedenergistics2:tile.BlockInterface@0"
FC_CELLS = {k: f"ae2fc:fluid_storage{k}@0" for k in (1, 4, 16, 64, 256, 1024, 4096, 16384)}
FC_MCELLS = {k: f"ae2fc:multi_fluid_storage{k}@0" for k in (1, 4, 16, 64, 256, 1024, 4096, 16384)}
FC_BIG = ["ae2fc:fluid_storage.quantum@0", "ae2fc:fluid_storage.singularity@0"]
FC_UNI = "ae2fc:fluid_storage.Universe@0"
FC_VOID = "ae2fc:fluid_storage.void@0"
FC_IFACE_B = "ae2fc:fluid_interface@0"

CARDS = {
    "CRAFTING": [("Interface", 1), (IFACE_B, 1), ("P2PTunnelInterface", 1), ("LevelEmitter", 1), ("ExportBus", 1),
                 (FC_IFACE_B, 1), ("part_fluid_interface", 1), ("part_fluid_p2p_interface", 1), ("part_fluid_export", 1),
                 ("EssentiaExportBus", 1)],
    "PATTERN_CAPACITY": [("Interface", 3), (IFACE_B, 3), ("P2PTunnelInterface", 3),
                         (FC_IFACE_B, 3), ("part_fluid_interface", 3), ("part_fluid_p2p_interface", 3)],
    "ADVANCED_BLOCKING": [("Interface", 1), (IFACE_B, 1), (FC_IFACE_B, 1), ("part_fluid_interface", 1)],
    "FAKE_CRAFTING": [("Interface", 1), (IFACE_B, 1), (FC_IFACE_B, 1), ("part_fluid_interface", 1), ("part_fluid_p2p_interface", 1)],
    "LOCK_CRAFTING": [("Interface", 1), (IFACE_B, 1), ("P2PTunnelInterface", 1),
                      (FC_IFACE_B, 1), ("part_fluid_interface", 1), ("part_fluid_p2p_interface", 1)],
    "FUZZY": [("Interface", 3), (IFACE_B, 3), ("P2PTunnelInterface", 3), ("LevelEmitter", 1), ("ImportBus", 1),
              ("ExportBus", 1), ("StorageBus", 1), ("FormationPlane", 1)]
             + [(c, 1) for c in AE_CELLS_ALL + [VOIDCELL, PORTABLE, VIEWCELL, CANNON]]
             + [(FC_IFACE_B, 3), ("part_fluid_interface", 3), ("part_fluid_p2p_interface", 3)],
    "SPEED": [("appliedenergistics2:tile.BlockIOPort@0", 3), ("ImportBus", 4), ("ExportBus", 4), (CANNON, 4),
              ("appliedenergistics2:tile.BlockMolecularAssembler@0", 5), ("appliedenergistics2:tile.BlockInscriber@0", 3),
              ("appliedenergistics2:tile.BlockAdvancedInscriber@0", 5), ("appliedenergistics2:tile.BlockCrystalGrowthChamber@0", 3),
              ("part_fluid_import", 4), ("part_fluid_export", 4), ("EssentiaImportBus", 4), ("EssentiaExportBus", 4)],
    "SUPERSPEED": [("appliedenergistics2:tile.BlockIOPort@0", 3), ("ImportBus", 4), ("ExportBus", 4),
                   ("part_fluid_import", 4), ("part_fluid_export", 4)],
    "SUPERLUMINALSPEED": [("appliedenergistics2:tile.BlockIOPort@0", 3), ("ImportBus", 4), ("ExportBus", 4)],
    "REDSTONE": [("appliedenergistics2:tile.BlockIOPort@0", 1), ("ImportBus", 1), ("ExportBus", 1),
                 ("part_fluid_import", 1), ("part_fluid_export", 1), ("EssentiaImportBus", 1), ("EssentiaExportBus", 1)],
    "CAPACITY": [("ImportBus", 2), ("ExportBus", 2), ("StorageBus", 5), ("FormationPlane", 5),
                 ("part_fluid_import", 2), ("part_fluid_export", 2), ("part_fluid_storage_bus", 5),
                 ("EssentiaImportBus", 2), ("EssentiaExportBus", 2), ("EssentiaStorageBus", 1)],
    "ORE_FILTER": [("ImportBus", 1), ("ExportBus", 1), ("StorageBus", 1)]
                  + [(c, 1) for c in AE_CELLS_ALL + [VOIDCELL, PORTABLE, VIEWCELL]],
    "INVERTER": [(c, 1) for c in AE_CELLS_ALL + [VOIDCELL, PORTABLE, VIEWCELL]]
                + [("StorageBus", 1), ("FormationPlane", 1), (CANNON, 1), ("part_fluid_storage_bus", 1), (FC_VOID, 1)]
                + [(c, 1) for c in list(FC_CELLS.values()) + list(FC_MCELLS.values()) + FC_BIG + [FC_UNI]]
                + [("EssentiaStorageBus", 1)],
    "STICKY": [(c, 1) for c in AE_CELLS_ALL + [VOIDCELL, PORTABLE]]
              + [("StorageBus", 1), ("part_fluid_storage_bus", 1), (FC_VOID, 1)]
              + [(c, 1) for c in list(FC_CELLS.values()) + list(FC_MCELLS.values()) + FC_BIG + [FC_UNI]]
              + [("EssentiaStorageBus", 1)],
    "VOID_OVERFLOW": [(c, 1) for c in AE_CELLS_ALL]
                     + [(c, 1) for c in list(FC_CELLS.values()) + list(FC_MCELLS.values()) + [FC_BIG[0]]],
    "DISTRIBUTION": [(c, 1) for c in AE_CELLS_ALL] + [(c, 1) for c in FC_MCELLS.values()],
}
for up, card in UPGRADE_CARD.items():
    key = f"appliedenergistics2:item.ItemMultiMaterial@{CARD_META[card]}"
    name = AE.get(f"item.appliedenergistics2.ItemMaterial.{card}.name", card)
    add(key, name, "appliedenergistics2", "card", CARD_RULE[card],
        fits=[{"device": d, "max": n} for d, n in CARDS.get(up, [])])

# Upgrade slots a device has (getUpgradeSlots / UpgradeInventory size).
UPGRADE_SLOTS = {
    "ImportBus": 4, "ExportBus": 4, "LevelEmitter": 4, "StorageBus": 5, "FormationPlane": 5,
    "Interface": 4, IFACE_B: 4, "P2PTunnelInterface": 4,
    "appliedenergistics2:tile.BlockIOPort@0": 3, "appliedenergistics2:tile.BlockInscriber@0": 3,
    "appliedenergistics2:tile.BlockAdvancedInscriber@0": 5, "appliedenergistics2:tile.BlockMolecularAssembler@0": 5,
    "cell": 5,
}

# --- AE2 / add-on storage cells ---------------------------------------------
# AEBaseCell: bytes = k*1024, 63 types, bytes per type 8/32/128/512 (basic),
# 2048/8192/32768/131072 (advanced). ItemExtremeStorageCell(name, bytes, types,
# perType, idle). AEItemStackType.getAmountPerByte = 8, AEFluidStackType = 2048,
# AEEssentiaStackType = 2, AEManaStackType = 500.
def cell(key, name, mod, unit, per, bytes_, types, per_type, rule=None):
    one = (bytes_ - per_type) * per if bytes_ is not None else None
    add(key, name, mod, "cell", rule or f"{bytes_:,} bytes, up to {types} types; {per} {unit} per byte, {per_type} bytes per type.",
        cell={"bytes": bytes_, "types": types, "perType": per_type, "unitsPerByte": per, "unit": unit, "oneType": one})


for k, pt in zip((1, 4, 16, 64), (8, 32, 128, 512)):
    cell(f"appliedenergistics2:item.ItemBasicStorageCell.{k}k@0", AE.get(f"item.appliedenergistics2.ItemBasicStorageCell.{k}k.name"),
         "appliedenergistics2", "items", 8, k * 1024, 63, pt)
for k, pt in zip((256, 1024, 4096, 16384), (2048, 8192, 32768, 131072)):
    cell(f"appliedenergistics2:item.ItemAdvancedStorageCell.{k}k@0", AE.get(f"item.appliedenergistics2.ItemAdvancedStorageCell.{k}k.name"),
         "appliedenergistics2", "items", 8, k * 1024, 63, pt)
for nm, b, ty, pt in (("Container", 65536, 1, 8), ("Quantum", 134217727, 1, 8),
                      ("Singularity", 576460752303423487, 1, 4096), ("Universe", 576460752303423487, 63, 16384)):
    cell(f"appliedenergistics2:item.ItemExtremeStorageCell.{nm}@0", AE.get(f"item.appliedenergistics2.ItemExtremeStorageCell.{nm}.name"),
         "appliedenergistics2", "items", 8, b, ty, pt,
         rule=("Block Container cell: holds 1 type of block, " if nm == "Container" else "") +
              f"{b:,} bytes, {ty} type{'s' if ty > 1 else ''}, {pt} bytes per type, 8 items per byte.")
add(VOIDCELL, AE.get("item.appliedenergistics2.ItemVoidStorageCell.name"), "appliedenergistics2", "cell",
    "Accepts and destroys whatever its partition allows. Use with a partition, or it voids everything sent to it.")
add(VIEWCELL, AE.get("item.appliedenergistics2.ItemViewCell.name"), "appliedenergistics2", "cell",
    "Goes in a terminal's view-cell slots to filter what the terminal shows. Stores nothing.")
for k, sz in (("2Cubed", 2), ("16Cubed", 16), ("128Cubed", 128)):
    add(f"appliedenergistics2:item.ItemSpatialStorageCell.{k}@0", AE.get(f"item.appliedenergistics2.ItemSpatialStorageCell.{k}.name"),
        "appliedenergistics2", "cell", f"Spatial IO Port cell: holds the blocks inside a spatial pylon frame up to {sz}×{sz}×{sz}.")
# ae2fc ItemBasicFluidStorageCell: k*1024 bytes, 1 type, 8 per type.
# ItemMultiFluidStorageCell: 5 types, per type as AE item cells.
for k in (1, 4, 16, 64, 256, 1024, 4096, 16384):
    cell(FC_CELLS[k], FC.get(f"item.fluid_storage.{k}.name"), "ae2fc", "L", 2048, k * 1024, 1, 8)
for k, pt in zip((1, 4, 16, 64, 256, 1024, 4096, 16384), (8, 32, 128, 512, 2048, 8192, 32768, 131072)):
    cell(FC_MCELLS[k], FC.get(f"item.multi_fluid_storage.{k}.name"), "ae2fc", "L", 2048, k * 1024, 5, pt)
for nm, key, b, pt, ty in (("quantum", FC_BIG[0], 134217727, 8, 1), ("singularity", FC_BIG[1], 2251799813685247, 8, 1),
                           ("Universe", FC_UNI, 4503599627370495, 16384, 63)):
    cell(key, FC.get(f"item.fluid_storage.{nm}.name"), "ae2fc", "L", 2048, b, ty, pt)
add(FC_VOID, FC.get("item.fluid_storage.void.name"), "ae2fc", "cell", "Fluid void cell: destroys the fluids its partition allows.")
# Thaumic Energistics EnumEssentiaStorageTypes: bytes, max aspect types.
for nm, b, ty in (("1k", 1024, 12), ("4k", 4096, 12), ("16k", 16384, 12), ("64k", 65536, 12), ("256k", 262144, 24),
                  ("1024k", 1048576, 36), ("4096k", 4194304, 48), ("16384k", 16777216, 60),
                  ("quantum", 134217727, 1), ("singularity", 2305843009213693951, 1)):
    meta = {"1k": 0, "4k": 1, "16k": 2, "64k": 3, "256k": 5, "1024k": 6, "4096k": 7, "16384k": 8, "quantum": 9, "singularity": 10}[nm]
    add(f"thaumicenergistics:storage.essentia@{meta}", TE.get(f"thaumicenergistics.item.essentia.cell.{nm}.name"), "thaumicenergistics",
        "cell", f"{b:,} bytes, up to {ty} aspect type{'s' if ty > 1 else ''}; 2 essentia per byte.",
        cell={"bytes": b, "types": ty, "unitsPerByte": 2, "unit": "essentia"})
# ae2thing_ab ItemManaCell: k*1000 bytes, 1 type, 0 per type, 500 mana per byte.
for k in (1, 4, 16, 64, 256):
    cell(f"ae2thing_ab:mana_cell_{k}k@0", AB.get(f"item.mana_cell_{k}k.name"), "ae2thing", "mana", 500, k * 1000, 1, 0)
for nm in ("infinity_cell", "infinity_fluid_cell", "infinity_essentia_cell", "infinity_universal_cell"):
    add(f"ae2thing:{nm}@0", TH.get(f"item.{nm}.name"), "ae2thing", "cell",
        "Late-game ae2thing cell (capacity not read from code here; check NEI).")

# --- Logistics Pipes ---------------------------------------------------------
LP = lang("logisticspipes", "assets/logisticspipes/lang/en_US.lang")
# ItemModule constants -> lang key; extractor/provider numbers from each
# Module*.ticksToAction / itemsToExtract / stacksToExtract / neededEnergy.
MODULES = {
    0: ("ModuleBlank", "Crafting ingredient for the other modules. Does nothing in a chassis."),
    1: ("ModuleItemSink", "Passive destination: the inventory accepts the items in its filter (or, set to default route, anything nobody else wants)."),
    2: ("ModulePassiveSupplier", "Accepts the filtered items only until the inventory holds the set amounts."),
    3: ("ModuleExtractor", "Pulls from the inventory and sends to any sink: 5 items every 20 ticks, 5 LP energy each."),
    4: ("ModulePolymorphicItemSink", "Accepts any item that is already in the inventory."),
    5: ("ModuleQuickSort", "Empties the inventory by sending stacks to wherever they are wanted."),
    6: ("ModuleTerminus", "Sink for the filtered items at Terminus priority: below ItemSink and Passive Supplier, above the OreDict / Mod / Type-filter sinks and the default route."),
    7: ("ModuleAdvancedExtractor", "Extractor with a filter: 5 items every 20 ticks, 6 LP energy."),
    8: ("ModuleApiaristAnalyser", "Bee analyser for Forestry setups."),
    9: ("ModuleApiaristSink", "Sink by bee genetics."),
    10: ("ModuleApiaristRefiller", "Refills apiaries with princesses and drones."),
    11: ("ModuleApiaristTerminus", "Terminus for drones."),
    12: ("ModuleModBasedItemSink", "Sink for every item from the listed mods."),
    13: ("ModuleOreDictItemSink", "Sink by ore dictionary name."),
    14: ("ModuleCCBasedQuickSort", "QuickSort controlled by ComputerCraft."),
    15: ("ModuleCCBasedItemSink", "ItemSink controlled by ComputerCraft."),
    16: ("ModuleCreativeTabBasedItemSink", "Sink for every item in the listed creative tabs."),
    17: ("ModuleTypeFilterItemSink", "Sink by GregTech item type (ore, dust, ingot…)."),
    30: ("ModuleThaumicAspectSink", "Sink by Thaumcraft aspect."),
    31: ("ModuleEnchantmentSink", "Sink for enchanted items."),
    103: ("ModuleExtractorMk2", "Extractor: 32 items every 20 ticks, 7 LP energy."),
    107: ("ModuleAdvancedExtractorMK2", "Filtered extractor: 32 items every 20 ticks, 8 LP energy."),
    131: ("ModuleEnchantmentSinkMK2", "Sink for enchanted items, with a filter."),
    203: ("ModuleExtractorMk3", "Extractor: 64 items every tick, 10 LP energy."),
    207: ("ModuleAdvancedExtractorMK3", "Filtered extractor: 64 items every tick, 11 LP energy."),
    300: ("ModuleElectricManager", "Charges or discharges IC2 items in the inventory."),
    301: ("ModuleElectricBuffer", "Buffers IC2 charged items."),
    500: ("ModuleProvider", "Provider: on request sends 8 items, 1 stack per operation, 1 LP energy."),
    501: ("ModuleProviderMk2", "Provider: on request sends 128 items, 8 stacks per operation, 2 LP energy."),
    502: ("ModuleActiveSupplier", "Requests items from the network to keep the inventory stocked."),
    600: ("ModuleCrafter", "Crafting-pipe behaviour inside a chassis: offers its recipe to the network."),
    601: ("ModuleCrafterMK2", "Crafting module, faster."),
    602: ("ModuleCrafterMK3", "Crafting module, fastest, with a buffer."),
}
for meta, (lk, rule) in MODULES.items():
    add(f"LogisticsPipes:item.itemModule@{meta}", LP.get(f"item.{lk}", lk), "LogisticsPipes", "module", rule)
# PipeLogisticsChassiMkN.getChassiSize: 1, 2, 3, 4, 8.
for n, size in ((1, 1), (2, 2), (3, 3), (4, 4), (5, 8)):
    add(f"LogisticsPipes:item.PipeLogisticsChassiMk{n}@0", LP.get(f"item.PipeLogisticsChassiMk{n}", f"Chassis Mk{n}"), "LogisticsPipes",
        "chassis", f"Logistics chassis pipe: holds {size} module{'s' if size > 1 else ''}; each module works on the inventory the chassis faces.",
        slots=size)
# ItemUpgrade constants; UpgradeManager: 9 upgrade slots per pipe.
# Allowed pipes from each upgrade's isAllowedForPipe/isAllowedForModule.
UPGRADES = {
    **{i: (f"SneakyUpgrade{d}", f"Pipe inserts/extracts on the {d.lower()} face of the inventory instead of the face it touches. Item sinks and all pipes.")
       for i, d in enumerate(("UP", "DOWN", "NORTH", "SOUTH", "EAST", "WEST"))},
    6: ("CombinedSneakyUpgrade", "Sneaky upgrade that can set a different face per module."),
    **{10 + i: (f"ConnectionUpgrade{d}", f"Pipe does not connect toward {d.lower()}.")
       for i, d in enumerate(("UP", "DOWN", "NORTH", "SOUTH", "EAST", "WEST"))},
    20: ("SpeedUpgrade", "Items leave this pipe faster. Any pipe."),
    21: ("AdvancedSatelliteUpgrade", "Crafting pipe/module: each ingredient slot can use its own satellite."),
    22: ("FluidCraftingUpgrade", "Crafting pipe/module: recipe can take fluids (one slot per upgrade, up to 3)."),
    23: ("CraftingByproductUpgrade", "Crafting pipe/module: by-products in the machine are extracted and sent away."),
    24: ("PatternUpgrade", "Active supplier: places items by pattern slot (placement rules)."),
    25: ("FuzzyUpgrade", "Crafting pipe/module and basic pipe/ItemSink: match by ore dictionary or ignore damage/NBT."),
    26: ("CraftingCleanupUpgrade", "Crafting pipe/module: clears leftover ingredients from the machine (up to 4)."),
    30: ("PowerTransportationUpgrade", "Pipe carries LP power along to the next pipes."),
    32: ("RFPowerSupplierUpgrade", "Pipe supplies RF from LP power to the attached block."),
    41: ("CraftingMonitoringUpgrade", "Request table: shows running crafting jobs."),
    42: ("OpaqueUpgrade", "Pipe renders as a solid block (no visible items)."),
    43: ("LogicControllerUpgrade", "Adds logic control to the pipe."),
    44: ("UpgradeModuleUpgrade", "Chassis: lets each module have its own upgrades."),
}
for meta, (lk, rule) in UPGRADES.items():
    add(f"LogisticsPipes:item.itemUpgrade@{meta}", LP.get(f"item.{lk}", lk), "LogisticsPipes", "upgrade", rule)

# --- Storage Drawers ---------------------------------------------------------
SDL = lang("StorageDrawers", "assets/storagedrawers/lang/en_US.lang")
SDC = cfg("StorageDrawers.cfg")
SD_MULT = {lv: cfg_int(SDC, f"level{lv}Mult") for lv in range(2, 9)}
for lv, mat in zip(range(2, 9), ("iron", "gold", "obsidian", "diamond", "emerald", "ruby", "tanzanite")):
    add(f"StorageDrawers:upgrade@{lv}", SDL.get(f"item.storagedrawers.upgrade.{mat}.name"), "StorageDrawers", "upgrade",
        f"Storage multiplier ×{SD_MULT[lv]}. Multipliers in a drawer's 5 upgrade slots add up; capacity = base stacks × sum.",
        multiplier=SD_MULT[lv])
for key, lk, rule in (
    ("StorageDrawers:upgradeStatus@1", "upgradeStatus.level1", "Shows when a drawer is full."),
    ("StorageDrawers:upgradeStatus@2", "upgradeStatus.level2", "Shows each drawer's fill level."),
    ("StorageDrawers:upgradeVoid@0", "upgradeVoid", "Destroys items inserted past capacity (keeps the drawer accepting)."),
    ("StorageDrawers:upgradeRedstone@0", "upgradeRedstone.combined", "Redstone signal from total fill."),
    ("StorageDrawers:upgradeRedstone@1", "upgradeRedstone.max", "Redstone signal from the fullest slot."),
    ("StorageDrawers:upgradeRedstone@2", "upgradeRedstone.min", "Redstone signal from the emptiest slot."),
    ("StorageDrawers:upgradeDowngrade@0", "upgradeDowngrade", "Sets base storage to 1 stack per drawer."),
    ("StorageDrawers:upgradeLock@0", "upgradeLock", "Locks a drawer to its item even when empty."),
    ("StorageDrawers:shroudKey@0", "shroudKey", "Hides item labels."),
    ("StorageDrawers:quantifyKey@0", "quantifyKey", "Shows item counts on the drawer face."),
    ("StorageDrawers:personalKey@0", "personalKey.default", "Only the owner can use the drawer."),
    ("StorageDrawers:upgradeTemplate@0", "upgradeTemplate", "Blank used to craft the other upgrades."),
):
    add(key, SDL.get(f"item.storagedrawers.{lk}.name"), "StorageDrawers", "upgrade", rule)

# --- JABBA ---------------------------------------------------------------------
JB = lang("JABBA", "assets/jabba/lang/en_US.lang")
JBC = cfg("JABBA.cfg")
STACKS = cfg_int(JBC, "stacksSize") or 64
MAXTIER = cfg_int(JBC, "maxCraftableTier")
mats = re.search(r"S:materialList <(.*?)>", JBC, re.S)
MATS = [m.strip() for m in mats.group(1).split("\n") if m.strip()] if mats else []
# UpgradeCore enum order = item damage: (lang key, slots used, rule).
CORE = [
    ("storage", 1, f"+{STACKS} stacks"), ("ender", 2, "BSpace: link barrels with the tuning fork to share one inventory"),
    ("redstone", 1, "enables redstone facades (signal by fill)"), ("hopper", 1, "enables hopper facades (push items out of that face)"),
    ("storage3", 3, f"+{3 * STACKS} stacks"), ("storage9", 9, f"+{9 * STACKS} stacks"), ("storage27", 27, f"+{27 * STACKS} stacks"),
    ("void", 2, "destroys items past capacity"), ("storage81", 81, f"+{81 * STACKS} stacks"),
    ("storage243", 243, f"+{243 * STACKS} stacks"), ("creative", 1, "creative"), ("storage729", 729, f"+{729 * STACKS} stacks"),
    ("storage2187", 2187, f"+{2187 * STACKS} stacks"), ("storage6561", 6561, f"+{6561 * STACKS} stacks"),
]
for meta, (lk, slots, what) in enumerate(CORE):
    key = f"JABBA:upgradeCore@{meta}"
    if key not in TIER_ITEMS and lk == "creative":
        continue
    add(key, JB.get(f"item.upgrade.core.{lk}.name"), "JABBA", "upgrade",
        f"Core upgrade, uses {slots} core slot{'s' if slots > 1 else ''}: {what}.", slots=slots)
# StructuralLevel: level L gives 2^L - 1 core slots (sum of 2^i, i < L).
for meta in range(len(MATS)):
    lv = meta + 1
    add(f"JABBA:upgradeStructural@{meta}", f"Structural MK{lv}", "JABBA", "upgrade",
        f"Structural level {lv} (made with {MATS[meta].replace('Ore.', '')}): barrel gets {2 ** lv - 1} core slots. Apply levels in order.",
        level=lv, coreSlots=2 ** lv - 1)
for key, lk, rule in (
    ("JABBA:upgradeSide@1", "upgrade.side.hopper", "Facade: hopper output on that face."),
    ("JABBA:upgradeSide@2", "upgrade.side.redstone", "Facade: redstone output on that face."),
    ("JABBA:hammer@0", "hammer.normal", "Removes upgrades (mode picks which)."),
    ("JABBA:tuningFork@0", "fork", "Links BSpace barrels."),
    ("JABBA:mover@0", None, "Dolly: picks up a container with its contents."),
    ("JABBA:moverDiamond@0", None, "Diamond dolly: also moves spawners and more containers."),
):
    add(key, JB.get(f"item.{lk}.name") if lk else ("Dolly" if key.endswith("mover@0") else "Diamond Dolly"), "JABBA", "tool", rule)

# --- Iron Chests and Iron Tanks: in-place upgrades -------------------------
IC = lang("IronChest", "assets/ironchest/lang/en_US.lang")
IT = lang("irontanks", "assets/irontank/lang/en_US.lang")
for key in sorted(TIER_ITEMS):
    m = re.match(r"IronChest:(\w+)Upgrade@0$", key)
    if m:
        add(key, IC.get(f"item.ironchest:{m.group(1).upper()}.name", m.group(1)), "IronChest", "upgrade",
            "Right-click a placed chest of the first kind: it becomes the second kind and keeps its contents.")
    m = re.match(r"irontank:(\w+)Upgrade@0$", key)
    if m:
        add(key, IT.get(f"item.irontank:{m.group(1)}Upgrade.name", m.group(1)), "irontank", "upgrade",
            "Right-click a placed tank of the first kind: it becomes the second kind and keeps its fluid.")

# --- Rules: how the systems work, for planning ------------------------------
SD_CTRL_RANGE = cfg_int(SDC, "range")
SD_CTRL_MAX = cfg_int(SDC, "maxDrawers")
RULES = [
    {"system": "AE2", "topic": "Cards",
     "text": "Cards go in a device's upgrade slots. Slots: import/export bus and level emitter 4, storage bus and formation plane 5, "
             "interface 4, IO Port 3, Inscriber 3, Advanced Inscriber 5, Molecular Assembler 5, item cells 5 (set in a Cell Workbench). "
             "Each card type also has a per-device maximum (see each card's fits)."},
    {"system": "AE2", "topic": "Bus speed",
     "text": "Items per bus operation = Acceleration (0→1, 1→8, 2→32, 3→64, 4→96) + Hyper-Acceleration (+16/+128/+1024/+8192) "
             "+ Superluminal (+131072/+1048576/+8388608/+67108864), all sharing the 4 slots."},
    {"system": "AE2", "topic": "Cell bytes",
     "text": "A cell spends bytes per type plus 1 byte per 8 items (2048 L of fluid, 2 essentia, 500 mana). "
             "One type fills (bytes − bytesPerType) × unitsPerByte. More types cost bytesPerType each."},
    {"system": "AE2", "topic": "Drives",
     "text": "ME Drive holds 10 cells, ME Chest 1; each takes a channel. Cells add idle power."},
    {"system": "StorageDrawers", "topic": "Capacity",
     "text": "Drawer capacity = base stacks (config) × sum of storage-upgrade multipliers (×1 with none), per drawer slot. 5 upgrade slots."},
    {"system": "StorageDrawers", "topic": "Controller",
     "text": f"Drawer Controller links touching drawers (and trim / controller slaves) within {SD_CTRL_RANGE} blocks on each axis, "
             f"up to {SD_CTRL_MAX} drawers; insert into the controller and items go to matching drawers. "
             "A Controller Slave is another access face for the same controller."},
    {"system": "JABBA", "topic": "Capacity",
     "text": f"Barrel holds 1 item type, {STACKS} stacks × (1 + storage core slots used). Structural level L (max {MAXTIER}) gives 2^L − 1 core slots; "
             "every core upgrade uses slots (storage x3 uses 3, BSpace 2, void 2)."},
    {"system": "LogisticsPipes", "topic": "Power",
     "text": "Logistics pipes run on LP power from a Logistics Power Junction (or a provider block) on the network. Each extract or send costs LP energy (see modules)."},
    {"system": "LogisticsPipes", "topic": "Sink priority",
     "text": "An item goes to the sink with the highest priority class (SinkReply.FixedPriority), then the highest custom priority, then the nearest: "
             "Electric Manager > Electric Buffer > Passive Supplier > ItemSink and Polymorphic > Bee Analyser > BeeSink > Terminus > Enchantment "
             "> OreDict > GT Type Filter > Mod Based > default-route ItemSink."},
    {"system": "LogisticsPipes", "topic": "Chassis",
     "text": "A chassis pipe faces one inventory and runs its modules on it: Mk1 1 module, Mk2 2, Mk3 3, Mk4 4, Mk5 8. Every pipe has 9 upgrade slots."},
    {"system": "IronChest", "topic": "Upgrades",
     "text": "Chest and tank upgrades change a placed block in place and keep the contents; chain them to skip breaking the chest."},
]

out = {"stages": STAGES, "upgradeSlots": UPGRADE_SLOTS,
       "jabba": {"stacks": STACKS, "maxLevel": MAXTIER},
       "drawers": {"controllerRange": SD_CTRL_RANGE, "controllerMaxDrawers": SD_CTRL_MAX, "upgradeSlots": 5},
       "rules": RULES, "items": items}
json.dump(out, open(OUT, "w"), indent=0, ensure_ascii=False)
missing = [i["key"] for i in items if not i["name"]]
print(f"{len(items)} items, {sum(1 for i in items if i['stage'])} with a stage, {len(missing)} without a name: {missing[:10]}")
