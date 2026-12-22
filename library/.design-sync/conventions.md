## Building with gtnh-blueprint (read first)

This library designs **Minecraft buildings for GT New Horizons 2.9** and exports Schematica `.schematic` files. It is not a UI kit: there are no CSS classes, tokens or theme to apply. Components either draw a 3D build (`Structure`) or are standalone catalog widgets (`Palette`, `BlockIcon`). Every component styles itself inline (dark panel, `#15171c`); add only your own page layout around them.

### The one rule: placement components go inside `<Structure>`

`Block`, `Fill`, `Air`, `Hollow`, `Stairs`, `Slab`, `Pillar`, `Door`, `Torch`, `Strip`, `Corner`, `Little`, `Multiblock`, `MultiblockRow`, `Machine`, `Cable`, `Pipe`, `MECable`, `MEPart` and `LogisticsPipe` render nothing themselves. They record blocks into the nearest `<Structure>` and **throw ("Block components must be inside a <Structure>") anywhere else**. `Structure` needs `name` and `size={[width, height, length]}`.

- Coordinates are `[x, y, z]`, 0-based, inside `size`: x west→east, y up, z north→south; `y = 0` is the foundation layer.
- Children apply **in order; later ones overwrite earlier ones**. Build big shapes first (foundation `Fill`, walls `Hollow ... noFloor noCeiling`), then openings (`Air`), windows, doors, trim, roof.
- `block` is `"registry:name@meta"` (e.g. `"minecraft:stonebrick@0"`, `"chisel:marble@1"`). Meta is the item variant only; never add direction bits. Use `Stairs` (`facing`, `upsideDown`), `Slab` (`top`), `Pillar` (`axis`), `Door` (`facing`, `hingeRight`) and `Torch` (`on`) for shaped blocks; panes, fences and walls go in `Block`/`Fill` and connect on their own.
- Trim with microblocks: `<Strip edge="bottom-north">` / `<Corner corner="bottom-north-west">` put thin Forge Multipart parts on one edge or corner of a block space. Several can share a space, so place them in the air beside the glass or wall they outline. The player places these by hand in game (the Schematica printer skips them); see `components/Strip/README.md`.
- Finer detail with LittleTiles: `<Little box={[x0, y0, z0, x1, y1, z1]}>` (sixteenths of a block) or `shape="rounded" edge="top-north" radius={8}` for rounded edges, motifs and decoration. Schematica can't show or print them; see `components/Little/README.md`.
- Lighting: a block gives off light when `lookup(ref).light` is set (1-15). Lapis Caelestis (`ExtraUtilities:greenscreen@N`) does give real light, by colour (white 15, black 0), confirmed in game: don't add hidden light sources behind it.
- Unknown references show as a magenta cube plus a warning box. Look up real references with the `<Palette>` widget, or `window.GtnhBlueprint.search(...)` / `lookup(ref)` / `BLOCKS` (7,858 variants).
- Machines: `<Multiblock machine="gregtech:1000" at={[x, y, z]} facing="east" setting="coil 5" />` places a whole GTNH multiblock (672 machines, every size and tier) with `at` as its box's low north-west corner. Find keys and sizes in `MULTIBLOCKS.md` or `window.GtnhBlueprint.MULTIBLOCKS`; get a variant's box with `multiblockSize(machine, { setting, facing })` and make the Structure big enough. Each machine's blocks are a file in this system, `multiblocks/<key with : as _>.json`: read it and pass its JSON to `GtnhBlueprint.registerMultiblock(...)` in your page. See `components/Multiblock/README.md`.
- Wallsharing: multiblocks may overlap, sharing walls as in game. The Structure's warning box reports every overlap that breaks a machine (blocks that differ, hatches on the wrong spot, required air filled, machines that may not share or touch, single-controller hatches shared, mufflers and air intakes blocked, sky or the ground below a drill covered). Each `MULTIBLOCKS` entry's `wallshare` gives `share`, `notes` and `clearance`; `WALLSHARE_RULES` gives the general rules. Place a shared neighbour with `besideMultiblock(first, side)` or a row with `<MultiblockRow count={n} along="east" />`. Keep the warning box empty.
- Built multiblocks (smeltery, Railcraft tanks, AE2 CPUs, Blood Magic rituals, beacons, portals...: the end of `MULTIBLOCKS.md`) need no file: give `size` and `options`.
- Single machines: `<Machine machine="Basic Macerator" at={[x, y, z]} facing="south" />` places one of 6,772 machines (every GregTech machine, hatch, bus, transformer and tank, and every other mod's tile-entity block) with real faces and tile data. Find names and keys with `window.GtnhBlueprint.searchMachines("lv input bus")` or `MACHINES.md`. See `components/Machine/README.md`.
- Cables and pipes: `<Cable cable="1x Tin Cable" path={[[x, y, z], ...]} />` and `<Pipe pipe="Bronze Fluid Pipe" path={[...]} />` lay GregTech cables, wires and fluid/item pipes (1,186, all in `PIPES.md`) along a route of straight runs. Each block joins the next; each end joins the machine or same-kind pipe beyond it; `connect={["up"]}` joins every block to machines on that side. The connections are saved in the tile data, so the paste comes out connected. Find names with `window.GtnhBlueprint.searchPipes("tin cable", { kind: "cable" })`. See `components/Cable/README.md` and `components/Pipe/README.md`.
- AE2: `<MECable path={[...]} type="covered" color="fluix" />` lays an ME cable (joins by itself: same colour or fluix, and any AE2 machine next to it); `<MEPart at={[x, y, z]} side="up" part="ME Terminal" />` puts a part (bus, terminal, interface, plane, P2P...) on a side, on the cable there or alone. Cable and parts are saved in the tile data; the Matter Manipulator places them. See `components/MECable/README.md` and `components/MEPart/README.md`.
- Logistics Pipes: `<LogisticsPipe pipe="Basic Logistics Pipe" path={[...]} />` lays a run; place special pipes on it afterwards with `at` (`pipe="Provider Logistics Pipe"`, `"Crafting Logistics Pipe Mk2"`, `"Logistics Chassis Mk3"`...; later placements replace earlier ones). Pipes join each other and any block with a tile entity next to them. See `components/LogisticsPipe/README.md`.
- To plan a player's storage for a stage, read `STORAGE-PLANNING.md` and start from `planStorage({ stage, itemTypes, bulk, fluids, mods })`: it picks the blocks, network, cells, modules and upgrades for that stage (`storageOptions(stage)` lists what is available). Check the plan with the player, then lay it out.
- Before designing an AE2 or Logistics Pipes network, read `STORAGE-NETWORKS.md`: channels (on: 8 per normal cable branch, 32 per dense line, 8 devices max without a controller), controller limits, colours, subnets, P2P tunnels, GregTech ME hatches, LP power and pipe roles. Plan what the schematic can't hold (P2P links, filters, patterns, chassis modules) as notes in the design. Cards, cells, LP modules and upgrades, and drawer/barrel/chest upgrades are in `STORAGE_ITEMS` with stage and rule: pick from `storageItems({ stage })`, check `cardsFor(device)` and size with `cellCapacity` / `drawerStacks` / `barrelSize`. The Structure counts AE2 channels and warns when a device gets none; `meNetworks(grid)` gives the counts. Skip anything marked `deprecated` or `uncraftable` (the Structure warns).
- AE2 parts and Logistics Pipes are saved by numeric item id, which differs per world: the Structure's **Target world…** button reads the world's `level.dat` so the export matches it.
- **Copy for game** copies the design for the optional Blueprint In Game mod. Pick the component that matches what a block is, because the code records each block's kind from it: `Multiblock`, `MultiblockRow` and `Machine` give machines, `Cable` and a bare `MECable` cables, `Pipe` and `LogisticsPipe` pipes, and everything else (including `Block` and `Fill`) building. A GregTech machine placed with `Block` is building.
- Size the view with `viewHeight` (default 520 px). Use `hideMaterials` for compact layouts. Each `Structure` owns a WebGL canvas, so keep a page to a handful.

### Where the truth lives

- `components/<Name>/README.md`: semantics and examples per component (the `Stairs` doc has the gable-roof recipe).
- `components/index.d.ts`: exact props (`<Name>Props`).

### Example

```jsx
const { Structure, Fill, Hollow, Pillar, Block, Door, Stairs, Slab } = window.GtnhBlueprint;

<div style={{ display: "grid", gap: 16, padding: 16 }}>
  <Structure name="Spruce cottage" size={[11, 10, 9]} viewHeight={420}>
    <Fill block="minecraft:cobblestone@0" from={[0, 0, 0]} to={[10, 0, 8]} />
    <Hollow block="minecraft:planks@1" from={[0, 1, 0]} to={[10, 4, 8]} noFloor noCeiling />
    <Pillar block="minecraft:log@1" at={[0, 1, 0]} to={[0, 4, 0]} />
    <Block block="minecraft:glass_pane@0" at={[3, 2, 0]} />
    <Door block="minecraft:wooden_door@0" at={[5, 1, 8]} facing="north" />
    <Stairs block="minecraft:stone_brick_stairs@0" at={[0, 5, 0]} to={[10, 5, 0]} facing="south" />
    <Stairs block="minecraft:stone_brick_stairs@0" at={[0, 5, 8]} to={[10, 5, 8]} facing="north" />
    <Slab block="minecraft:stone_slab@5" at={[0, 6, 1]} to={[10, 6, 7]} />
  </Structure>
</div>
```
