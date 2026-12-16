---
category: Placement
---
Lays Logistics Pipes along a route inside a `<Structure>`, drawn as GTNH shows them: a dark pipe with each pipe's mark on its centre (yellow square: request; yellow ring: provider; red plate: chassis; blue: fluid pipes). Each block is saved with its pipe kind (`pipeId` in the tile data), so the paste comes out as the right pipes. 32 pipes: every logistics, fluid and chassis pipe, the Unrouted Transport Pipe and the Request Table.

- `pipe`: by in-game name: `"Basic Logistics Pipe"` (default), `"Request Logistics Pipe"`, `"Provider Logistics Pipe Mk2"`, `"Crafting Logistics Pipe Mk3"`, `"Satellite Logistics Pipe"`, `"Supplier Logistics Pipe"`, `"Logistics Chassis Mk1"`–`"Mk5"`, `"Logistics Firewall Pipe"`, `"Remote Orderer Logistics Pipe"`, `"Logistics Fluid Basic Pipe"`, `"Logistics Fluid Provider Pipe"`, `"Logistics Fluid Request Pipe"`, `"Unrouted Transport Pipe"`, `"Logistics Request Table"`... Short names work too (`"Provider"`, `"Chassis Mk2"`). `GtnhBlueprint.LOGISTICS_PIPES` lists them all with `kind` and `stage`.
- The route: `path={[[x, y, z], ...]}` lists its corners, each step to the next point a straight line along one axis. `at` alone is one block; `at` and `to` is one straight run.
- Lay the network as one run of basic pipes, then put the special pipes on it with `at`: a later placement replaces the pipe there.
- Connections are made in game and only drawn here: a pipe joins the Logistics Pipes next to it and any block with a tile entity (chest, barrel, drawer, tank, machine). The Unrouted Transport Pipe joins only pipes. A provider or chassis pipe goes right against the inventory it serves.
- Stages: basic, request and chassis Mk1–Mk3 pipes are LV; provider, crafting, satellite and supplier pipes MV; the Mk2/Mk3 crafting and provider pipes and chassis Mk5 HV. The Inventory System Connector and the System Entrance and Destination pipes have no recipe in GTNH (no stage).
- Not saved: chassis modules, upgrades, crafting pipe patterns and satellite ids. The pipes paste empty; set them up in game.
- The pipe kind is saved by numeric item id, which differs between worlds: before exporting, click **Target world…** under the view and pick the world's `level.dat` (see Structure).
- Pasting: use **Export WorldEdit** and `//schem load` + `//paste` (confirmed in game: every pipe comes out as the right pipe). The Matter Manipulator and the Schematica printer place only the bare pipe block, which comes out empty.
- Logistics Pipes use power in this pack: put a `<Machine machine="Logistics Power Junction">` against a pipe and end a GregTech `<Cable>` at it (any voltage). LP's other blocks are `<Machine>`s too: Logistics Security Station, Logistics Crafting Table, Logistics Fuzzy Crafting Table, Logistics Statistics Table, Logistics RF Power Provider, Soldering Station. `STORAGE-NETWORKS.md` has the rules (power, routing limits, what each pipe and chassis module does, layouts); read it before designing an LP network.

```tsx
<Structure name="LP storage row" size={[7, 3, 3]}>
  <Machine machine="Iron Chest" at={[1, 0, 1]} to={[4, 0, 1]} />
  <LogisticsPipe path={[[0, 1, 1], [5, 1, 1]]} />
  <LogisticsPipe pipe="Provider Logistics Pipe" at={[1, 1, 1]} />
  <LogisticsPipe pipe="Logistics Chassis Mk2" at={[2, 1, 1]} to={[4, 1, 1]} />
  <LogisticsPipe pipe="Logistics Request Table" at={[6, 1, 1]} />
  <Machine machine="Logistics Power Junction" at={[0, 0, 1]} />
</Structure>
```
