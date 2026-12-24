# gtnh-blueprint

React components for designing **buildings** for GT New Horizons 2.9 and
exporting them as Schematica `.schematic` files. Every block is a real GTNH
2.9.2 block (7,858 building variants dumped from the pack), drawn with
the pack's own textures. The pack's 672 StructureLib multiblock machines can
be placed whole, at every size and tier, and 73 more (smeltery, tanks, AE2
CPUs, rituals...) are built at any size from their mods' rules (see
Multiblocks).

```tsx
import { Structure, Fill, Hollow, Pillar, Stairs, Slab, Block, Door, Torch } from "gtnh-blueprint";

<Structure name="Spruce cottage" size={[11, 10, 9]}>
  <Fill block="minecraft:cobblestone@0" from={[0, 0, 0]} to={[10, 0, 8]} />
  <Hollow block="minecraft:planks@1" from={[0, 1, 0]} to={[10, 4, 8]} noFloor noCeiling />
  <Pillar block="minecraft:log@1" at={[0, 1, 0]} to={[0, 4, 0]} />
  <Block block="minecraft:glass_pane@0" at={[3, 2, 0]} />
  <Door block="minecraft:wooden_door@0" at={[5, 1, 8]} facing="north" />
  <Stairs block="minecraft:stone_brick_stairs@0" at={[0, 5, 0]} to={[10, 5, 0]} facing="south" />
</Structure>
```

## Coordinates

- `[x, y, z]`, integers, all inside `size` (`[width, height, length]`).
- **x** runs west → east, **y** runs up, **z** runs north → south.
- `y = 0` is the bottom layer (usually the foundation or floor).
- The `.schematic` origin is the north-west bottom corner, `[0, 0, 0]`.

## Components

| Component | Use |
|---|---|
| `<Structure name size viewHeight? hideMaterials? showGrid?>` | Root. 3D view, layer slider, Grid toggle, material list, **Export .schematic** (Schematica), **Export WorldEdit** (`//schem load` + `//paste`), **Copy blueprint**, **Copy for game** (the Blueprint In Game mod's code). Every other component goes inside it. |
| `<Block block at>` | One block. |
| `<Fill block from to>` | Solid box, corners inclusive. |
| `<Hollow block from to noFloor? noCeiling?>` | Box shell: walls, plus floor and ceiling unless turned off. |
| `<Air from to?>` | Clear blocks (doorways, window holes). |
| `<Stairs block at to? facing upsideDown?>` | Stairs or a straight run. `facing` = the side the tall back is on. |
| `<Slab block at to? top?>` | Half slabs; `top` puts them in the upper half. |
| `<Pillar block at to? axis?>` | Logs and pillar blocks; `axis` "y" (posts), "x" or "z" (beams). |
| `<Door block at facing hingeRight?>` | Two-tall door; `at` is the lower half; `facing` = direction you walk in. |
| `<Torch at on?>` | Torch on the "floor" or on a wall ("north" = wall is north of the torch). |
| `<Strip block at to? edge size?>` | Forge Multipart strips along one edge of each block space (see Microblocks). |
| `<Corner block at to? corner size?>` | Forge Multipart corner pieces (nooks). |
| `<Little block at to? box? shape? side? thickness? axis? edge? radius?>` | LittleTiles pieces on a 16 grid: free boxes, slabs, panels, posts, rounded edges (see LittleTiles). |
| `<ArchShape shape block at to? facing? upsideDown? secondary? offsetX?>` | ArchitectureCraft shapes (roofs, cornices, columns, arches, windows, banisters...); see `.design-sync/docs/ArchShape.md`. |
| `<Gradient blocks from to axis? steps? mode? randomness? scale? octaves? seed? hollow?>` | A box or shell filled with a colour gradient between waypoint blocks; see `.design-sync/docs/Gradient.md`. |
| `<GradientStrip blocks steps?>` | Shows the blocks a gradient steps through. |
| `<Multiblock machine at facing? variant? size? setting? options?>` | A whole multiblock machine, block for block, at any of its sizes and tiers; see Multiblocks. |
| `<MultiblockRow ...Multiblock props, count along? share? gap?>` | A row of one machine, by default wallshared (neighbours overlap one wall); see Wallsharing. |
| `<Machine machine at facing? to? paint?>` | One single-block machine (any GregTech machine, hatch, bus, transformer, tank, or another mod's tile-entity block) with its real faces and tile data; see Machines. |
| `<Cable cable path? at? to? ends? connect? paint?>` | A GregTech cable, wire or optical fiber along a route, connected as in game; see Pipes and cables. |
| `<Pipe pipe path? at? to? ends? connect? paint?>` | A GregTech fluid or item pipe (or laser, beam, conveyor pipe) along a route; see Pipes and cables. |
| `<MECable path? at? to? type? color? parts?>` | An AE2 cable along a route, joined to cables of a matching colour and to AE2 machines; see AE2 cables and parts. |
| `<LogisticsPipe pipe? path? at? to?>` | Logistics Pipes along a route (any of the 32 pipes); see Logistics Pipes. |
| `<MEPart at side part>` | An AE2 part (bus, terminal, interface, plane, P2P tunnel...) on one side of a block, on the cable there or alone; see AE2 cables and parts. |
| `<Palette tags? shape? query?>` | Searchable block picker (for people choosing blocks). |

**Later components overwrite earlier ones.** Build big shapes first, then
details: walls, then windows and doors, then trim.

## Block references

`block` is `"registry:name@meta"`, e.g. `"minecraft:stonebrick@0"`,
`"chisel:marble@1"`. Meta is the item variant (wood type, colour, Chisel
pattern). Do not add direction bits yourself: `Stairs`, `Slab`, `Pillar`,
`Door` and `Torch` work them out. An unknown reference renders as a magenta
cube and is listed in the warning box.

Use the right component for the block's shape: stairs blocks with `<Stairs>`,
slab blocks with `<Slab>`, logs with `<Pillar>`. Panes, fences and walls are
placed with `<Block>`/`<Fill>` and connect to their neighbours on their own.

## Recipes

**Gable roof, ridge along x** (building `W` wide, `L` long, walls up to
`y = top`): for each step `k = 0, 1, 2…` while `k < L/2`:

```tsx
<Stairs block={roof} at={[0, top + 1 + k, k]} to={[W - 1, top + 1 + k, k]} facing="south" />
<Stairs block={roof} at={[0, top + 1 + k, L - 1 - k]} to={[W - 1, top + 1 + k, L - 1 - k]} facing="north" />
```

Fill the triangular gable ends (x = 0 and x = W - 1) between the two rows with
wall blocks, and cap an odd-length roof with a `<Slab>` run along the ridge.
For a ridge along z, swap: rows along z, `facing="east"` on the west slope and
`facing="west"` on the east slope.

**Overhang:** make `size` one bigger on each side and start the roof rows at
x = 0 / z = 0 while the walls start at 1.

**Window band:** after the walls, `<Fill block="minecraft:glass_pane@0" from={[2, 2, 0]} to={[8, 3, 0]} />`.

**Upside-down stairs** make eaves, arches and window hoods; top slabs make
thin ceilings and floor trims.

## Suggested palette

Stone: `minecraft:stonebrick@0` (stone bricks), `@1` mossy, `@2` cracked,
`@3` chiseled; `minecraft:stone_brick_stairs@0`; `minecraft:stone_slab@5`
(stone brick slab); `minecraft:cobblestone@0`, `minecraft:stone_stairs@0`,
`minecraft:cobblestone_wall@0`; `minecraft:stone@0`.

Brick and sandstone: `minecraft:brick_block@0`, `minecraft:brick_stairs@0`,
`minecraft:stone_slab@4`; `minecraft:sandstone@0` / `@1` chiseled / `@2`
smooth, `minecraft:sandstone_stairs@0`, `minecraft:stone_slab@1`.

Light stone: `minecraft:quartz_block@0` / `@1` chiseled / `@2` pillar,
`minecraft:quartz_stairs@0`, `minecraft:stone_slab@7`; `chisel:marble@0`,
`chisel:marble_pillar@0`, `chisel:marble_stairs.0@0`; `chisel:limestone@0`,
`chisel:limestone_stairs.0@0`; `chisel:diorite@0`, `chisel:andesite@0`,
`chisel:granite@0`.

Dark stone: `etfuturum:cobbled_deepslate@0`,
`etfuturum:cobbled_deepslate_stairs@0`, `etfuturum:deepslate_brick_slab@0`;
`minecraft:nether_brick@0`, `minecraft:nether_brick_stairs@0`,
`minecraft:nether_brick_fence@0`; `minecraft:obsidian@0`.

Wood (meta 0 oak, 1 spruce, 2 birch, 3 jungle, 4 acacia, 5 dark oak):
`minecraft:planks@N`, `minecraft:wooden_slab@N`, `minecraft:oak_stairs@0`,
`minecraft:spruce_stairs@0`, `minecraft:birch_stairs@0`,
`minecraft:jungle_stairs@0`, `minecraft:acacia_stairs@0`,
`minecraft:dark_oak_stairs@0`, logs `minecraft:log@0..3`,
`minecraft:log2@0..1`, `minecraft:fence@0`.

Glass and light: `minecraft:glass@0`, `minecraft:glass_pane@0`,
`minecraft:stained_glass@0..15`, `minecraft:stained_glass_pane@0..15`;
`minecraft:glowstone@0`, `minecraft:redstone_lamp@0`, `chisel:lantern@0..`,
`minecraft:torch@0` (via `<Torch>`). Lapis Caelestis
(`ExtraUtilities:greenscreen@0..15`) is a real light source, checked in game:
its light follows its colour, white 15, light gray 12, pink 11, magenta,
yellow and cyan 10, purple 9, orange and gray 7, light blue 6, lime, blue and
red 5, brown 3, green 2, black 0. A block's `light` in the catalog
(`lookup(ref).light`) is its light level, 0 when missing.

Colour and fabric: `minecraft:hardened_clay@0`,
`minecraft:stained_hardened_clay@0..15`, `minecraft:wool@0..15`,
`minecraft:carpet@0..15`. Modern: `chisel:concrete@0`,
`chisel:factoryblock@0`, `chisel:laboratoryblock@0`.

Doors: `minecraft:wooden_door@0`, `minecraft:iron_door@0`.

The full catalog (`BLOCKS`, or the `<Palette>` component) has every Chisel,
Et Futurum, Botania, Ztones, GT stone and other building block in the pack.

## Microblocks

`<Strip>` and `<Corner>` place Forge Multipart microblocks: thin parts cut
from a full block (`block` is the material, any full block). Several can share
one block space, so put them in the air next to what they trim, not inside it.

`edge` names the block edge by the two faces that meet there:
`"bottom-north"`, `"top-south"`, `"bottom-west"`... run horizontally;
`"north-west"`, `"south-east"`... are vertical. `size` is 1 (strip, default),
2 (post) or 4 (pillar) eighths of a block. `<Corner corner="bottom-north-west">`
places a nook (size 1), corner (2) or notch (4).

**Window outline:** black glass wall at `z = 11`, white Lapis Caelestis strips
on the inside edges (the room is at `z <= 10`):

```tsx
const LAPIS = "ExtraUtilities:greenscreen@0"; // white; @15 black
<Fill block="minecraft:stained_glass@15" from={[0, 0, 11]} to={[4, 6, 11]} />
<Strip block={LAPIS} at={[0, 0, 10]} to={[4, 0, 10]} edge="bottom-south" />
<Strip block={LAPIS} at={[0, 6, 10]} to={[4, 6, 10]} edge="top-south" />
<Strip block={LAPIS} at={[0, 0, 10]} to={[0, 6, 10]} edge="south-west" />
<Strip block={LAPIS} at={[4, 0, 10]} to={[4, 6, 10]} edge="south-east" />
```

In game, Schematica shows microblocks in the hologram, but its printer does
not place them and its material list leaves them out: the Structure's own
material list counts them ("… strip"); place them by hand along the hologram.
Material names: Lapis Caelestis is checked against Extra Utilities; other
blocks use Forge Multipart's default naming (registry name, `_meta` suffix),
which is right for vanilla and config-registered blocks but unchecked per mod.

## LittleTiles

`<Little>` places LittleTiles pieces: boxes cut from a full block on a
16 × 16 × 16 grid, any number in one block space, for rounded edging, motifs
and fine decoration. `block` is the material (any full block). A piece
replaces a full block or microblocks in its space; pieces in one space must
not overlap (a warning names both).

- `box={[x0, y0, z0, x1, y1, z1]}`, in sixteenths from `at`'s low north-west
  corner. Past 16 (or below 0) the piece carries on into the neighbouring
  spaces and is split between them: `[8, 0, 0, 24, 8, 16]` is a half-height
  slab straddling two spaces along x.
- Or `shape`: `"cube"`, `"slab"` (`side`, default bottom; `thickness` 8),
  `"panel"` (`side`; `thickness` 2), `"post"` (`axis`, default y; `thickness`
  4, even), or `"rounded"`: a whole space with one `edge` (two sides, as for
  `<Strip>`) rounded to a quarter circle of `radius` sixteenths (default 8).
- `to` repeats the piece in every space of the box `at`..`to`.

**Rounded coping on a wall top, with a thin trim line:**

```tsx
<Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[6, 2, 0]} />
<Little block="minecraft:stonebrick@0" at={[0, 3, 0]} to={[6, 3, 0]} shape="rounded" edge="top-south" radius={6} />
<Little block="minecraft:quartz_block@0" at={[0, 2, 1]} to={[6, 2, 1]} box={[0, 13, 0, 16, 14, 1]} />
```

The material list counts each material by volume ("Stone Bricks
(LittleTiles)": whole blocks, the exact volume on hover). The export writes
LittleTiles' own tile entity (`littletiles:BlockLittleTiles`), checked tile
for tile against a build saved by Schematica in GTNH 2.9.2
(`test/fixtures/littletiles-sample.schematic`, `npm test`). Coloured pieces
aren't supported yet.

In game, Schematica's hologram can't draw LittleTiles blocks: it shows each one as an empty outlined cube (checked in GTNH 2.9.2), and its printer can't place them. Build them by hand from the Structure's 3D view, or with the Blueprint In Game mod's Projector once it draws them.

## Multiblocks

`<Multiblock>` places one of the pack's multiblock machines as StructureLib
builds it: casings, coils, glass and the controller, with hatch spots left
as the default casing. [MULTIBLOCKS.md](MULTIBLOCKS.md) lists all 672
machines with their keys and sizes.

```tsx
<Multiblock machine="gregtech:1000" at={[2, 1, 3]} setting="coil 5" />
<Multiblock machine="Distillation Tower" at={[8, 1, 3]} setting="height 6" facing="west" />
```

- `at` is the low north-west corner of the machine's box; `facing` turns the
  controller's front (east/west swap width and length).
- Pick a variant by `variant` (index), `size` (`[w, h, l]` facing north) or
  `setting` (the hologram's `"height 7"`, `"coil 5"`, `"glass 3"`,
  `"stack 4"`). `multiblockSize(machine, { setting, facing })` gives the box
  size for laying out.
- The bundle carries only the index. Each machine's blocks are in
  `multiblocks/<key>.json` (`gregtech:1000` → `gregtech_1000.json`). The
  library fetches nothing by itself: hand a file over with
  `registerMultiblock(json)`, or name the folder with
  `setMultiblockSource(url)` (or `window.GTNH_MULTIBLOCKS_URL`) to fetch
  them on first use. In the Design System the files sit at
  `project/multiblocks/`, and the preview cards fetch them from there.

### Regenerating

1. Install `blueprintdump` (the `dumper/` mod) in the pack, open a
   superflat creative world, and run `/blueprintmultiblocks start`. It
   builds every variant 512 blocks east of you, records it and removes it
   (about an hour), then writes `blueprint-multiblocks.zip` in `.minecraft`.
2. Unzip it to `data/multiblocks-2.9.2/`.
3. `node --max-old-space-size=14000 scripts/build-multiblocks.mjs` (about
   2 minutes; every variant is decoded again and compared with the dump),
   then `npm run catalog` (machine-only blocks and GregTech faces join the
   atlas), `node scripts/multiblock-list.mjs` and `npm run build`.

Not recorded: the Charcoal Pile Igniter and L.E.S.U. (no StructureLib
structure) and the Dyson Sphere Ray Receiving Station (crashes when built
outside its network). The Strange Matter Aggregator and Eternal GregTech
Workshop stop short of their largest sizes (the dump's per-machine limit).

### Built machines

Multiblocks that StructureLib does not know are generated on the fly by
`src/core/builders.js`, one builder per machine, each following its mod's
own structure check (the class is named in `source`, and the rules are
summed up above each builder). They take any size the mod accepts plus
options, need no blocks file, and are listed at the end of MULTIBLOCKS.md:

```tsx
<Multiblock machine="Smeltery" at={[0, 0, 0]} size={[7, 4, 5]} options={{ tanks: 2, drains: 2 }} />
<Multiblock machine="Well of Suffering" at={[10, 0, 0]} />
```

- Tinkers' smeltery; Railcraft iron and steel tanks (all ten materials) and
  steam turbine; IC2 reactor and fluid reactor; AE2 crafting CPU,
  quantum bridge and spatial IO pylons; Forestry alveary; Draconic energy core and reactor;
  Stargate; Galacticraft launch and buggy pads; Thaumcraft infusion altar,
  infernal furnace, thaumatorium, advanced alchemical furnace and node jar;
  Thaumic Horizons curative vat; all 36 Blood Magic rituals; Witchery
  altar; Gadomancy node manipulator, eldritch portal creator and aura
  pylon; the Gaia Guardian ritual; beacon, nether and end portal.
- The rules come from reading each mod's classes in the pack's jars: Java 6
  ones (Railcraft, IC2, Thaumcraft, Witchery) with Fernflower, newer ones
  with `javap -c`.
- Blood Magic rituals are read from the jar, not typed in:
  `node scripts/extract-bloodmagic-rituals.mjs <mods/BloodMagic-*.jar>` runs
  each ritual's `getRitualComponentList()` bytecode and writes
  `src/core/bloodmagic-rituals.json`. It also copies the element ritual
  stone textures (metas 1–6, which the block dump never saw) to
  `data/extras-2.9.2/`, which `npm run catalog` reads as a third texture
  folder.
- Their blocks join the catalog's `machines` table through `builderRefs()`;
  run `npm run catalog` after adding a builder. ExtraBees alveary parts get
  their faces from `scripts/extract-extrabees-alveary.mjs` (cut from the
  mod's cube nets), and the mob head from `scripts/extract-mob-head.mjs
  <minecraft-1.7.10-client.jar>` (the skeleton skull's model net).
- Railcraft faces named `railcraft:<sheet>.<N>` are tiles of a texture
  sheet the game cuts while loading, so the dumps list them as missing.
  `node scripts/extract-railcraft-sheets.mjs <mods/Railcraft-*.jar>` cuts
  every one named in a `missing-textures.txt` into `data/extras-2.9.2/`
  (detectors, anchors, loaders, rock crusher, steam oven...).
- GregTech frame boxes are one block, `gregtech:gt.blockframes`, whose
  metadata is the material ID (past 15), so the block dump saw three. The
  helper mod's `/blueprintframes` (client) writes every frame with its
  material colour to `.minecraft/blueprint-frames.zip`; unzip it to
  `data/frames-2.9.2/` and run `npm run catalog`. Export writes a meta past
  255 as two bytes: `Data` the low byte and `AddData` the high one, which
  Schematica, worldedit-gtnh and the Matter Manipulator all read, and
  EndlessIDs places (`src/core/schematic.js`; `tools/split-schematic.mjs`
  slices it too).
- Which sides a power cable joins on each GregTech machine come from the
  jars: `python3 -I scripts/extract-energy-sides.py <mods folder>` (needs
  `unzip` and a JDK's `javap`) walks each machine class's
  `isEnetInput`/`isInputFacing` and `isEnetOutput`/`isOutputFacing`
  (`MTECable.canConnect` joins where the machine takes power in or sends it
  out) and writes `data/machines-2.9.2/energy-sides.json`, which
  `npm run catalog` turns into `power` in `machines.json`.
Variants taller than the world (some Holy Separator, Skypiercer Tower,
Giant Vacuum Drying Furnace and Eternal GregTech Workshop sizes) come from
the hologram instead of a real build.
Block metadata is turned with the machine only for stairs and pillars;
other directional blocks inside machines keep their recorded metadata.

### Wallsharing

Multiblocks may overlap, sharing walls as players build them. `buildGrid`
runs `checkWallsharing` (`src/wallshare.ts`) on every build, and the
Structure's warning box lists overlaps that break a machine: blocks the two
machines want differently, hatches on spots that take no hatch or not that
kind, filled Mandatory Air, machines that may not share or touch their own
kind, single-controller hatches in a shared wall, blocked mufflers and air
intakes, sky over a machine that needs it and the ground under a drill.

```tsx
<MultiblockRow machine="gregtech:1000" at={[1, 1, 1]} count={4} along="east" setting="coil 5" />
<Multiblock machine="gregtech:1002" at={besideMultiblock({ machine: "gregtech:1000", at: [1, 1, 1] }, "south")} />
```

- Per machine: `MULTIBLOCKS[i].wallshare` (`share` yes / no / apart,
  `notes`, `clearance` sky / below) from `src/core/wallshare-rules.js`;
  general rules in `WALLSHARE_RULES`; `MULTIBLOCKS.md` lists every machine
  with a rule of its own. The research behind them (mod code, quest book,
  wiki) is in `../data/wallshare-research.md`.
- What a spot takes comes from the machine file: each cell's hologram hint
  (hatch dots, "Mandatory Air", or another block shown for tiered spots), and
  the description's "Hint N dot: ..." lines for the hatch kinds.
- Hatches carry `hatch` (kind from their class) and `sole` (one controller
  only) in `MACHINES`, written by `npm run catalog`. GregTech machines can
  face `"up"` and `"down"` (`<Machine facing="up">`, a muffler on a roof).
- Not seen by the check: blocks the code requires but the hologram leaves
  unmarked (the legacy Mega EBF and Mega Distillation Tower's inner air),
  energy hatch amperage, and linked machines' distances (PCB parts,
  purification units); those are in `notes`.


## Machines

`<Machine>` places one single-block machine: 6,772 of them, every GregTech
machine (hulls, basic machines, generators, hatches, buses, transformers,
battery buffers, tanks...) and every other mod's block with a tile entity.
[MACHINES.md](MACHINES.md) lists them with their keys.

```tsx
<Machine machine="Basic Macerator" at={[1, 1, 1]} facing="south" />
<Machine machine="Basic Electric Furnace" at={[2, 1, 1]} to={[4, 1, 1]} facing="south" />
<Machine machine="IC2:blockMachine@3" at={[1, 1, 4]} />
```

- `machine` is a key (`"gregtech:301"`, `"IC2:blockMachine@1"`) or a display
  name; `searchMachines(text)` and `findMachine(name)` look them up.
- Storage blocks carry what they hold in `findMachine(name).storage` (479:
  vanilla and Iron Chests, Et Futurum barrels, every Storage Drawers block,
  JABBA's barrel, Iron Tanks, GregTech super and quantum chests and tanks,
  GT fluid tanks): `slots`, `drawers` + `stacks`, `items` or `litres`, read
  from the mods' code and the pack's `StorageDrawers.cfg`/`JABBA.cfg`.
  `storageCapacity(storage, stackSize?, upgradeMultiplier?)` totals it.
- Every block, machine and pipe carries `stage`: the earliest point it can be
  made, an index into `STAGES` (Stone, Steam, LV, MV, HV, EV, IV, LuV, ...). It comes
  from the pack's recipes: `/blueprintrecipes` in the helper mod writes
  `blueprint-recipes.zip` (crafting including AE2's and Blood Magic's own
  recipe classes, furnace, every GregTech recipe map, assembly line, AE2
  Inscriber, Thaumcraft's recipe list, every other mod's NEI tab with the
  workstations NEI shows beside it, and which recipe maps each GregTech
  machine runs; it freezes the game for a minute or two while it reads NEI); unzip it to `data/recipes-2.9.2/` and run
  `node scripts/compute-tiers.mjs`, then `npm run catalog`. The rules are in
  the script's header: an item's stage is its cheapest recipe's, a recipe's
  is the highest of its ingredients and its machine (Stone: by hand, the
  crafting table, furnace and brick Coke Oven; Steam: single steam machines up
  to 32 EU/t, steam multiblocks up to their own limit (`tierRecipes` in
  `machines.json`, the lowest casing's) and primitive multiblocks such as the
  Bricked Blast Furnace; electric machines up to their voltage times the recipe
  map's amperage, multiblocks up to two 2 A hatches, blast furnace coils by
  heat). A multiblock counts from the stage its controller and the blocks of
  its cheapest structure (`multiblocks/`) can all be made. Stone and Steam match the quest book's "Tier 0 -
  Stone Age" and "Tier 0.5 - Steam". Found things (ores, logs, drops, AE2
  presses, Ancient Debris) are Stone; recycling, melting down, loot, quest rewards and
  NEI information tabs do not count as a way to make something; recipes the
  dump does not cover leave `stage` out. `node scripts/compute-tiers.mjs
  --explain <item key>...` says why an item has its stage: the recipe that
  gives it, what decides that recipe (its machine, its EU/t, coil heat or one
  ingredient, marked `<- decides`), then the same for that, down to
  `--depth N` steps (default 4). `--all` lists every other recipe for the
  item too, and `--fake` adds NEI's picture-only ones. It writes the same
  `tiers.json` as a normal run.
- `facing` is where the front faces. The faces, the block's metadata and the
  tile entity data are the ones the game itself produced for that facing
  (GregTech: north turned, with `mFacing`/`mMainFacing` set). Blocks that are
  not full cubes are drawn as a box of their real bounds; blocks the game
  draws with a model show that box with their block texture.
- The exported tile data has the dump's FakePlayer owner ("[Minecraft]")
  taken out, so pasted machines belong to nobody, as if newly placed.
- Pipes, cables and wires are `<Pipe>` and `<Cable>` (next section).

### Regenerating

1. In a superflat creative world with `blueprintdump` installed, run
   `/blueprintmachines start` (`/blueprintmachines list` shows what it will
   place; a filter after `start` limits it). It places every machine four
   times, once facing each way, 256 blocks east of you and writes
   `blueprint-machines.zip` in `.minecraft`.
2. Unzip it to `data/machines-2.9.2/`.
3. `npm run catalog` (the machines' faces join the atlas and
   `src/generated/machines.json` is written), `node scripts/machine-list.mjs`
   and `npm run build`.

Tile data never carries the dump's fake player: its "[Minecraft]" name and
UUID are taken out by `scripts/lib/strip-owner.mjs` in both
`build-catalog.mjs` and `build-multiblocks.mjs`, so a pasted machine has no
owner (and a GregTech machine is not on the fake player's wireless
network). Machines that store their own position (Thaumcraft nodes,
Galacticraft multiblock parts...) keep the dump world's coordinates, as a
schematic saved in game would.

The atlas keeps each texture's slot between builds
(`src/generated/atlas-order.json`): a new texture goes at the end and one no
longer used leaves a gap, so face numbers in the catalog and machine data
do not shift. `node scripts/build-catalog.mjs --fresh-atlas` packs it anew.

Machines the dump could not place are in
`src/generated/machines-skipped.txt` (31: blocks that need a neighbour or
crash without a player). Binnie's storage blocks report dirt as their
texture and show grey.

## Pipes and cables

`<Cable>` and `<Pipe>` lay GregTech's pipes, cables and wires along a route:
1,186 of them (312 cables, 492 wires, 253 fluid pipes, 119 item pipes, and
TecTech's laser pipes and optical fiber, the beamline beam pipe and the
nanochip vacuum conveyor). [PIPES.md](PIPES.md) lists them with their stats.

```tsx
<Cable cable="1x Tin Cable" path={[[8, 1, 0], [1, 1, 0]]} connect={["south"]} />
<Pipe pipe="Bronze Fluid Pipe" path={[[1, 1, 2], [1, 3, 2], [6, 3, 2]]} />
```

- The route is `path` (corners; each step is straight along one axis), or
  `at` and optionally `to` for a straight run.
- Connections are worked out from the finished build (`src/pipes.ts`):
  - Each block joins the next along the route.
  - Each end joins what lies beyond it in the route's direction (`ends`,
    default on).
  - `connect` adds sides for every block of the route.
  - A side joins only a pipe of the same kind (wires and cables count as
    one kind) or a machine (any block with tile data). Plain blocks never.
  - A GregTech machine takes a pipe only where the game allows: a basic
    machine on every side but its front, a hatch or bus on its front only
    (from each machine's class: `front` in `machines.json`).
  - A power cable or wire joins a GregTech machine only on a side where it
    takes power in or sends it out (`power` in `machines.json`, read from
    the jars): generators and energy or dynamo hatches on the front alone,
    basic machines everywhere but the screen, transformers and battery
    buffers on every side, buses, fluid hatches and controllers nowhere.
    Checked in game against transformers, battery buffers, steam turbines
    and combustion generators.
  - Two routes that merely lie side by side stay apart.
  - Paint (`paint="red"`, the 16 GregTech dye colours in `GT_PAINTS`,
    `src/paint.ts`): a painted pipe or cable does not join a painted
    GregTech block (pipe, machine, hatch) of another colour
    (`MetaPipeEntity.connectableColor`); unpainted ones join anything.
    `<Machine paint>` paints GregTech machines, hatches and buses.
- They are drawn as GregTech's `MetaPipeEntity.renderInWorld` draws them: a
  centre box of the pipe's thickness plus an arm per connection, every face
  with the "open" texture if the side it faces is connected and "closed"
  otherwise; thickness 1 (quadruple and nonuple pipes) is a full cube.
- Paint is drawn as GregTech tints it: the dye replaces the material colour
  on pipe bodies and bare wire and the insulation colour on cables (a
  "paint base" tile per pipe, those layers untinted, times the dye);
  machines are tinted whole (in game only the casing takes the colour).
  Export writes it as `mColor` (dye number + 1) in the tile data.
- Export writes the connections into each block's `mConnections` (a bit per
  side: down, up, north, south, west, east). GregTech's default GT6-style
  connections (`gt6Pipe`/`gt6Cable` in `GregTech.cfg`) make a pipe keep the
  connections it is saved with and make no new ones; the game drops any the
  neighbour cannot take.
- `searchPipes(text, { kind })` and `findPipe(name)` look them up.
- GregTech frame boxes are pipes in code too but are left out (the old
  machine-block frames); only 3 `gt.blockframes` frame boxes are in the
  block catalog so far.

### Regenerating

1. With `blueprintdump` installed, in a superflat creative world, run
   `/blueprintmachines start pipes`. It writes `blueprint-machines-pipes.zip`:
   for every GregTech pipe, its thickness, kind, stats, tile data, and its
   face textures for a connected and an unconnected side.
2. Unzip it to `data/pipes-2.9.2/`.
3. `npm run catalog` (writes `src/generated/pipes.json`), then
   `node scripts/pipe-list.mjs` and `npm run build`.

## AE2 cables and parts

`<MECable>` and `<MEPart>` place Applied Energistics 2's cable bus: a cable in
the middle of the block and up to six parts, one per side.

```tsx
<MECable path={[[1, 1, 2], [5, 1, 2]]} type="covered" color="fluix" />
<MEPart at={[5, 1, 2]} side="up" part="ME Terminal" />
<MECable path={[[0, 1, 1], [5, 1, 1]]} parts={{ up: "ME Import Bus" }} />
```

- Cable types: `glass`, `covered` (default), `smart`, `dense-smart`,
  `dense-covered`. Colours: `fluix` (default) and the 16 dye colours.
- Cables join by themselves, as in game:
  - to a cable next to them of the same colour, or when either is fluix;
  - to any AE2 or AE2 Fluid Crafting machine, on any side (front included:
    feed drives from behind so their cell slots stay clear);
  - to a GregTech ME hatch or bus, on its front only.
  - A part on a side closes that side to cables.
- A part placed where a cable runs goes on that cable (one block holds both).
  Parts are found by in-game name (`"ME Import Bus"`, `"ME Dual Interface"`,
  `"P2P Tunnel - ME"`); `ME_PARTS` lists all 58 with their stage (AE2, AE2 Fluid Crafting,
  Thaumic Energistics, ae2thing).
- The tile data saves each piece as an item stack (`def:<side>`, side 6 the
  cable) with GTNH 2.9.2's item ids (AE2 parts 4632, AE2 Fluid Crafting parts
  4651-4663). Part settings are not saved.
- Channels are counted as AE2 routes them (three-queue search from the
  controller faces, 8 per normal cable, 32 per dense): the Structure warns
  about devices left without a channel and names the full cable.
  `meNetworks(grid)` returns every network with its counts.
- Pasting: the Matter Manipulator's schematic import places tile entities. The
  Schematica printer places only plain blocks and microblocks; place AE2 parts
  by hand from its projection.

### Regenerating

`python3 -I scripts/extract-ae2.py "$MC/mods" "$MC/saves/<world>"` reads the
AE2 and AE2 Fluid Crafting jars (textures, names) and the world's item ids into
`data/ae2-2.9.2/`; `npm run catalog` writes `src/generated/ae2.json`.

## Logistics Pipes

`<LogisticsPipe>` lays Logistics Pipes along a route. Lay the network as basic
pipes, then put special pipes on it with `at` (a later placement replaces the
pipe there):

```tsx
<LogisticsPipe path={[[0, 2, 1], [7, 2, 1]]} />
<LogisticsPipe pipe="Provider Logistics Pipe" at={[1, 2, 1]} />
<LogisticsPipe pipe="Logistics Chassis Mk2" at={[2, 2, 1]} to={[5, 2, 1]} />
```

- 32 pipes (`LOGISTICS_PIPES`, with `kind` and `stage`), found by in-game name
  or short name (`"Provider"`, `"Chassis Mk2"`).
- The tile data is `{id:"logisticspipes.pipes.basic.LogisticsTileGenericPipe",
  pipeId:<the pipe item's id>}`. Logistics Pipes makes the router, modules and
  connections when the pipe loads; modules, upgrades and patterns are not saved.
- Drawn connections: other Logistics Pipes and any block with a tile entity;
  the Unrouted Transport Pipe only pipes.

`STORAGE-NETWORKS.md` (sent with the design system) has the AE2 and LP
planning rules, checked against the pack's configs and the mods' code.

### Planning storage by stage

`planStorage({ stage, itemTypes, itemsPerType, bulk, fluids, network, mods })`
returns a first plan: the network (none before MV, Logistics Pipes at MV-HV,
AE2 from EV, or the one asked for), the storage blocks, parts and pipes with
counts, and the cells, modules and upgrades to make, each with its stage and
purpose. `storageOptions(stage, { kind, mods })` lists the chests, bulk
blocks and tanks available at a stage, best first. `STORAGE-PLANNING.md`
(sent with the design system) is the guide: the steps, how the plan chooses,
and what each stage offers.

### Items a design can't place

Cards, cells, LP modules and upgrades, and drawer, barrel, chest and tank
upgrades don't go in a schematic, but a plan counts them. `STORAGE_ITEMS`
(214) gives each one's key, in-game name, `stage` and `rule` (what it does),
plus `fits` (AE2 cards: device and most per device), `cell` (bytes, types,
units per byte), `slots`, `multiplier` or `coreSlots`. `STORAGE_RULES` holds
how each system works. Helpers: `storageItem(name)`, `storageItems({ kind,
mod, stage })`, `cardsFor(device)`, `cellCapacity(cell, types)`,
`drawerStacks(base, levels)`, `barrelSize(level)`, `UPGRADE_SLOTS`,
`STORAGE_CONFIG`. `python3 -I scripts/extract-storage-items.py "$MC/mods"
"$MC/config" ../data/recipes-2.9.2/tiers.json src/generated/storage-items.json`
rebuilds it (names from lang files, numbers from configs and the code).

### Item ids per world

AE2 parts and Logistics Pipes are saved by numeric item id, and Forge numbers
items per world (two GTNH 2.9.2 worlds checked disagreed on 10,337 of
11,599). Cells hold a fresh 2.9.2 world's ids (`src/itemids.ts`); the
Structure's **Target world…** button reads a world's `level.dat` in the page
and the export rewrites the ids to that world's (`remapTileItemIds`). Blocks
need nothing: the schematic names them.

### Regenerating

`python3 -I scripts/extract-lp.py "$MC/mods" "$MC/saves/<a fresh world>"`
writes `data/lp-2.9.2/` (names, ids, textures built from the jar's pipe model
and marks); `npm run catalog` writes `src/generated/lp.json`.

## Printing

Click **Export .schematic**, put the file in `.minecraft/schematics/`, load it
with Schematica, and build along the hologram (or use its printer). If the
download is blocked, **Copy blueprint** copies a JSON version.

## Copy for game

**Copy for game** copies the design for the Blueprint In Game mod (an
optional add-on; the library doesn't depend on it), to paste into its
Blueprint Monitor. The code is `GTNHBPG1:` followed by the base64 of gzipped
JSON in the `gtnh-blueprint-game/1` format. It is **Copy blueprint**'s
`gtnh-blueprint/1` with these changes:

- `"format": "gtnh-blueprint-game/1"`, and `"data": "2.9.2"`: the GTNH version
  the library's block names and tile text come from.
- Each block row is `[x, y, z, name, meta, kind]`. The kind says what the
  block is, for the mod's tabs and projector filters:
  - `m` machine: every block of a `Multiblock` or `MultiblockRow` (casings,
    hatches and coils included), a `Machine`, an AE2 cable bus holding a
    part (`MEPart`, or `MECable` with `parts`), and the Logistics Request
    Table;
  - `c` cable or wire: `Cable` (GregTech cables, wires and optical fiber)
    and a bare `MECable`;
  - `p` pipe: `Pipe` and `LogisticsPipe`;
  - `b` building: everything else, including storage blocks placed with
    `Machine` (chests, drawers, barrels, tanks: any machine with a storage
    size) and anything placed with `Block` or `Fill`.
  A later placement replaces a block and its kind, as it does for the block.
- `itemIds` maps every numeric item id inside `tiles` (AE2 cable bus parts,
  Logistics Pipes) to its registry name. The tile text keeps a fresh GTNH
  2.9.2 world's ids, and the mod maps them to its own world's (**Target
  world…** applies only to `.schematic` exports).
- `parts`, `shapes` and `tiles` are the same as in `/1`.

Later versions add each block's phase and build step after its kind, and
the design's `phases` and build `order`. **Copy blueprint** is unchanged.
`Grid.toGameDesign(name)` returns the JSON and `Grid.toGameCode(name)` the
code; `GAME_CODE_PREFIX` is exported.
