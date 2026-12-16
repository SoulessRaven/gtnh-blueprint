// Turns a multiblock dump (/blueprintmultiblocks start, unpacked) into the
// library's multiblock data:
//   multiblocks/<key>.json         one file per machine (core/multiblock-codec.js)
//   src/generated/multiblocks.json the index the bundle carries: names,
//                                  variants, sizes
// Every variant is decoded again after encoding and compared with the dump,
// cell for cell; any difference stops the build.
//
// usage: node --max-old-space-size=12000 scripts/build-multiblocks.mjs [dumpDir] [filter]
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { rleEncode, rleDecode, sliceOut, applySlabOp, decodeVariant } from "../src/core/multiblock-codec.js";
import { stripOwner, hasFakeOwner } from "./lib/strip-owner.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const dumpDir = process.argv[2] ?? join(here, "../../data/multiblocks-2.9.2");
const filter = process.argv[3] ?? "";
const outDir = join(here, "../multiblocks");
const indexFile = join(here, "../src/generated/multiblocks.json");
if (!filter) rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// How many earlier variants to try as a base for each variant.
const WINDOW = 6;

const summary = JSON.parse(readFileSync(join(dumpDir, "multiblocks.json"), "utf8"));
const fileOf = key => key.replace(/[^\w.@-]+/g, "_") + ".json";

// ---- reading the dump --------------------------------------------------------

class Palettes {
  constructor() {
    this.blocks = ["air"]; this.hints = [""]; this.tiles = [null];
    this.cells = [[0, 0, 0]];
    this.bi = new Map([["air", 0]]); this.hi = new Map([["", 0]]); this.ti = new Map([["null", 0]]);
    this.ci = new Map([["0,0,0", 0]]);
  }
  block(ref) { return idx(this.blocks, this.bi, ref, ref); }
  hint(h) { return idx(this.hints, this.hi, h, h); }
  tile(t) {
    if (!t) return 0;
    // the dump's fake owner never reaches the files (scripts/lib/strip-owner.mjs)
    if (t.nbt) {
      t = { ...t, nbt: stripOwner(t.nbt) };
      if (hasFakeOwner(t.nbt)) throw new Error("fake owner left in tile data: " + t.nbt.slice(0, 200));
    }
    return idx(this.tiles, this.ti, JSON.stringify(t), t);
  }
  cell(b, h, t) { return idx(this.cells, this.ci, `${b},${h},${t}`, [b, h, t]); }
}
function idx(list, map, key, value) {
  let i = map.get(key);
  if (i === undefined) { i = list.length; list.push(value); map.set(key, i); }
  return i;
}

const parsePos = s => s.split(",").map(Number);

/** The dump's full variant as a cell grid (controller at 0,0,0 filled in). */
function gridOfFull(v, pal, controller) {
  const [w, h, l] = v.size, [ox, oy, oz] = v.origin;
  const n = w * h * l;
  const blockIdx = v.palette.map(p => pal.block(p));
  const blocks = rleDecode(v.blocks.map((x, i) => (i % 2 ? blockIdx[x] : x)), n);
  const hints = new Int32Array(n);
  for (const [dx, dy, dz, hi] of v.hints) {
    hints[((dy - oy) * l + (dz - oz)) * w + (dx - ox)] = pal.hint(v.hintPalette[hi]);
  }
  const tiles = tileMap(v, w, l, ox, oy, oz);
  const ci = (-oy * l - oz) * w - ox;
  if (ci >= 0 && ci < n && blocks[ci] === 0 && controller) {
    blocks[ci] = pal.block(controller.block);
    tiles.set(ci, { ...(controller.nbt ? { nbt: controller.nbt } : {}), ...(controller.gtTexture ? { gt: controller.gtTexture } : {}) });
  }
  return combine(blocks, hints, tiles, pal);
}

function tileMap(v, w, l, ox, oy, oz) {
  const tiles = new Map();
  const at = s => { const [x, y, z] = parsePos(s); return ((y - oy) * l + (z - oz)) * w + (x - ox); };
  for (const [p, nbt] of Object.entries(v.nbt ?? {})) tiles.set(at(p), { nbt });
  for (const [p, gt] of Object.entries(v.gtTextures ?? {})) tiles.set(at(p), { ...(tiles.get(at(p)) ?? {}), gt });
  return tiles;
}

function combine(blocks, hints, tiles, pal) {
  const n = blocks.length;
  const grid = new Int32Array(n);
  const memo = new Map();
  for (let i = 0; i < n; i++) {
    const b = blocks[i], h = hints[i];
    const t = tiles.has(i) ? pal.tile(tiles.get(i)) : 0;
    if (b === 0 && h === 0 && t === 0) continue;
    const k = b * 4194304 + h * 4096 + t;
    let c = t ? undefined : memo.get(k);
    if (c === undefined) { c = pal.cell(b, h, t); if (!t) memo.set(k, c); }
    grid[i] = c;
  }
  return grid;
}

/** A swap variant: the base grid with blocks swapped and its own tile data. */
function gridOfSwap(v, base, pal, controller) {
  const swap = new Map(Object.entries(v.swap).map(([a, b]) => [pal.block(a), pal.block(b)]));
  const [w, , l] = base.size, [ox, oy, oz] = base.origin;
  const n = base.grid.length;
  const ownTiles = v.nbt !== undefined || v.gtTextures !== undefined;
  const tiles = ownTiles ? tileMap({ nbt: v.nbt ?? base.raw.nbt, gtTextures: v.gtTextures ?? base.raw.gtTextures }, w, l, ox, oy, oz) : null;
  const ci = (-oy * l - oz) * w - ox;
  const blocks = new Int32Array(n), hints = new Int32Array(n);
  const tileOf = new Map();
  for (let i = 0; i < n; i++) {
    const c = pal.cells[base.grid[i]];
    blocks[i] = swap.get(c[0]) ?? c[0];
    hints[i] = c[1];
    if (!ownTiles && c[2]) tileOf.set(i, pal.tiles[c[2]]);
  }
  if (ownTiles) {
    for (const [i, t] of tiles) tileOf.set(i, t);
    if (ci >= 0 && ci < n && controller && pal.blocks[blocks[ci]] === controller.block)
      tileOf.set(ci, { ...(controller.nbt ? { nbt: controller.nbt } : {}), ...(controller.gtTexture ? { gt: controller.gtTexture } : {}) });
  }
  return combine(blocks, hints, tileOf, pal);
}

// ---- encoding -----------------------------------------------------------------

/** Count of ints an encoding costs (what we minimise). */
const costOf = e => (e.grid?.length ?? 0) + (e.swap?.length ?? 0) + (e.diff?.length ?? 0)
  + (e.ops ?? []).reduce((s, o) => s + 4 + (Array.isArray(o[3]) ? o[3].length : 0), 0);

function diffOf(a, b) {
  const out = [];
  let last = 0;
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) { out.push(i - last, b[i]); last = i; }
  return out;
}

/** Same box: map each base cell to one target cell, diff the rest. */
function trySwap(ref, tgt) {
  const map = new Map(), votes = new Map();
  for (let i = 0; i < tgt.grid.length; i++) {
    const a = ref.grid[i], b = tgt.grid[i];
    const k = a * 1e7 + b;
    votes.set(k, (votes.get(k) ?? 0) + 1);
  }
  const best = new Map();
  for (const [k, n] of votes) {
    const a = Math.floor(k / 1e7), b = k - a * 1e7;
    const cur = best.get(a);
    if (!cur || n > cur[1]) best.set(a, [b, n]);
  }
  const swap = [];
  for (const [a, [b]] of best) if (a !== b) { swap.push(a, b); map.set(a, b); }
  const pred = map.size ? ref.grid.map(c => map.get(c) ?? c) : ref.grid;
  const diff = diffOf(pred, tgt.grid);
  return { ...(swap.length ? { swap } : {}), ...(diff.length ? { diff } : {}) };
}

/**
 * Per-slice mismatch along `axis` between cur slice i and tgt slice i + shift,
 * over the other axes' overlap with both boxes aligned on the controller.
 */
function sliceMismatch(cur, tgt, axis, shift) {
  const [w, h, l] = cur.size, [tw, th, tl] = tgt.size;
  const off = [0, 1, 2].map(a => a === axis ? shift : cur.origin[a] - tgt.origin[a]);
  const lo = [0, 1, 2].map(a => Math.max(0, -off[a]));
  const hi = [0, 1, 2].map(a => Math.min(cur.size[a], tgt.size[a] - off[a]));
  const mm = new Float64Array(cur.size[axis]);
  void h; void th;
  for (let y = lo[1]; y < hi[1]; y++) for (let z = lo[2]; z < hi[2]; z++) {
    const cr = (y * l + z) * w, tr = ((y + off[1]) * tl + (z + off[2])) * tw + off[0];
    if (axis === 0) {
      for (let x = lo[0]; x < hi[0]; x++) if (cur.grid[cr + x] !== tgt.grid[tr + x]) mm[x]++;
    } else {
      let n = 0;
      for (let x = lo[0]; x < hi[0]; x++) if (cur.grid[cr + x] !== tgt.grid[tr + x]) n++;
      mm[axis === 1 ? y : z] += n;
    }
  }
  // Slices with no partner count as all different.
  const area = cur.grid.length / cur.size[axis];
  for (let i = 0; i < mm.length; i++) if (i < lo[axis] || i >= hi[axis]) mm[i] = area;
  return mm;
}

/** Runs in each target slice along axis, as the cost of storing it. */
function sliceRuns(tgt, axis) {
  const runs = new Float64Array(tgt.size[axis]);
  for (let s = 0; s < tgt.size[axis]; s++) runs[s] = rleEncode(sliceOut(tgt.grid, tgt.size, axis, s, 1)).length;
  return runs;
}

function prefix(a) {
  const p = new Float64Array(a.length + 1);
  for (let i = 0; i < a.length; i++) p[i + 1] = p[i] + a[i];
  return p;
}

/** Grow or shrink cur along axis on one side of the controller to match tgt. */
function sideOp(cur, tgt, axis, side, runs) {
  const n = cur.size[axis], c = -cur.origin[axis];
  const cT = -tgt.origin[axis];
  const t = side < 0 ? cT - c : (tgt.size[axis] - cT) - (n - c);
  if (t === 0) return null;
  const mm0 = prefix(sliceMismatch(cur, tgt, axis, 0));
  const mmS = prefix(sliceMismatch(cur, tgt, axis, t));
  // Positions p that keep the op on its side of the controller.
  const [pLo, pHi] = side < 0
    ? [0, t > 0 ? c : c + t]
    : [c + 1, t > 0 ? n : n + t];
  // Slices compared: side < 0 covers 0..c, side > 0 covers c+1..n-1.
  const [sLo, sHi] = side < 0 ? [0, c + 1] : [c + 1, n];
  let best = null;
  for (let p = pLo; p <= pHi; p++) {
    let resid;
    if (t > 0) resid = (mm0[Math.max(p, sLo)] - mm0[sLo]) + (mmS[sHi] - mmS[Math.min(Math.max(p, sLo), sHi)]);
    else resid = (mm0[Math.max(p, sLo)] - mm0[sLo]) + (mmS[sHi] - mmS[Math.min(Math.max(p - t, sLo), sHi)]);
    if (resid < 0) resid = 0;
    let slab = null, slabCost = 0;
    if (t > 0) {
      const opts = [];
      if (p - t >= 0) opts.push(["r", 2 * (mmS[p] - mmS[p - t])]);
      if (p + t <= n) opts.push(["R", 2 * (mm0[p + t] - mm0[p])]);
      // After the op this axis lines up with the target, so the slab is target slices p..p+t.
      if (runs) {
        let explicit = 0;
        for (let s = p; s < p + t; s++) explicit += runs[s] ?? 0;
        opts.push([null, explicit]);
      }
      if (!opts.length) continue;
      opts.sort((a, b) => a[1] - b[1]);
      [slab, slabCost] = opts[0];
    }
    const cost = 2 * resid + slabCost;
    if (!best || cost < best.cost) best = { cost, p, slab };
  }
  return { t, ...best };
}

function applyOp(cur, axis, p, t, slab, tgt) {
  let s = null, enc = slab;
  if (t > 0) {
    if (slab === "r") s = sliceOut(cur.grid, cur.size, axis, p - t, t);
    else if (slab === "R") s = sliceOut(cur.grid, cur.size, axis, p, t);
    else {
      // Explicit: cut from the target, which lines up with the result on this axis.
      if (!alignedOtherAxes(cur, tgt, axis)) return null;
      s = sliceOut(tgt.grid, tgt.size, axis, p, t);
      enc = rleEncode(s);
    }
  }
  const [grid, size] = applySlabOp(cur.grid, cur.size, axis, p, t, s);
  const origin = cur.origin.slice();
  if (p <= -cur.origin[axis]) origin[axis] -= t;
  return { cur: { grid, size, origin }, op: [axis, p, t, enc] };
}

const alignedOtherAxes = (a, b, axis) => [0, 1, 2].every(i => i === axis || (a.size[i] === b.size[i] && a.origin[i] === b.origin[i]));

/** Slab ops (each axis, each side of the controller), then a diff. */
function trySlabs(ref, tgt) {
  let cur = ref;
  const ops = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const side of [-1, 1]) {
      // An explicit slab is cut from the target, so it needs the other axes to match already.
      const n = cur.size[axis], c = -cur.origin[axis], cT = -tgt.origin[axis];
      if ((side < 0 ? cT - c : (tgt.size[axis] - cT) - (n - c)) === 0) continue;
      const runs = alignedOtherAxes(cur, tgt, axis) ? sliceRuns(tgt, axis) : null;
      const o = sideOp(cur, tgt, axis, side, runs);
      if (!o || o.p === undefined) return null; // no plane on that side can do it
      const r = applyOp(cur, axis, o.p, o.t, o.slab, tgt);
      if (!r) return null;
      cur = r.cur;
      ops.push(r.op);
    }
  }
  if (cur.size.some((s, a) => s !== tgt.size[a]) || cur.origin.some((s, a) => s !== tgt.origin[a])) return null;
  const diff = diffOf(cur.grid, tgt.grid);
  return { ops, ...(diff.length ? { diff } : {}) };
}

function encodeVariant(tgt, earlier) {
  let best = { grid: rleEncode(tgt.grid) };
  let bestCost = costOf(best);
  const vol = tgt.grid.length;
  for (const ref of earlier) {
    if (ref.grid.length * 8 < vol) continue;
    let e;
    if (ref.size.every((s, a) => s === tgt.size[a]) && ref.origin.every((s, a) => s === tgt.origin[a])) e = trySwap(ref, tgt);
    else e = trySlabs(ref, tgt);
    if (!e) continue;
    const c = costOf(e) + 1;
    if (c < bestCost) { best = { from: ref.index, ...e }; bestCost = c; }
  }
  return best;
}

// ---- per machine --------------------------------------------------------------

// Which addon a machine comes from, by its Java package (GregTech's jar holds several).
const ORIGINS = [
  [/^com\.science\.gtnl/, "GTNL (Science Not Leisure)"], [/^gtPlusPlus/, "GT++"], [/^com\.Nxer\.TwistSpaceTechnology/, "Twist Space Technology"],
  [/^tectech/, "TecTech"], [/^bartworks|^bwcrossmod/, "BartWorks"], [/^goodgenerator/, "GoodGenerator"], [/^kubatech/, "KubaTech"],
  [/^gtnhlanth/, "GTNH Lanthanides"], [/^gtnhintergalactic/, "GTNH Intergalactic"], [/^kekztech/, "KekzTech"], [/^ggfab/, "GigaGramFab"],
  [/^com\.sinthoras\.hydroenergy/, "HydroEnergy"], [/^mods\.railcraft/, "Railcraft"], [/^vazkii\.botania/, "Botania"],
  [/^net\.fuzzycraft\.botanichorizons/, "Botanic Horizons"], [/^WayofTime/, "Blood Magic"], [/^gregtech/, "GregTech"],
  [/^com\.recursive_pineapple\.matter_manipulator/, "Matter Manipulator"], [/^com\.cubefury\.vendingmachine/, "Vending Machine"],
  [/^com\.gtnewhorizon\.cropsnh/, "CropsNH"],
];
const originOf = cls => ORIGINS.find(([re]) => re.test(cls ?? ""))?.[1] ?? (cls ?? "").split(".").slice(0, 3).join(".");

function compactSettings(list) {
  // [{stack, channels}] -> ["stack 3-5", "height 4", "coil 2, glass 5"]; runs of
  // plain stack sizes are joined into a range.
  const out = [];
  let run = null;
  const flush = () => { if (run) out.push(run[0] === run[1] ? `stack ${run[0]}` : `stack ${run[0]}-${run[1]}`); run = null; };
  for (const s of list) {
    const ch = Object.entries(s.channels ?? {}).map(([k, v]) => `${k} ${v}`).join(", ");
    if (!ch) {
      if (run && s.stack === run[1] + 1) run[1] = s.stack;
      else { flush(); run = [s.stack, s.stack]; }
      continue;
    }
    flush();
    out.push(s.stack > 1 ? `stack ${s.stack}, ${ch}` : ch);
  }
  flush();
  return out;
}

function buildMachine(entry) {
  const src = join(dumpDir, "multiblocks", entry.key.replace(/[^\w.@-]+/g, "_") + ".json");
  const m = JSON.parse(readFileSync(src, "utf8"));
  const pal = new Palettes();
  const controller = m.controller ?? null;
  // Dump variant id -> our index, and grids kept for later use.
  const lastUse = new Map();
  m.variants.forEach((v, i) => { if (v.base !== undefined) lastUse.set(v.base, i); });
  const kept = new Map(); // dump id -> {grid,size,origin,raw,index}
  const recent = [];
  const variants = [];
  const memo = new Map();
  m.variants.forEach((v, i) => {
    let g;
    if (v.base !== undefined) {
      const base = kept.get(v.base);
      g = { grid: gridOfSwap(v, base, pal, controller), size: base.size, origin: base.origin };
    } else {
      g = { grid: gridOfFull(v, pal, controller), size: v.size, origin: v.origin, raw: { nbt: v.nbt, gtTextures: v.gtTextures } };
    }
    g.index = variants.length;
    const candidates = recent.slice();
    if (v.base !== undefined) candidates.unshift(kept.get(v.base));
    const enc = encodeVariant(g, candidates);
    let count = 0;
    for (const c of g.grid) if (c && pal.cells[c][0]) count++;
    variants.push({
      size: g.size, origin: g.origin, count,
      ...(v.fromHologram ? { holo: true } : {}),
      settings: compactSettings(v.settings),
      ...enc,
    });
    if (v.base === undefined && lastUse.has(v.id)) kept.set(v.id, g);
    for (const [id, last] of lastUse) if (last <= i) kept.delete(id);
    recent.unshift(g);
    if (recent.length > WINDOW) recent.pop();
    // Verify as we go, keeping decoded grids only for variants still usable as a base.
    const d = decodeVariant({ variants }, g.index, memo);
    if (d.grid.length !== g.grid.length || d.grid.some((c, k) => c !== g.grid[k]))
      throw new Error(`${entry.key} variant ${g.index}: decode differs from the dump`);
    const live = new Set([...recent.map(r => r.index), ...[...kept.values()].map(r => r.index)]);
    for (const k of memo.keys()) if (!live.has(k)) memo.delete(k);
  });
  const out = {
    format: "gtnh-multiblock/1",
    key: m.key, display: m.display.replace(/\u00a7./g, ""), mod: m.source, class: m.class,
    tooltip: m.tooltip ?? [], description: controller?.structureDescription ?? [],
    controller: controller ? { block: controller.block, facing: controller.facing } : null,
    channels: m.channels ?? [], truncated: !!m.truncated, errors: m.errors ?? [],
    blocks: pal.blocks, hints: pal.hints, tiles: pal.tiles, cells: pal.cells,
    variants,
  };
  return out;
}

// ---- main ---------------------------------------------------------------------

const index = [];
let totalBytes = 0;
const t0 = Date.now();
for (const entry of summary) {
  if (filter && !entry.key.includes(filter) && !entry.display.toLowerCase().includes(filter.toLowerCase())) continue;
  const t = Date.now();
  let m;
  try {
    m = buildMachine(entry);
  } catch (e) {
    console.error(`FAILED ${entry.key} ${entry.display}: ${e.stack}`);
    process.exitCode = 1;
    continue;
  }
  const text = JSON.stringify(m);
  writeFileSync(join(outDir, fileOf(m.key)), text);
  totalBytes += text.length;
  index.push({
    key: m.key, display: m.display.replace(/\u00a7./g, ""), mod: m.mod, from: originOf(m.class), file: fileOf(m.key), channels: m.channels,
    ...(m.truncated ? { truncated: true } : {}),
    ...(m.errors.length ? { errors: m.errors.length } : {}),
    variants: m.variants.map(v => [v.size, v.count, v.settings, ...(v.holo ? [1] : [])]),
  });
  const secs = (Date.now() - t) / 1000;
  if (secs > 5 || text.length > 2e6) console.log(`${m.key} ${m.display}: ${m.variants.length} variants, ${(text.length / 1e6).toFixed(2)} MB, ${secs.toFixed(1)}s`);
}
if (!filter) writeFileSync(indexFile, JSON.stringify(index));
console.log(`${index.length} machines, ${(totalBytes / 1e6).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
