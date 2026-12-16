---
category: Placement
---
Lays a GregTech cable, wire or optical fiber along a route inside a `<Structure>`, drawn and exported the way GregTech stores it: a box of the cable's width in each block, with an arm toward every side it connects on, and those connections saved in each block's tile data (`mConnections`), so the pasted cable comes out connected. 804 cables and wires of every material and size (1x to 16x), plus TecTech's optical fiber. Fluid and item pipes are `<Pipe>`.

- `cable`: the key or display name: `"1x Tin Cable"`, `"4x Copper Wire"`, `"16x Annealed Copper Wire"`, `"Optical Fiber Cable"`, or `"gregtech:1246"`. Cables are insulated; wires are bare (they shock you and lose more power). `PIPES.md` lists every one with voltage, amperage and loss; in a page, `GtnhBlueprint.searchPipes("tin cable", { kind: ["cable", "wire"] })` finds them.
- The route: `path={[[x, y, z], ...]}` lists its corners, each step to the next point a straight line along one axis (add a corner point to turn). `at` alone is one block; `at` and `to` is one straight run.
- Connections:
  - Every block joins the next along the route.
  - Each end joins the block beyond it, in the direction the route runs, if that block is a machine (anything with a tile entity: GregTech machines and hatches, other mods' machines) or a cable. So end a route next to a machine to feed it, or against another cable to join that one.
  - `ends={false}` stops this.
  - `connect={["up"]}` makes every block of the route also join that side where a machine or cable is there. A run under a row of machines feeds them all; a single block lists its sides here.
  - A GregTech machine takes a cable only on a side where it takes power in or sends it out, as in game:
    - a basic machine (macerator, furnace...): every side but its front;
    - a generator (steam turbine, combustion generator...) and an energy or dynamo hatch: its front only;
    - a transformer, battery buffer, charger or hull: every side;
    - an item bus, fluid hatch, maintenance hatch or controller: no side (the cable stays a stub).
    Run a cable along the back of a machine row, not past the fronts, and face generators toward the cable. `GtnhBlueprint.findMachine(name).power` gives a machine's rule ("front", "notmain", "none"...; absent means every side).
  - Cables and wires join each other. Two routes that only lie side by side stay apart, as they would in game. Optical fiber joins only optical fiber.
- `paint`: GregTech paint, as a spray can puts on: `"red"`, `"light-blue"`... (the 16 dye colours; `GtnhBlueprint.GT_PAINTS` lists them with their colour). A painted cable does not connect to a painted cable, hatch or machine of another colour; anything unpainted, on either side, still connects. Use it to colour-code runs: a red cable feeds only the red hatch next to the blue one. The paint is drawn and saved (`mColor` in the tile data), so the pasted cable comes out painted.
- In game a GregTech cable keeps the connections it is saved with and makes no new ones (GregTech's default "GT6-style" connections). The game drops a connection to a block that cannot take power.

```tsx
<Structure name="LV power line" size={[9, 3, 5]}>
  <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[8, 0, 4]} />
  <Machine machine="Basic Macerator" at={[1, 1, 1]} facing="south" />
  <Machine machine="Basic Electric Furnace" at={[2, 1, 1]} to={[4, 1, 1]} facing="south" />
  <Cable cable="1x Tin Cable" path={[[8, 1, 0], [1, 1, 0]]} connect={["south"]} />
</Structure>
```
