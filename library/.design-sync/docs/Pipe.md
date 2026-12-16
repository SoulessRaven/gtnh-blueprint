---
category: Placement
---
Lays a GregTech fluid or item pipe along a route inside a `<Structure>`, drawn and exported the way GregTech stores it: a box of the pipe's width in each block, with an arm toward every side it connects on (open pipe ends show on those sides), and those connections saved in each block's tile data (`mConnections`), so the pasted pipe comes out connected. 253 fluid pipes (tiny to huge, quadruple and nonuple) and 119 item pipes, plus TecTech's laser vacuum pipe, the beamline beam pipe and the nanochip vacuum conveyor pipe. Cables and wires are `<Cable>`.

- `pipe`: the key or display name: `"Small Bronze Fluid Pipe"`, `"Large Steel Fluid Pipe"`, `"Quadruple Bronze Fluid Pipe"`, `"Tin Item Pipe"`, `"Laser Vacuum Pipe"`, or `"gregtech:5101"`. `PIPES.md` lists every one with capacity, heat limit and gas handling; in a page, `GtnhBlueprint.searchPipes("steel fluid", { kind: "fluid" })` finds them. Quadruple and nonuple pipes fill the whole block.
- The route: `path={[[x, y, z], ...]}` lists its corners, each step to the next point a straight line along one axis (add a corner point to turn). `at` alone is one block; `at` and `to` is one straight run.
- Connections:
  - Every block joins the next along the route.
  - Each end joins the block beyond it, in the direction the route runs, if that block is a machine (anything with a tile entity: GregTech machines and hatches, tanks, other mods' machines) or a pipe of the same kind.
  - `ends={false}` stops this.
  - `connect={["up"]}` makes every block of the route also join that side where a machine or pipe is there. A single block lists its sides here.
  - A GregTech machine takes a pipe only on the sides the game allows: a basic machine (macerator, furnace...) on every side but its front, a hatch or bus on its front only. Tanks, boilers and other machines take one on any side.
  - Each kind joins only its own kind: fluid pipes join fluid pipes, item pipes join item pipes. Two routes that only lie side by side stay apart, as they would in game.
- `paint`: GregTech paint, as a spray can puts on: `"red"`, `"light-blue"`... (the 16 dye colours; `GtnhBlueprint.GT_PAINTS` lists them with their colour). A painted pipe does not connect to a painted pipe, hatch or machine of another colour; anything unpainted, on either side, still connects. Use it to colour-code runs: a red pipe feeds only the red input hatch. The paint is drawn and saved (`mColor` in the tile data), so the pasted pipe comes out painted.
- In game a GregTech pipe keeps the connections it is saved with and makes no new ones (GregTech's default "GT6-style" connections). The game drops a connection to a block that cannot take what the pipe carries.

```tsx
<Structure name="Boiler water" size={[8, 3, 5]}>
  <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[7, 0, 4]} />
  <Machine machine="Super Tank I" at={[0, 1, 2]} />
  <Machine machine="Small Coal Boiler" at={[7, 1, 2]} facing="west" />
  {/* The ends join the tank (west) and the boiler (east). */}
  <Pipe pipe="Bronze Fluid Pipe" path={[[1, 1, 2], [6, 1, 2]]} />
</Structure>
```
