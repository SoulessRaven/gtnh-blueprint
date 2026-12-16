# Logistics Pipes for <LogisticsPipe>: names and textures read from the
# Logistics Pipes jar (as a zip file; nothing is run), plus the numeric item ids
# from a world's level.dat (a pipe's tile entity keeps its kind as "pipeId", the
# pipe item's numeric id).
#
# The pipes are drawn as GTNH shows them (Logistics Pipes' 3D renderer): a dark
# body 10px thick (LPConstants.PIPE_MIN_POS..MAX_POS = 3/16..13/16) with the
# pipe kind's mark (textures/blocks/pipes/new_texture/<kind>.png, 18x18, the
# middle 16x16 used) on the centre. The Unrouted Transport Pipe has no mark; it
# gets a lighter body with its old lattice texture. The Request Table is a
# full block.
#
# usage: python3 -I scripts/extract-lp.py <mods folder> <world folder> [out=../data/lp-2.9.2]
import gzip, io, json, os, struct, sys, zipfile
from PIL import Image

mods, world = sys.argv[1], sys.argv[2]
here = os.path.dirname(os.path.abspath(__file__))
out = sys.argv[3] if len(sys.argv) > 3 else os.path.join(here, "../../data/lp-2.9.2")

z = None
for f in sorted(os.listdir(mods)):
    if f.lower().startswith("logisticspipes") and f.endswith(".jar"): z = zipfile.ZipFile(os.path.join(mods, f)); src = f
if not z: raise SystemExit(f"no logisticspipes*.jar in {mods}")

lang = {}
for line in z.read("assets/logisticspipes/lang/en_US.lang").decode("utf8", "replace").splitlines():
    if "=" in line and not line.startswith("#"):
        k, v = line.split("=", 1); lang[k.strip()] = v.strip()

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

# --- textures --------------------------------------------------------------------
P = "assets/logisticspipes/textures/blocks/"
img = lambda p: Image.open(io.BytesIO(z.read(P + p + ".png"))).convert("RGBA")
tdir = os.path.join(out, "textures", "logisticspipes"); os.makedirs(tdir, exist_ok=True)
def save(name, im):
    im.save(os.path.join(tdir, name + ".png")); return "logisticspipes:" + name

body = img("pipes/PipeModel").crop((0, 0, 16, 16))
BODY = save("lp_body", body)
light = Image.new("RGBA", (16, 16), (138, 138, 138, 255)); light.alpha_composite(img("pipes/transport/basic"))
UNROUTED = save("lp_unrouted", light)
def marked(mark):
    m = img("pipes/new_texture/" + mark)
    if m.size == (18, 18): m = m.crop((1, 1, 17, 17))
    t = body.copy(); t.alpha_composite(m.resize((16, 16), Image.NEAREST)); return save("lp_" + mark.replace("/", "_"), t)

# item name, mark texture (new_texture/...), kind: item | fluid | transport | table
PIPES = [
    ("PipeItemsBasicLogistics", "basic", "item"),
    ("PipeItemsRequestLogistics", "request", "item"),
    ("PipeItemsRequestLogisticsMk2", "request_mk2", "item"),
    ("PipeItemsProviderLogistics", "provider", "item"),
    ("PipeItemsProviderLogisticsMk2", "provider_mk2", "item"),
    ("PipeItemsCraftingLogistics", "crafting", "item"),
    ("PipeItemsCraftingLogisticsMk2", "crafting_mk2", "item"),
    ("PipeItemsCraftingLogisticsMk3", "crafting_mk3", "item"),
    ("PipeItemsSatelliteLogistics", "satellite", "item"),
    ("PipeItemsSupplierLogistics", "supplier", "item"),
    ("PipeLogisticsChassiMk1", "chassi/chassi_mk1", "item"),
    ("PipeLogisticsChassiMk2", "chassi/chassi_mk2", "item"),
    ("PipeLogisticsChassiMk3", "chassi/chassi_mk3", "item"),
    ("PipeLogisticsChassiMk4", "chassi/chassi_mk4", "item"),
    ("PipeLogisticsChassiMk5", "chassi/chassi_mk5", "item"),
    ("PipeItemsRemoteOrdererLogistics", "remote_orderer", "item"),
    ("PipeItemsApiaristAnalyser", "analyzer", "item"),
    ("PipeItemsApiaristSink", "beesink", "item"),
    ("PipeItemsInvSysConnector", "invsyscon_con", "item"),
    ("PipeItemsSystemEntranceLogistics", "entrance", "item"),
    ("PipeItemsSystemDestinationLogistics", "destination", "item"),
    ("PipeItemsFirewall", "firewall", "item"),
    ("PipeItemsFluidSupplier", "liquid_supplier", "item"),
    ("PipeFluidBasic", "liquid_basic", "fluid"),
    ("PipeFluidInsertion", "liquid_insertion", "fluid"),
    ("PipeFluidProvider", "liquid_provider", "fluid"),
    ("PipeFluidRequestLogistics", "liquid_request", "fluid"),
    ("PipeFluidExtractor", "liquid_extractor", "fluid"),
    ("PipeFluidSatellite", "liquid_satellite", "fluid"),
    ("PipeFluidSupplierMk2", "liquid_supplier_mk2", "fluid"),
    ("PipeItemsBasicTransport", None, "transport"),
    ("PipeBlockRequestTable", None, "table"),
]

pipes = []
for name, mark, kind in PIPES:
    item = "LogisticsPipes:item." + name
    if item not in ids: raise SystemExit(f"{item} has no id in {world}")
    display = lang.get(f"item.{name}.name") or lang.get(f"item.{name}") or name
    row = {"name": name, "display": display, "item": item, "id": ids[item], "kind": kind}
    if kind == "table":
        row["faces"] = [save("lp_table_bottom", img("requesttable/1")), save("lp_table_top", img("requesttable/0"))] + [save("lp_table_side", img("requesttable/2"))] * 4
    else:
        row["center"] = UNROUTED if kind == "transport" else marked(mark)
        row["body"] = UNROUTED if kind == "transport" else BODY
    pipes.append(row)

# Logistics Pipes' other blocks: metas of LogisticsPipes:logisticsSolidBlock (LogisticsSolidBlock
# constants), drawn with the block's flat icons (lpsolidblock/<n>.png) as its getRotatedTexture
# picks them: [down, up, sides]. The Soldering Station (meta 0) comes from the machine dump.
SOLID = [
    (1, "tile.logisticspowerjunction", "logisticspipes.blocks.powertile.LogisticsPowerJuntionTileEntity", (5, 4, 6)),
    (2, "tile.logisticssecuritystation", "logisticspipes.blocks.LogisticsSecurityTileEntity", (5, 9, 6)),
    (3, "tile.logisticscraftingtable", "logisticspipes.blocks.crafting.LogisticsCraftingTableTileEntity", (12, 11, 10)),
    (4, "tile.logisticsfuzzycraftingtable", "logisticspipes.blocks.crafting.LogisticsCraftingTableTileEntity", (12, 16, 10)),
    (5, "tile.logisticsstatisticstable", "logisticspipes.blocks.stats.LogisticsStatisticsTileEntity", (5, 17, 6)),
    (11, "tile.logisticstepowerprovider", "logisticspipes.blocks.powertile.LogisticsRFPowerProviderTileEntity", (5, 14, 6)),
    (12, "tile.logisticsic2powerprovider", "logisticspipes.blocks.powertile.LogisticsIC2PowerProviderTileEntity", (5, 15, 6)),
]
solid = []
for meta, name, tile, (down, up, side) in SOLID:
    icon = lambda n: save(f"lpsolid_{n}", img(f"lpsolidblock/{n}"))
    solid.append({"meta": meta, "display": lang.get(name, name), "tile": tile,
                  "faces": [icon(down), icon(up)] + [icon(side)] * 4})

data = {
    "source": src, "world": os.path.basename(os.path.normpath(world)),
    "block": "LogisticsPipes:logisticsPipeBlock", "tile": "logisticspipes.pipes.basic.LogisticsTileGenericPipe",
    "thickness": 10 / 16, "pipes": pipes,
    "solidBlock": "LogisticsPipes:logisticsSolidBlock", "solid": solid,
}
json.dump(data, open(os.path.join(out, "lp.json"), "w"), indent=1)
print(f"{len(pipes)} pipes and {len(solid)} blocks from {src}; ids from {data['world']}; textures in {tdir}")
