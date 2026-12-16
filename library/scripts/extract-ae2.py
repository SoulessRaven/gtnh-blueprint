# AE2 cables and parts for <MECable>: names, item damage values, shapes and
# textures, read from the AE2 and AE2 Fluid Crafting jars (as zip files; nothing
# is run), plus the numeric item ids from a world's level.dat (a cable bus keeps
# its parts as item stacks, and an item stack stores the numeric id).
#
# usage: python3 -I scripts/extract-ae2.py <mods folder> <world folder> [out=../data/ae2-2.9.2]
import gzip, json, os, re, struct, sys, zipfile

mods, world = sys.argv[1], sys.argv[2]
here = os.path.dirname(os.path.abspath(__file__))
out = sys.argv[3] if len(sys.argv) > 3 else os.path.join(here, "../../data/ae2-2.9.2")

def jar(prefix):
    for f in sorted(os.listdir(mods)):
        if f.startswith(prefix) and f.endswith(".jar"): return zipfile.ZipFile(os.path.join(mods, f))
    raise SystemExit(f"no {prefix}*.jar in {mods}")

ae, fc = jar("appliedenergistics2-"), jar("ae2fc-")

def lang(z, path):
    d = {}
    for line in z.read(path).decode("utf8", "replace").splitlines():
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1); d[k.strip()] = v.strip()
    return d

ae_lang, fc_lang = lang(ae, "assets/appliedenergistics2/lang/en_US.lang"), lang(fc, "assets/ae2fc/lang/en_US.lang")

# --- numeric item ids, from the world's FML registry ----------------------------
def rd(b, i, t):
    if t == 1: return struct.unpack_from(">b", b, i)[0], i + 1
    if t == 2: return struct.unpack_from(">h", b, i)[0], i + 2
    if t == 3: return struct.unpack_from(">i", b, i)[0], i + 4
    if t == 4: return struct.unpack_from(">q", b, i)[0], i + 8
    if t == 5: return struct.unpack_from(">f", b, i)[0], i + 4
    if t == 6: return struct.unpack_from(">d", b, i)[0], i + 8
    if t == 7:
        n = struct.unpack_from(">i", b, i)[0]; return bytes(b[i + 4:i + 4 + n]), i + 4 + n
    if t == 8:
        n = struct.unpack_from(">H", b, i)[0]; return b[i + 2:i + 2 + n].decode("utf8", "replace"), i + 2 + n
    if t == 9:
        et = b[i]; n = struct.unpack_from(">i", b, i + 1)[0]; i += 5; l = []
        for _ in range(n): v, i = rd(b, i, et); l.append(v)
        return l, i
    if t == 10:
        d = {}
        while True:
            tt = b[i]; i += 1
            if tt == 0: return d, i
            n = struct.unpack_from(">H", b, i)[0]; name = b[i + 2:i + 2 + n].decode("utf8", "replace"); i += 2 + n
            d[name], i = rd(b, i, tt)
    if t == 11:
        n = struct.unpack_from(">i", b, i)[0]; return list(struct.unpack_from(">%di" % n, b, i + 4)), i + 4 + 4 * n
    raise ValueError(t)

raw = gzip.open(os.path.join(world, "level.dat")).read()
level, _ = rd(raw, 3 + struct.unpack_from(">H", raw, 1)[0], 10)
ids = {e["K"][1:]: e["V"] for e in level["FML"]["ItemData"] if e["K"].startswith("\x02")}
blocks = {e["K"][1:]: e["V"] for e in level["FML"]["ItemData"] if e["K"].startswith("\x01")}

# --- textures --------------------------------------------------------------------
os.makedirs(out, exist_ok=True)
copied = set()
def tex(z, domain, name):
    """Copy assets/<domain>/textures/blocks/<name>.png into out/textures/<domain>/ and return its icon name."""
    src = f"assets/{domain}/textures/blocks/{name}.png"
    if src not in z.namelist(): raise SystemExit(f"missing texture {src}")
    if src not in copied:
        d = os.path.join(out, "textures", domain); os.makedirs(d, exist_ok=True)
        open(os.path.join(d, name + ".png"), "wb").write(z.read(src)); copied.add(src)
    return f"{domain}:{name}"

A = lambda n: tex(ae, "appliedenergistics2", n)
F = lambda n: tex(fc, "ae2fc", n)

# AEColor order; a cable's item damage is its type's base + this index.
COLORS = ["White", "Orange", "Magenta", "LightBlue", "Yellow", "Lime", "Pink", "Gray", "LightGray", "Cyan", "Purple", "Blue", "Brown", "Green", "Red", "Black", "Fluix"]
# Texture names spell two colours differently per cable type.
def color_tex(prefix, c):
    for n in [f"{prefix}_{c}", f"{prefix}_{c.replace('Gray', 'Grey')}"]:
        if f"assets/appliedenergistics2/textures/blocks/{n}.png" in ae.namelist(): return A(n)
    raise SystemExit(f"no texture for {prefix} {c}")

# thickness: the cable's width in sixteenths (AE2 boxes); channels it carries.
CABLES = [
    ("glass", "CableGlass", 0, "MECable", 4, 8),
    ("covered", "CableCovered", 20, "MECovered", 6, 8),
    ("smart", "CableSmart", 40, "MESmart", 6, 8),
    ("dense-smart", "CableDense", 60, "MEDense", 8, 32),
    ("dense-covered", "CableDenseCovered", 520, "MEDenseCovered", 8, 32),
]
cables = []
for kind, part, base, prefix, px, channels in CABLES:
    name = ae_lang.get(f"item.appliedenergistics2.ItemPart.{part}.name", part)
    cables.append({
        "type": kind, "base": base, "display": name, "thickness": px / 16, "channels": channels,
        "textures": [A(f"ItemPart.{part}") if c == "Fluix" else color_tex(prefix, c) for c in COLORS],
    })

# Boxes in sixteenths with the attached face at z = 16 (AE2's getBoxes, simplified).
SHAPES = {
    "import": [[6, 6, 11, 10, 10, 13], [5, 5, 13, 11, 11, 14], [4, 4, 14, 12, 12, 16]],
    "export": [[4, 4, 12, 12, 12, 14], [5, 5, 14, 11, 11, 15], [6, 6, 15, 10, 10, 16]],
    "storage": [[5, 5, 12, 11, 11, 14], [2, 2, 14, 14, 14, 15], [3, 3, 15, 13, 13, 16]],
    "panel": [[4, 4, 13, 12, 12, 14], [2, 2, 14, 14, 14, 16]],
    "interface": [[5, 5, 12, 11, 11, 14], [2, 2, 14, 14, 14, 16]],
    "plane": [[5, 5, 14, 11, 11, 15], [1, 1, 15, 15, 15, 16]],
    "p2p": [[5, 5, 12, 11, 11, 13], [3, 3, 13, 13, 13, 14], [2, 2, 14, 14, 14, 16]],
    "emitter": [[7, 7, 11, 9, 9, 16]],
    "toggle": [[6, 6, 11, 10, 10, 16]],
    "fiber": [[6, 6, 10, 10, 10, 16]],
    "anchor": [[7, 7, 10, 9, 9, 16]],
}
MON = (A("PartMonitorSides"), A("PartMonitorBack"))
# (AE2 PartType name, damage, shape, front, sides, back); names as /give and NEI know them.
AE_PARTS = [
    ("ToggleBus", 80, "toggle", "ItemPart.ToggleBus", None, None),
    ("InvertedToggleBus", 100, "toggle", "ItemPart.InvertedToggleBus", None, None),
    ("CableAnchor", 120, "anchor", "ItemPart.CableAnchor", None, None),
    ("QuartzFiber", 140, "fiber", "ItemPart.QuartzFiber", None, None),
    ("Monitor", 160, "panel", "ItemPart.Monitor", *MON),
    ("SemiDarkMonitor", 180, "panel", "ItemPart.SemiDarkMonitor", *MON),
    ("DarkMonitor", 200, "panel", "ItemPart.DarkMonitor", *MON),
    ("StorageBus", 220, "storage", "ItemPart.StorageBus", A("PartStorageSides"), A("PartStorageBack")),
    ("ImportBus", 240, "import", "ItemPart.ImportBus", A("PartImportSides"), A("PartImportSides")),
    ("ExportBus", 260, "export", "ItemPart.ExportBus", A("PartExportSides"), A("PartExportSides")),
    ("LevelEmitter", 280, "emitter", "ItemPart.LevelEmitter", None, None),
    ("AdvancedLevelEmitter", 281, "emitter", "ItemPart.AdvancedLevelEmitter", None, None),
    ("AnnihilationPlane", 300, "plane", "ItemPart.AnnihilationPlane", A("PartPlaneSides"), A("PartTransitionPlaneBack")),
    ("IdentityAnnihilationPlane", 301, "plane", "ItemPart.IdentityAnnihilationPlane", A("PartPlaneSides"), A("PartTransitionPlaneBack")),
    ("FormationPlane", 320, "plane", "ItemPart.FormationPlane", A("PartPlaneSides"), A("PartTransitionPlaneBack")),
    ("PatternTerminal", 340, "panel", "ItemPart.PatternTerminal", *MON),
    ("CraftingTerminal", 360, "panel", "ItemPart.CraftingTerminal", *MON),
    ("CraftingDiagnosticTerminal", 370, "panel", "ItemPart.CraftingDiagnosticTerminal", *MON),
    ("Terminal", 380, "panel", "ItemPart.Terminal", *MON),
    ("StorageMonitor", 400, "panel", "ItemPart.StorageMonitor", *MON),
    ("ThroughputMonitor", 410, "panel", "ItemPart.ThroughputMonitor", *MON),
    ("ConversionMonitor", 420, "panel", "ItemPart.ConversionMonitor", *MON),
    ("Interface", 440, "interface", "ItemPart.Interface", *MON),
    ("P2PTunnelME", 460, "p2p", "ItemPart.P2PTunnel", A("PartTunnelSides"), A("PartTunnelSides")),
    ("P2PTunnelRedstone", 461, "p2p", "ItemPart.P2PTunnel", A("PartTunnelSides"), A("PartTunnelSides")),
    ("P2PTunnelItems", 462, "p2p", "ItemPart.P2PTunnel", A("PartTunnelSides"), A("PartTunnelSides")),
    ("P2PTunnelLiquids", 463, "p2p", "ItemPart.P2PTunnel", A("PartTunnelSides"), A("PartTunnelSides")),
    ("P2PTunnelEU", 465, "p2p", "ItemPart.P2PTunnel", A("PartTunnelSides"), A("PartTunnelSides")),
    ("P2PTunnelLight", 467, "p2p", "ItemPart.P2PTunnel", A("PartTunnelSides"), A("PartTunnelSides")),
    ("P2PTunnelOpenComputers", 468, "p2p", "ItemPart.P2PTunnel", A("PartTunnelSides"), A("PartTunnelSides")),
    ("P2PTunnelGT", 470, "p2p", "ItemPart.P2PTunnel", A("PartTunnelSides"), A("PartTunnelSides")),
    ("P2PTunnelInterface", 471, "p2p", "ItemPart.P2PTunnel", A("PartTunnelSides"), A("PartTunnelSides")),
    ("P2PTunnelSound", 472, "p2p", "ItemPart.P2PTunnel", A("PartTunnelSides"), A("PartTunnelSides")),
    ("PatternRepeater", 473, "interface", "ItemPart.PatternRepeater", *MON),
    ("InterfaceTerminal", 480, "panel", "ItemPart.InterfaceTerminal", *MON),
    ("PatternTerminalEx", 500, "panel", "ItemPart.PatternTerminalEx", *MON),
]
# One P2P Tunnel name in the language file; the tunnel type shows in game after the dash.
P2P = {"P2PTunnelME": "ME", "P2PTunnelRedstone": "Redstone", "P2PTunnelItems": "Items", "P2PTunnelLiquids": "Fluids", "P2PTunnelEU": "EU",
       "P2PTunnelLight": "Light", "P2PTunnelOpenComputers": "OpenComputers", "P2PTunnelGT": "GregTech", "P2PTunnelInterface": "Interface", "P2PTunnelSound": "Sound"}
parts = []
mp = ids["appliedenergistics2:item.ItemMultiPart"]
for name, dmg, shape, front, sides, back in AE_PARTS:
    f = A(front)
    parts.append({
        "name": name, "item": "appliedenergistics2:item.ItemMultiPart", "id": mp, "damage": dmg,
        "display": f"P2P Tunnel - {P2P[name]}" if name in P2P else ae_lang.get(f"item.appliedenergistics2.ItemPart.{name}.name", name),
        "shape": shape, "front": f, "sides": sides or f, "back": back or sides or f,
    })
FC_PARTS = [
    ("part_fluid_import", "import", "fluid_import_face", A("PartImportSides"), A("PartImportSides")),
    ("part_fluid_export", "export", "fluid_export_face", A("PartExportSides"), A("PartExportSides")),
    ("part_fluid_storage_bus", "storage", "fluid_storage_bus", A("PartStorageSides"), A("PartStorageBack")),
    ("part_fluid_interface", "interface", "part_fluid_interface", *MON),
    ("part_fluid_p2p_interface", "p2p", "part_fluid_interface", A("PartTunnelSides"), A("PartTunnelSides")),
    ("part_level_terminal", "panel", "level_terminal_medium", *MON),
    ("part_fluid_formation_plane", "plane", "fluid_formation_plane", A("PartPlaneSides"), A("PartTransitionPlaneBack")),
    ("part_fluid_annihilation_plane", "plane", "fluid_annihilation_plane", A("PartPlaneSides"), A("PartTransitionPlaneBack")),
]
for name, shape, front, sides, back in FC_PARTS:
    item = f"ae2fc:{name}"
    if item not in ids: continue
    parts.append({
        "name": name, "item": item, "id": ids[item], "damage": 0,
        "display": fc_lang.get(f"item.{name}.name", name), "shape": shape, "front": F(front), "sides": sides, "back": back,
    })

# --- Thaumic Energistics and ae2thing parts ----------------------------------------
# Thaumic Energistics: one item, thaumicenergistics:part.base, damage = AEPartsEnum ordinal
# (EssentiaImportBus, EssentiaLevelEmitter, EssentiaStorageBus, EssentiaExportBus,
# EssentiaTerminal, ArcaneCraftingTerminal, VisInterface, EssentiaStorageMonitor,
# EssentiaConversionMonitor, CreativeVisInterface). ae2thing: one item per part; its universal
# buses are not registered in GTNH 2.9.2 worlds. Faces are composed from each mod's layers
# (white overlay masks tinted fluix, as AE2 tints them by cable colour) with Pillow.
from PIL import Image
te, th = jar("thaumicenergistics-"), jar("ae2thing-")
te_lang, th_lang = lang(te, "assets/thaumicenergistics/lang/en_US.lang"), lang(th, "assets/ae2thing/lang/en_US.lang")
ab_lang = lang(th, "assets/ae2thing_ab/lang/en_US.lang")
FLUIX = {"light": (205, 180, 255), "medium": (150, 110, 220), "dark": (80, 50, 130)}
def layer(z, path, tint=None):
    im = Image.open(__import__("io").BytesIO(z.read(path))).convert("RGBA")
    im = im.crop((0, 0, im.width, im.width)).resize((16, 16), Image.NEAREST)
    if tint:
        px = im.load()
        for y in range(16):
            for x in range(16):
                r, g, b, a = px[x, y]; px[x, y] = (r * tint[0] // 255, g * tint[1] // 255, b * tint[2] // 255, a)
    return im
def compose(domain, name, layers, base=(28, 28, 34, 255)):
    im = Image.new("RGBA", (16, 16), base)
    for l in layers: im.alpha_composite(l)
    d = os.path.join(out, "textures", domain); os.makedirs(d, exist_ok=True)
    im.save(os.path.join(d, name + ".png")); return f"{domain}:{name}"
TP = "assets/thaumicenergistics/textures/blocks/parts/"
HP = "assets/ae2thing/textures/blocks/"
T = lambda n, tint=None: layer(te, TP + n + ".png", tint)
H = lambda n, tint=None: layer(th, HP + n + ".png", tint)
AEL = lambda n: layer(ae, f"assets/appliedenergistics2/textures/blocks/{n}.png")
te_faces = {
    "import": (compose("thaumicenergistics", "te_import_front", [T("essentia.import.bus.face"), T("essentia.import.bus.overlay", FLUIX["medium"])], (0, 0, 0, 0)),
               compose("thaumicenergistics", "te_import_side", [T("essentia.import.bus.side")], (0, 0, 0, 0))),
    "export": (compose("thaumicenergistics", "te_export_front", [T("essentia.export.bus.face"), T("essentia.export.bus.overlay", FLUIX["medium"])], (0, 0, 0, 0)),
               compose("thaumicenergistics", "te_export_side", [T("essentia.export.bus.side")], (0, 0, 0, 0))),
    "storage": (compose("thaumicenergistics", "te_storage_front", [T("essentia.storage.bus.face"), T("essentia.storage.bus.overlay", FLUIX["medium"])], (0, 0, 0, 0)),
                compose("thaumicenergistics", "te_storage_side", [T("essentia.storage.bus.side")], (0, 0, 0, 0))),
    "terminal": compose("thaumicenergistics", "te_terminal", [T("essentia.terminal.overlay.dark", FLUIX["dark"]), T("essentia.terminal.overlay.medium", FLUIX["medium"]), T("essentia.terminal.overlay.light", FLUIX["light"])]),
    "act": compose("thaumicenergistics", "te_act", [T(f"arcane.crafting.overlay{i}", c) for i, c in ((1, FLUIX["dark"]), (2, FLUIX["medium"]), (3, FLUIX["light"]), (4, None))]),
    "vis": (compose("thaumicenergistics", "te_vis_front", [T("vis.interface"), T("vis.interface.runes")], (0, 0, 0, 0)),
            compose("thaumicenergistics", "te_vis_side", [T("vis.interface.side")], (0, 0, 0, 0))),
}
TE_PARTS = [  # (damage, enum name, lang key or display, shape, front, sides, back)
    (0, "EssentiaImportBus", "thaumicenergistics.aeparts.essentia.ImportBus.name", "import", te_faces["import"][0], te_faces["import"][1], te_faces["import"][1]),
    (1, "EssentiaLevelEmitter", "Essentia Level Emitter", "emitter", A("ItemPart.LevelEmitter"), None, None),
    (2, "EssentiaStorageBus", "thaumicenergistics.aeparts.essentia.StorageBus.name", "storage", te_faces["storage"][0], te_faces["storage"][1], A("PartStorageBack")),
    (3, "EssentiaExportBus", "thaumicenergistics.aeparts.essentia.ExportBus.name", "export", te_faces["export"][0], te_faces["export"][1], te_faces["export"][1]),
    (4, "EssentiaTerminal", "Essentia Terminal", "panel", te_faces["terminal"], *MON),
    (5, "ArcaneCraftingTerminal", "thaumicenergistics.aeparts.arcane.crafting.terminal.name", "panel", te_faces["act"], *MON),
    (6, "VisInterface", "thaumicenergistics.aeparts.vis.interface.name", "interface", te_faces["vis"][0], te_faces["vis"][1], te_faces["vis"][1]),
    (7, "EssentiaStorageMonitor", "Essentia Storage Monitor", "panel", A("ItemPart.StorageMonitor"), *MON),
    (8, "EssentiaConversionMonitor", "Essentia Conversion Monitor", "panel", A("ItemPart.ConversionMonitor"), *MON),
]
if "thaumicenergistics:part.base" in ids:
    for dmg, name, key, shape, front, sides, back in TE_PARTS:
        parts.append({"name": name, "item": "thaumicenergistics:part.base", "id": ids["thaumicenergistics:part.base"], "damage": dmg,
                      "display": te_lang.get(key, key), "shape": shape, "front": front, "sides": sides or front, "back": back or sides or front})
TH_PARTS = [  # (item, display lang, shape, front, sides, back)
    ("ae2thing:part_infusion_pattern_terminal", th_lang.get("item.part_infusion_pattern_terminal.name"), "panel",
     compose("ae2thing", "th_infusion_terminal", [H("pattern_terminal_dark", FLUIX["dark"]), H("pattern_terminal_medium", FLUIX["medium"]), H("pattern_terminal_bright", FLUIX["light"])]), *MON),
    ("ae2thing:part_wireless_connector_terminal", th_lang.get("item.part_wireless_connector_terminal.name"), "panel",
     compose("ae2thing", "th_wireless_terminal", [H("wireless_connector_terminal_dark", FLUIX["dark"]), H("wireless_connector_terminal_medium", FLUIX["medium"]), H("wireless_connector_terminal_bright", FLUIX["light"])]), *MON),
    ("ae2thing:part_thaumatorium_interface", th_lang.get("item.part_thaumatorium_interface.name"), "interface",
     compose("ae2thing", "th_thaumatorium_interface", [H("part_thaumatorium_interface")], (0, 0, 0, 0)), *MON),
    ("ae2thing_ab:part_mana_import", ab_lang.get("item.part_mana_import.name"), "import", A("ItemPart.ImportBus"), A("PartImportSides"), A("PartImportSides")),
    ("ae2thing_ab:part_mana_export", ab_lang.get("item.part_mana_export.name"), "export", A("ItemPart.ExportBus"), A("PartExportSides"), A("PartExportSides")),
]
for item, display, shape, front, sides, back in TH_PARTS:
    if item not in ids: continue
    parts.append({"name": item.split(":")[1], "item": item, "id": ids[item], "damage": 0, "display": display or item,
                  "shape": shape, "front": front, "sides": sides, "back": back})

data = {
    "source": {"mods": sorted(f for f in os.listdir(mods) if f.startswith(("appliedenergistics2-", "ae2fc-", "thaumicenergistics-", "ae2thing-"))), "world": os.path.basename(os.path.normpath(world))},
    "block": "appliedenergistics2:tile.BlockCableBus", "blockId": blocks.get("appliedenergistics2:tile.BlockCableBus"),
    "cableItem": "appliedenergistics2:item.ItemMultiPart", "cableItemId": mp,
    "colors": COLORS, "cables": cables, "shapes": SHAPES, "parts": parts,
}
json.dump(data, open(os.path.join(out, "ae2.json"), "w"), indent=1)
print(f"{len(cables)} cable types x {len(COLORS)} colours, {len(parts)} parts, {len(copied)} textures -> {out}")
