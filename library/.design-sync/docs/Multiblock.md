---
category: Placement
---
Places a whole GTNH multiblock machine, block for block, inside a `<Structure>`: the casings, coils, glass, pipes and controller StructureLib builds in game, with the pack's textures. 672 machines from every mod in GTNH 2.9.2 (GregTech, GT++, TecTech, BartWorks, GoodGenerator, KubaTech, GTNL, Twist Space Technology, Railcraft, Botania, Blood Magic...), each at **every size and tier** its hologram offers (13,080 variants). Use it to fit machines into a factory building and see the real thing in the preview, not an empty footprint.

- `machine`: the key (`"gregtech:1000"`) or the display name (`"Electric Blast Furnace"`). Some names belong to two or three mods' machines; a name picks the first and the warning box lists the keys. Prefer keys. `MULTIBLOCKS.md` lists every machine, its key, sizes and settings.
- `at`: the **low north-west corner** of the machine's box (after turning), not the controller. The box must fit inside the Structure; anything outside is cut off with a warning.
- `facing`: the direction the controller's front faces, `"north"` (default) / `"east"` / `"south"` / `"west"`. East and west swap the box's width and length.
- Variant (default the first, usually the smallest): `variant={n}` by index, `size={[w, h, l]}` by the size as built facing north, or `setting="height 7"` / `"coil 5"` / `"glass 3"` / `"stack 4"` by the in-game hologram setting. Variable machines list one variant per size, so an unusual size is still the real machine.
- Hatch spots hold the machine's default casing, as in game; swap in hatches by hand. Tile data (GregTech controllers and the like) goes into the exported `.schematic`.
- Get a variant's size in code before laying out: `window.GtnhBlueprint.multiblockSize("Distillation Tower", { setting: "height 8", facing: "east" })` → `[3, 8, 3]`. `MULTIBLOCKS` holds every machine with its variants (`size`, `blocks`, `settings`), and `searchMultiblocks(text)` finds them by name, key or addon.
- **Load each machine you use.** The bundle knows every machine's sizes and settings but not its blocks: those are in this design system's `multiblocks/` folder, one JSON file per machine, named after the key (`gregtech:1000` → `multiblocks/gregtech_1000.json`; `findMultiblock(machine).file` gives the name). Read the file and hand its JSON to `GtnhBlueprint.registerMultiblock(...)` before the page renders (a Structure rendered earlier redraws when it arrives). Most files are a few KB; the largest are listed with their sizes in `MULTIBLOCKS.md`. Where the files can be fetched by URL instead, `setMultiblockSource("<folder url>/")` loads them on demand. With neither, the warning box names the file to load.
- **Built machines** (73 more, no file to load): the multiblocks StructureLib does not know, built by code from each mod's own structure check at any size it accepts:
  - Tinkers' smeltery, the Railcraft iron and steel tanks and steam turbine.
  - Railcraft tanks (iron, steel and GTNH's aluminium to neutronium): `findMultiblock("Iron Tank").builder.litresPerBlock` is what each block of the tank's outer size holds (iron 16,000, steel 32,000, aluminium 64,000, stainless 128,000, titanium 256,000, tungstensteel 512,000, palladium 1,024,000, iridium 1,536,000, osmium 2,048,000, neutronium 3,072,000 L), so a `[3, 4, 3]` iron tank holds 3 × 4 × 3 × 16,000 = 576,000 L.
  - The IC2 reactors, AE2 crafting CPUs, quantum bridge and spatial IO pylons (`"Spatial IO Containment"`: the size is the pylon box, the space moved is the inside; `{ layout: "full" }` adds lines until efficiency is 100%), the Forestry alveary.
  - The Draconic energy core and reactor, the Stargate and the Galacticraft pads.
  - The Thaumcraft wand structures (infusion altar, infernal furnace, thaumatorium, advanced alchemical furnace, node jar) and the Thaumic Horizons vat.
  - All 36 Blood Magic rituals (`"AWWayofTime:masterStone/AW013Suffering"`, or by name: `"Well of Suffering"`).
  - The Witchery altar, the Gadomancy node manipulator, portal creator and aura pylon, and the Gaia Guardian ritual.
  - The beacon, the nether portal and the end portal.

  Their entry in `MULTIBLOCKS` has a `builder` with its `sizes` (in words), `defaultSize` and `options` (name, allowed values or min/max, default, doc). Give `size={[w, h, l]}` for any size the mod takes (a 7×4×5 smeltery, a 9×8×9 steel tank, a 5×3×4 AE2 CPU) and `options={{...}}` for the rest (`{ tanks: 2, drains: 2, nether: true }`, `{ storage: "64k", storages: 6 }`, `{ tier: 5 }`); `variant` and `setting` do not apply. A size or option the mod would refuse is fixed up and named in the warning box. `multiblockSize(key, { size, options })` gives the box. Wand-formed and ritual structures are placed as you build them, before the wand or activation crystal.
- **Wallsharing.** Machines may overlap: two GregTech multiblocks can share a wall of casings, glass, coils and hatches, as in game. Every `<Structure>` checks each overlap and lists in its warning box anything that breaks a machine:
  - a spot where the two machines want different blocks (an EBF's heat-proof casing against a Vacuum Freezer's frost-proof one);
  - a hatch on a spot that takes no hatch, or not that kind (an input bus in the EBF's muffler spot);
  - something in a spot the machine needs empty (its hologram's Mandatory Air, like the air in front of the Large Combustion Engine's intakes);
  - machines that may not share at all (the L.E.S.U., Tinkers' smeltery, IC2 reactors...) or may not even touch another of their kind (Railcraft machines and tanks, alvearies, AE2 CPUs: their blocks would join);
  - a hatch that serves one controller only (the legacy XL turbines' Rotor Assembly, the TFFT Multi I/O Hatch, Vacuum Conveyor hatches...) sitting in a shared wall;
  - a muffler or air intake hatch with something in front (an advanced muffler needs three blocks of air; pipes and wires count as blocks), a machine that needs open sky with a roof over its controller, a drill with something below.
- Each `MULTIBLOCKS` entry has `wallshare`: `share` (`"yes"`, `"no"`, or `"apart"` for may not touch its own kind), `notes` (its special rules in words, e.g. the Cleanroom's wall rules, the Oil Cracking Unit's opposite hatches, the PCB Bio Chamber's 16-block range) and `clearance` (`"sky"`, `"below"`). `WALLSHARE_RULES` holds the general rules in words; `wallshareInfo(key)` gives one machine's. Read them before planning a shared layout.
- Place a neighbour with `besideMultiblock(first, side, next?, { share, gap, align })`: it returns the `at` for a second machine on `side` (`"east"`, `"up"`...) of `first`, overlapping one block when `share` (the default) or `gap` blocks apart. `<MultiblockRow count={4} along="east" ... />` places a whole wallshared row. Only walls that match share cleanly: two EBFs side by side do, but an EBF's front (with its controller) does not match another's back, and the warning box says so.
- Big machines are fine up to a few hundred thousand blocks. The First Generation Planetary Engine's full size (2.2 million blocks) is too large to draw and shows a warning instead.

```tsx
// multiblocks/gregtech_1000.json and multiblocks/gregtech_1126.json, read from the design system:
GtnhBlueprint.registerMultiblock(EBF_JSON);
GtnhBlueprint.registerMultiblock(DISTILLATION_TOWER_JSON);

<Structure name="Smeltery hall" size={[13, 8, 9]}>
  <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[12, 0, 8]} />
  <Multiblock machine="gregtech:1000" at={[2, 1, 3]} setting="coil 5" />
  <Multiblock machine="Distillation Tower" at={[8, 1, 3]} setting="height 6" facing="west" />
</Structure>

// Built machines need no file:
<Structure name="Foundry" size={[16, 5, 9]}>
  <Multiblock machine="Smeltery" at={[0, 0, 0]} size={[7, 4, 5]} options={{ tanks: 2, drains: 2 }} />
  <Multiblock machine="Steel Tank" at={[8, 0, 0]} size={[7, 5, 7]} />
</Structure>
```
