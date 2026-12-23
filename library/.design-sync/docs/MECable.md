---
category: Placement
---
Lays an Applied Energistics 2 cable along a route inside a `<Structure>`. It is drawn and exported the way AE2 stores it. Each block is AE2's cable bus: a cable in the middle and up to six parts, one per side. The tile data holds the cable and parts as item stacks, so the pasted cable comes out with its parts on it. Parts are put on with `<MEPart>` or the `parts` prop.

- `type`: `"covered"` (default), `"glass"`, `"smart"` (8 channels each), `"dense-smart"`, `"dense-covered"` (32 channels).
- `color`: `"fluix"` (default) or one of the 16 dye colours (`"white"`, `"light-blue"`, `"black"`...). Cables join by themselves, as in game:
  - a cable joins the cable next to it when their colours match or either is fluix, so two coloured runs side by side stay apart (two networks), and fluix joins anything;
  - a cable joins any AE2 machine next to it (ME Drive, Controller, Interface, Chest, Energy Acceptor, crafting blocks, AE2 Fluid Crafting blocks...) on any side, front included. Run cables to the back or sides of drives and chests (`<Machine facing>` turns them) so their fronts stay clear;
  - ME Controller blocks: the library warns about a block with controllers on both sides along two axes (a "+": it goes red), a controller over 7 along any axis, and a controller split in two. Hollow frames, T-junctions and spokes into a frame's faces are fine; `STORAGE-NETWORKS.md` has the shapes.
  - it joins a GregTech ME hatch or bus (ME Output Bus, Stocking Input Bus...) only on that hatch's front;
  - a part on a side takes that side: the cable runs into the part, not on past it.
- The route: `path={[[x, y, z], ...]}` lists its corners, each step to the next point a straight line along one axis. `at` alone is one block; `at` and `to` is one straight run.
- Dense cable takes no parts (the Structure warns): run a normal cable off it to terminals and buses.
- `parts={{ up: "ME Import Bus" }}` puts parts on every block of the route; on a single block, one per side. A run of import buses under a row of machine outputs is one `<MECable>`.
- Channels are counted, as AE2 routes them (on in this pack): the Structure warns when a network without a controller has over 8 channel devices, when a controller is invalid (no channels at all), and when devices get no channel because their shortest route is full; the warning names the full cable. `meNetworks(grid)` returns each network with its devices, `online` and `offline` counts. Keep at most 8 channel devices per normal cable branch and 32 per dense line, and one controller per network. `STORAGE-NETWORKS.md` has the rules (power, channels, controller, colours, subnets, P2P tunnels, autocrafting, GregTech ME hatches); read it before designing an ME network.
- Each cable and part has `stage` (`GtnhBlueprint.ME_CABLES`, `GtnhBlueprint.ME_PARTS`): covered and glass cable are LV, buses and terminals MV, dense smart cable HV.
- The material list counts each cable and part as its own item.
- Pasting: the Matter Manipulator (schematic import) places the cable bus with its parts (confirmed in game); `Export WorldEdit` and `//paste` should too. The Schematica printer cannot place AE2 parts; place those by hand from the projection.
- The parts are saved by numeric item id, which differs between worlds: before exporting, click **Target world…** under the view and pick the world's `level.dat` (see Structure).

```tsx
<Structure name="ME room" size={[7, 3, 5]}>
  <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[6, 0, 4]} />
  <Machine machine="ME Controller" at={[0, 1, 2]} />
  <Machine machine="ME Drive" at={[2, 1, 0]} to={[4, 1, 0]} facing="north" />
  <MECable path={[[1, 1, 2], [5, 1, 2]]} />
  <MECable at={[2, 1, 1]} to={[4, 1, 1]} />
  <MEPart at={[5, 1, 2]} side="up" part="ME Terminal" />
</Structure>
```
