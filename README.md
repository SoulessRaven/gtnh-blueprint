# GTNH Blueprint

A design system for [Claude Design](https://claude.ai/design) that builds
GregTech: New Horizons 2.9 buildings out of real pack blocks, and exports them
as schematics you can print in game.

You describe a building, and Claude Design's agent builds it from these
components. It draws the result in 3D with the pack's own textures, lists the
materials, and exports a `.schematic` for Schematica or WorldEdit.

> **This is a fork.** GTNH Blueprint was created by **Philip Xu**
> ([philipxjm/gtnh-blueprint](https://github.com/philipxjm/gtnh-blueprint)).
> His commits are kept as they were; this fork's additions (machines,
> multiblocks, pipes, AE2, Logistics Pipes, storage planning and more) are on
> the `soulessraven` branch. See [Credits and licence](#credits-and-licence).

![A marble cottage with an ArchitectureCraft brick roof and glazed windows, in the Structure viewer](https://philipxjm.github.io/gtnh-blueprint/img/cottage.jpg)

Screenshots and a walkthrough of the original: **https://philipxjm.github.io/gtnh-blueprint/**

## What's in it

From the original:

- **7,858 building blocks** dumped from GTNH 2.9.2, including stone,
  wood, glass, chisel variants, stairs, slabs, logs, fences, panes, doors and
  torches. Direction metadata is handled for you.
- **Forge Multipart microblocks:** `<Strip>` (strips, posts and pillars) and
  `<Corner>` (nooks, corners and notches).
- **LittleTiles:** `<Little>` places pieces on a 16 grid: free boxes, slabs,
  panels, posts and rounded edges, for motifs and fine decoration.
- **All 106 ArchitectureCraft shapes:** `<ArchShape>` covers roof tiles,
  ridges, valleys, slopes, cornices, columns, capitals, arches, windows with
  glass, banisters and balustrades, drawn the way the mod draws them.
- **Colour gradients:** `<Gradient>` and `<GradientStrip>` step between
  waypoint blocks in CIELAB colour space (bands, dither, noise or map).

Added in this fork:

- **Multiblock machines:** `<Multiblock>` places any of **672 GTNH
  multiblocks** block for block, at any of their **13,080 sizes and tiers**
  (recorded from StructureLib's own holograms), plus **73 built machines**
  that aren't StructureLib structures (the Tinkers' smeltery, Railcraft
  tanks and turbines, IC2 reactors, AE2 crafting CPUs, Blood Magic rituals,
  Thaumcraft altars, portals and more) at any size.
  `<MultiblockRow>` lines them up, and the Structure checks **wallsharing**:
  which machines may share a wall, and where two walls disagree.
- **Single-block machines:** `<Machine>` places any of **6,772 machines from
  124 mods** (GregTech machines, hatches, buses, transformers, tanks, chests,
  drawers...) with their real faces for each facing, their tile data, and
  GregTech paint.
- **Pipes and cables:** `<Cable>` and `<Pipe>` lay any of **1,186 GregTech
  cables, wires and pipes** along a route, connected as in game, including
  which sides of a machine take power.
- **AE2:** `<MECable>` and `<MEPart>` cover every cable type and colour and
  58 parts (buses, terminals, interfaces, planes, P2P tunnels...), with
  channel and controller checks.
- **Logistics Pipes:** `<LogisticsPipe>` places all 32 pipes, the Request
  Table included, with network checks.
- **Storage planning by stage:** every machine and block knows the earliest
  stage it can be made at (Stone, Steam, LV ... MAX, worked out from the
  pack's recipes), and the planner suggests storage a player can build at
  their stage (`STORAGE-PLANNING.md`).
- **`<Structure>`** buttons: **Export .schematic** (Schematica),
  **Export WorldEdit** (`//schem load` + `//paste`), **Copy blueprint**
  (JSON), and **Copy for game** (a code for the Blueprint In Game mod, below).
  Builds with AE2 parts or Logistics Pipes also get **Target world…**, which
  reads a world's `level.dat` so their item ids match that world.

Lists of everything: [`library/MULTIBLOCKS.md`](library/MULTIBLOCKS.md),
[`library/MACHINES.md`](library/MACHINES.md),
[`library/PIPES.md`](library/PIPES.md), and the component guide in
[`library/README.md`](library/README.md).

## Set it up in your own Claude Design

You need [Claude Code](https://claude.com/claude-code) signed in with a
claude.ai account that has Claude Design, plus Node 22 and git.

```sh
git clone -b soulessraven https://github.com/SoulessRaven/gtnh-blueprint.git
cd gtnh-blueprint/library
npm ci
npm run build
```

1. Start Claude Code in `library/` (`claude`) and run **`/design-sync`**.
   The repo doesn't include anyone's design system link, so the first sync
   creates a new one for you.
2. The sync builds the components, checks every preview card, then asks you
   to confirm creating the design system (call it what you like, e.g. "GTNH
   Blueprint") and to approve the upload. The first run can take a while.
3. In Claude Design, start a new design and pick that design system. Then
   prompt it, e.g.:
   > A two-storey marble villa, 13x9, ArchitectureCraft brick gable roof
   > with a ridge, dark-oak window frames with glass, black glass windows on
   > the ground floor outlined in white Lapis Caelestis strips.

## Getting it into the game

- **Schematica:** Export .schematic, put the file in `.minecraft/schematics/`,
  then load it with Schematica (GTNH ships it). GTNH 2.9.3's Schematica
  (1.12.9) can print Forge Multipart microblocks and ArchitectureCraft
  shapes itself. On older packs, Philip's fork
  [philipxjm/Schematica](https://github.com/philipxjm/Schematica/tree/microblock-printer)
  (branch `microblock-printer`, [releases](https://github.com/philipxjm/Schematica/releases))
  adds that printing. Known issue: block metadata above 15 is saved in a
  format stock Schematica 1.12.9 doesn't read yet (a fix is planned).
- **WorldEdit:** Export WorldEdit, put the file in the server's
  `config/worldedit/schematics/`, then run `//schem load <name>_worldedit`
  and `//paste`. The build's low north-west corner goes at your feet.
- **Matter Manipulator:** Philip's fork
  [philipxjm/MatterManipulator](https://github.com/philipxjm/MatterManipulator/tree/schematic-import)
  (branch `schematic-import`, [releases](https://github.com/philipxjm/MatterManipulator/releases))
  imports a `.schematic` and pastes it like a copied region, microblocks and
  ArchitectureCraft shapes included. It's based on an older Matter
  Manipulator (0.1.55) than GTNH 2.9.3 ships (0.1.79).
- **Blueprint In Game (in development):** **Copy for game** copies the design
  as a `GTNHBPG1:` code for an optional companion mod. In game, its Blueprint
  Monitor will work out the build's materials from the pack's own recipes,
  check linked chests, ME and Logistics Pipes networks for what's ready, and
  project the build as ghost blocks. The code's format is described in
  `library/README.md` under "Copy for game".

## Repo layout

| Path | What |
|---|---|
| `library/` | The React component library (`src/`), its build, and `.design-sync/` (config, component docs and preview cards for Claude Design) |
| `library/src/generated/` | Block catalog, texture atlas, machines, pipes, AE2, Logistics Pipes, storage items and ArchitectureCraft models, generated from the pack |
| `library/multiblocks/` | One file per multiblock machine with every block of every size, loaded on demand |
| `library/scripts/` | The scripts that turn the dumps into the generated data (`build-catalog.mjs`, `build-multiblocks.mjs`, `compute-tiers.mjs` for stages, `extract-*.py` / `extract-*.mjs` for single mods) |
| `dumper/` | BlueprintDump, a client mod with the dump commands below |
| `tools/` | Node scripts: Schematica → WorldEdit converter, splitting large schematics into slices, filling ground around a basement |
| `test/` | Round-trip tests for the schematic writer, microblocks and ArchitectureCraft (`npm test` at the root) |
| `examples/` | A small test hut written straight to a schematic |

The dump commands, each writing a zip to `.minecraft/`:

| Command | Writes |
|---|---|
| `/blueprintdump` | Every block, its metadata and textures |
| `/blueprintmultiblocks start` | Every StructureLib multiblock, at every size |
| `/blueprintmachines start` | Every single-block machine (`start pipes`: GregTech's pipes, cables and wires) |
| `/blueprintrecipes` | The pack's recipes (crafting, furnace, GregTech, NEI), for stages |
| `/blueprintframes` | GregTech frame boxes with their material colours |

### Another pack version

The data is GTNH 2.9.2. For another version:

1. Build `dumper/` (`./gradlew build`) and drop the jar into that instance.
2. Run the dump commands above in a superflat creative world and unzip each
   zip into `data/` (the library README says where each one goes).
3. In `library/`, run `npm run catalog` (and `npm run multiblocks` for
   multiblocks), then `node scripts/compute-tiers.mjs` for stages. The
   library README's "Regenerating" sections cover each kind of data.
4. For ArchitectureCraft, run `node scripts/build-architecture.mjs`, then
   `npm run build` and `/design-sync` again.

## Credits and licence

GTNH Blueprint was created by Philip Xu
([philipxjm/gtnh-blueprint](https://github.com/philipxjm/gtnh-blueprint)),
along with the dump mod's first command and the Schematica and Matter
Manipulator forks. This fork builds on his work. The original repo has no
licence file yet, so no licence is granted here beyond what GitHub's terms
allow for forks; the plan is to ask him about one.

The texture atlas and block data in `library/src/generated/` come from the
mods in GT New Horizons and belong to their authors under each mod's own
licence. They're included so the design system renders blocks as they look
in game. This project isn't affiliated with the GTNH team or any mod author.
