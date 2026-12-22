// LittleTiles (GTNH 2.9: littletiles 1.6.67). Every LittleTiles block is the
// one block "littletiles:BlockLittleTiles"; what it looks like is its tile
// entity, a list of boxes cut from other blocks on a 16 x 16 x 16 grid.
//
// Saved form, as written by LittleTiles and kept by Schematica (checked
// against a Schematica save from GTNH 2.9.2), every number an NBT int:
//   { id: "LittleTilesTileEntity", x, y, z, tilesCount: n,
//     t0: { tID: "BlockTileBlock", block: "minecraft:stone", meta: 0, bSize: 1,
//           bBox0minX, bBox0minY, bBox0minZ, bBox0maxX, bBox0maxY, bBox0maxZ,
//           cVecx, cVecy, cVecz },          // cVec = the box's low corner
//     t1: ... }
// Coloured tiles (tID "BlockTileColored", plus a colour) aren't written yet.

import { int } from "./nbt.js";

export const LITTLE_BLOCK = "littletiles:BlockLittleTiles";
export const LITTLE_TILE_ENTITY = "LittleTilesTileEntity";
/** Grid cells along each side of a block. */
export const LITTLE_GRID = 16;

/**
 * The tile entity for one block space (x/y/z are added on save).
 * tiles: [{ name, meta, box: [x0, y0, z0, x1, y1, z1] }], box in sixteenths, 0..16.
 */
export function littleTile(tiles) {
  const out = { id: LITTLE_TILE_ENTITY, tilesCount: int(tiles.length) };
  tiles.forEach((t, i) => {
    const [x0, y0, z0, x1, y1, z1] = t.box;
    out[`t${i}`] = {
      tID: "BlockTileBlock", block: t.name, meta: int(t.meta), bSize: int(1),
      bBox0minX: int(x0), bBox0minY: int(y0), bBox0minZ: int(z0),
      bBox0maxX: int(x1), bBox0maxY: int(y1), bBox0maxZ: int(z1),
      cVecx: int(x0), cVecy: int(y0), cVecz: int(z0),
    };
  });
  return out;
}

/** Whether two boxes (sixteenths) share any volume. */
export function boxesOverlap(a, b) {
  return a[0] < b[3] && b[0] < a[3] && a[1] < b[4] && b[1] < a[4] && a[2] < b[5] && b[2] < a[5];
}

/** Volume of a box in grid cells (16^3 = one block). */
export const boxVolume = b => (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]);

/**
 * Splits a box given in sixteenths from a block space's low corner, which may
 * reach into the neighbouring spaces, into one box per block space:
 * [[dx, dy, dz], [x0, y0, z0, x1, y1, z1]] with each box inside 0..16.
 */
export function splitBox(box) {
  const G = LITTLE_GRID;
  const lo = [0, 1, 2].map(a => Math.floor(box[a] / G));
  const hi = [0, 1, 2].map(a => Math.floor((box[a + 3] - 1) / G));
  const out = [];
  for (let by = lo[1]; by <= hi[1]; by++)
    for (let bz = lo[2]; bz <= hi[2]; bz++)
      for (let bx = lo[0]; bx <= hi[0]; bx++) {
        const d = [bx, by, bz];
        const b = [0, 1, 2].map(a => Math.max(box[a], d[a] * G) - d[a] * G)
          .concat([0, 1, 2].map(a => Math.min(box[a + 3], (d[a] + 1) * G) - d[a] * G));
        out.push([d, b]);
      }
  return out;
}

const SIDE_AXIS = { west: [0, 0], east: [0, 1], bottom: [1, 0], down: [1, 0], top: [1, 1], up: [1, 1], north: [2, 0], south: [2, 1] };

/**
 * A shape's box in one block space, sixteenths.
 *   slab:  half a block against `side` (thickness 8 unless given)
 *   panel: a plate `thickness` thick against `side` (default 2)
 *   post:  a square post `thickness` wide (default 4) along `axis`, centred
 *   cube:  the whole block space
 * @param {string} shape
 * @param {{ side?: string, thickness?: number, axis?: string }} [opts]
 */
export function shapeBox(shape, { side = "bottom", thickness, axis = "y" } = {}) {
  const G = LITTLE_GRID;
  if (shape === "cube") return [0, 0, 0, G, G, G];
  if (shape === "slab" || shape === "panel") {
    const t = thickness ?? (shape === "slab" ? G / 2 : 2);
    const s = SIDE_AXIS[String(side).toLowerCase()];
    if (!s) throw new Error(`side "${side}" is not one of north, south, east, west, top, bottom`);
    const b = [0, 0, 0, G, G, G];
    if (s[1] === 0) b[s[0] + 3] = t; else b[s[0]] = G - t;
    return b;
  }
  if (shape === "post") {
    const t = thickness ?? 4;
    const a = { x: 0, y: 1, z: 2 }[axis];
    if (a === undefined) throw new Error(`axis "${axis}" is not x, y or z`);
    const lo = (G - t) / 2;
    if (!Number.isInteger(lo)) throw new Error(`a post ${t} wide can't be centred on the 16 grid; use an even width`);
    const b = [lo, lo, lo, lo + t, lo + t, lo + t];
    b[a] = 0; b[a + 3] = G;
    return b;
  }
  throw new Error(`shape "${shape}" is not cube, slab, panel or post`);
}

/**
 * A whole block space with one edge rounded off: boxes (sixteenths) for a block
 * whose `edge` (two sides, e.g. "top-north") is a quarter circle of `radius`
 * sixteenths (1..16), stepped on the 16 grid. Steps with the same depth share a box.
 * @param {string} edge
 * @param {number} radius
 */
export function roundedBoxes(edge, radius) {
  const G = LITTLE_GRID;
  if (!Number.isInteger(radius) || radius < 1 || radius > G) throw new Error(`radius ${radius} must be 1..16`);
  const words = String(edge).toLowerCase().split(/[-\s_]+/).filter(Boolean);
  const sides = words.map(w => {
    const s = SIDE_AXIS[w];
    if (!s) throw new Error(`"${w}" in "${edge}" is not a side (north, south, east, west, top, bottom)`);
    return s;
  });
  if (sides.length !== 2 || sides[0][0] === sides[1][0]) throw new Error(`edge "${edge}" must name two sides on different axes`);
  const [[a, ah], [b, bh]] = sides;
  // Range on an axis, `from`..`to` measured inward from the named face.
  const inward = (high, from, to) => (high ? [G - to, G - from] : [from, to]);
  const boxOf = (sa, sb) => {
    const box = [0, 0, 0, G, G, G];
    box[a] = sa[0]; box[a + 3] = sa[1];
    box[b] = sb[0]; box[b + 3] = sb[1];
    return box;
  };
  const out = radius < G ? [boxOf(inward(ah, radius, G), [0, G])] : []; // past the curve: full depth
  // Inside the corner square: column i (depth from face a) is filled from depth j0 of face b.
  let start = 0, prev = -1;
  const depth = i => {
    for (let j = 0; j < radius; j++) if ((i + 0.5 - radius) ** 2 + (j + 0.5 - radius) ** 2 <= radius ** 2) return j;
    return radius;
  };
  for (let i = 0; i <= radius; i++) {
    const j0 = i < radius ? depth(i) : -1;
    if (j0 !== prev) {
      if (prev >= 0 && prev < G) out.push(boxOf(inward(ah, start, i), inward(bh, prev, G)));
      start = i; prev = j0;
    }
  }
  return out;
}
