---
category: Placement
---
LittleTiles pieces inside a `<Structure>`: boxes cut from a full block on a 16 × 16 × 16 grid, any number in one block space. Use them for what full blocks and microblocks can't do: rounded edging, mouldings, motifs, inlays and fine decoration. `block` is the material (any full block). A piece replaces a full block or microblocks in its space; pieces in one space must not overlap (a warning names both, and the later one is left out).

- `box={[x0, y0, z0, x1, y1, z1]}` in sixteenths, from `at`'s low north-west corner. Values past 16 or below 0 carry the piece into the neighbouring spaces; it's split between them for you. `[8, 0, 0, 24, 8, 16]` is a half-height slab straddling two spaces along x.
- Or `shape`: `"cube"`; `"slab"` against `side` (default `"bottom"`, `thickness` 8); `"panel"` against `side` (`thickness` 2); `"post"` along `axis` (default `"y"`, `thickness` 4, even); `"rounded"`: a whole space with one `edge` rounded to a quarter circle of `radius` sixteenths (default 8). Edges are named by their two sides, as for `<Strip>`: `"top-north"`, `"bottom-east"`, `"north-west"`...
- `to` repeats the same piece in every space of the box `at`..`to`.
- The material list counts each material by volume, rounded up to whole blocks ("Stone Bricks (LittleTiles)").
- In game, Schematica's hologram can't draw LittleTiles blocks (empty outlined cubes) and its printer can't place them; players build them from this 3D view, or with the Blueprint In Game mod's Projector.

Rounded coping along a wall top, with an inlaid quartz line:

```tsx
<Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[6, 2, 0]} />
<Little block="minecraft:stonebrick@0" at={[0, 3, 0]} to={[6, 3, 0]} shape="rounded" edge="top-south" radius={6} />
<Little block="minecraft:quartz_block@0" at={[0, 2, 1]} to={[6, 2, 1]} box={[0, 13, 0, 16, 14, 1]} />
```
