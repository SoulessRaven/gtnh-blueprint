---
category: Placement
---
A row of the same multiblock machine, by default **wallshared**: each machine shares the wall it touches with the one before, one block overlapping, as players build rows of EBFs or turbines to save casings. It takes every `<Multiblock>` prop for the first machine (`machine`, `at`, `facing`, `variant` / `size` / `setting`, `options`) plus:

- `count`: how many machines.
- `along`: which way the row runs from the first machine, `"east"` (default), `"west"`, `"north"`, `"south"`, `"up"` or `"down"`.
- `share` (default true): neighbours overlap by one block. `share={false}` puts them side by side, `gap` blocks apart (default 0, touching).

The `<Structure>` checks every shared wall: if the two walls want different blocks, a controller ends up in the other machine's wall, or the machine may not share (`MULTIBLOCKS` entry `wallshare.share` is `"no"` or `"apart"`), its warning box says where. For machines with a controller on the front, run the row sideways (`along` at right angles to `facing`) so the shared walls are side walls. For a single neighbour of a different machine, use `besideMultiblock(first, side, next)` to get its `at`.

Load the machine's file as for `<Multiblock>` (`registerMultiblock` or `setMultiblockSource`).

```tsx
// Four Electric Blast Furnaces in a wallshared row: 9 blocks wide instead of 12.
<Structure name="EBF row" size={[11, 6, 5]}>
  <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[10, 0, 4]} />
  <MultiblockRow machine="gregtech:1000" at={[1, 1, 1]} count={4} along="east" setting="coil 5" />
</Structure>
```
