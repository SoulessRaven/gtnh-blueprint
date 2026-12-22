// LittleTiles: rebuild fixtures/littletiles-sample.schematic (saved in game by
// Schematica, GTNH 2.9.2: stone steps across four block spaces, a stone slab
// piece and two wool pieces) from boxes, and compare tile for tile.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Structure } from "../library/src/core/schematic.js";
import { littleTile, splitBox, shapeBox, roundedBoxes, boxesOverlap, boxVolume, LITTLE_BLOCK } from "../library/src/core/littletiles.js";

let fail = 0;
const check = (label, cond) => { console.log(`${cond ? "OK  " : "FAIL"} ${label}`); if (!cond) fail++; };

const sample = Structure.fromNBT(gunzipSync(readFileSync(new URL("./fixtures/littletiles-sample.schematic", import.meta.url))));
const mine = new Structure(5, 2, 8);
const spaces = new Map();
const piece = (name, meta, at, box) => {
  for (const [d, b] of splitBox(box)) {
    const k = [at[0] + d[0], at[1] + d[1], at[2] + d[2]].join();
    spaces.set(k, [...(spaces.get(k) ?? []), { name, meta, box: b }]);
  }
};
piece("minecraft:stone", 0, [1, 0, 5], [15, 0, 1, 31, 1, 17]);
piece("minecraft:stone", 0, [1, 0, 5], [13, 1, 3, 29, 9, 19]);
piece("minecraft:stone", 0, [2, 0, 3], shapeBox("slab", { side: "bottom" }));
piece("minecraft:wool", 1, [2, 0, 5], [0, 0, 0, 16, 1, 1]);
piece("minecraft:wool", 2, [2, 0, 5], [15, 0, 15, 16, 1, 16]);
for (const [k, tiles] of spaces) {
  const [x, y, z] = k.split(",").map(Number);
  mine.setTile(x, y, z, { name: LITTLE_BLOCK, meta: 0 }, littleTile(tiles));
}
// Other blocks of the sample, placed in game beside the pieces.
for (let x = 0; x < 5; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 8; z++) {
  const b = sample.get(x, y, z);
  if (b.name !== "minecraft:air" && b.name !== LITTLE_BLOCK) mine.set(x, y, z, b);
}

const norm = st => {
  const out = [];
  for (let y = 0; y < st.height; y++) for (let z = 0; z < st.length; z++) for (let x = 0; x < st.width; x++) {
    const b = st.get(x, y, z);
    if (b.name === "minecraft:air") continue;
    const t = st.getTile(x, y, z);
    const tiles = [];
    for (let i = 0; t && i < t.tilesCount.value; i++) {
      const p = t[`t${i}`];
      tiles.push(Object.keys(p).sort().map(k => `${k}=${typeof p[k] === "string" ? p[k] : `${p[k].__tag ?? ""}:${p[k].value}`}`).join(" "));
    }
    out.push(`${x},${y},${z} ${b.name}@${b.meta} ${t?.id ?? ""}\n  ${tiles.sort().join("\n  ")}`);
  }
  return out.join("\n");
};
const encoded = st => Structure.fromNBT(st.toNBT());
check("littletiles: sample reads its blocks past id 4095 (Schematica's Add array)", sample.get(2, 0, 3).name === LITTLE_BLOCK);
check("littletiles: rebuilt from boxes = sample, tile for tile (names, numbers, NBT types)", norm(encoded(mine)) === norm(sample));

// Rounded edges: no overlaps, inside the space, close to a true quarter circle.
for (const [edge, r] of [["top-north", 8], ["bottom-east", 16], ["north-west", 4], ["top-south", 3]]) {
  const bs = roundedBoxes(edge, r);
  let ok = bs.every(b => b.slice(0, 3).every(v => v >= 0) && b.slice(3).every(v => v <= 16) && b[0] < b[3] && b[1] < b[4] && b[2] < b[5]);
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) if (boxesOverlap(bs[i], bs[j])) ok = false;
  const v = bs.reduce((s, b) => s + boxVolume(b), 0), ideal = 4096 - (r * r - Math.PI * r * r / 4) * 16;
  check(`littletiles: rounded ${edge} r${r} valid, volume ${v} ≈ ${Math.round(ideal)}`, ok && Math.abs(v - ideal) / 4096 < 0.02);
}
check("littletiles: a box across spaces splits at the 16 grid",
  JSON.stringify(splitBox([8, 0, 0, 24, 8, 16])) === JSON.stringify([[[0, 0, 0], [8, 0, 0, 16, 8, 16]], [[1, 0, 0], [0, 0, 0, 8, 8, 16]]]));
check("littletiles: shapes", JSON.stringify(shapeBox("panel", { side: "north" })) === "[0,0,0,16,16,2]"
  && JSON.stringify(shapeBox("post", { axis: "x" })) === "[0,6,6,16,10,10]");

if (fail) { console.log(`${fail} failed`); process.exit(1); }
