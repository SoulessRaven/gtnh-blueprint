// Multiblock data format (gtnh-multiblock/1), shared by the Node build
// script and the browser. One file per machine; each variant's block grid is
// stored in full only when nothing earlier in the file is a cheaper base.
//
// A grid is an Int32Array of cell ids over the variant's bounding box, in
// y, z, x order (index = (y * l + z) * w + x). Cell 0 is empty; every other
// cell id indexes `cells`, whose entries are [block, hint, tile]: indexes into
// `blocks` (0 = air), `hints` (0 = none) and `tiles` (0 = none).
//
// Variant encodings:
//   grid: [count, cell, count, cell, ...]          run-length, the whole box
//   from: i                                        start from variant i's grid
//     swap: [cellA, cellB, ...]                   replace every cellA by cellB
//     ops:  [[axis, p, t, slab], ...]             axis 0 x, 1 y, 2 z.
//            t > 0 inserts t slices before slice p; slab is "r" (copy the t
//            slices before p), "R" (copy the t slices from p on) or a
//            run-length list over the inserted slab in y, z, x order.
//            t < 0 deletes the -t slices from p on.
//     diff: [gap, cell, gap, cell, ...]           then set single cells; the
//            first index is gap, each next one is the previous index + gap
// Each variant also has `origin`: the box's low corner relative to the
// controller, and `size`: [w, h, l].

export function rleDecode(runs, n) {
  const out = new Int32Array(n);
  let i = 0;
  for (let r = 0; r < runs.length; r += 2) {
    const count = runs[r], v = runs[r + 1];
    if (v !== 0) out.fill(v, i, i + count);
    i += count;
  }
  if (i !== n) throw new Error(`run-length covers ${i} cells, box has ${n}`);
  return out;
}

export function rleEncode(arr) {
  const out = [];
  let last = arr.length ? arr[0] : 0, run = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v === last) run++;
    else { out.push(run, last); last = v; run = 1; }
  }
  if (run) out.push(run, last);
  return out;
}

// Dimensions are [w, h, l]; axis 0 = x, 1 = y, 2 = z.

/** Copy slices [from, from+count) along `axis` of grid g (dims d) into a new slab grid. */
export function sliceOut(g, d, axis, from, count) {
  const sd = d.slice();
  sd[axis] = count;
  const [w, , l] = d, [sw, sh, sl] = sd;
  const out = new Int32Array(sw * sh * sl);
  for (let y = 0; y < sh; y++) for (let z = 0; z < sl; z++) {
    const sy = axis === 1 ? y + from : y, sz = axis === 2 ? z + from : z;
    const src = (sy * l + sz) * w + (axis === 0 ? from : 0);
    out.set(g.subarray(src, src + sw), (y * sl + z) * sw);
  }
  return out;
}

/** Insert (t > 0, slab given) or delete (t < 0) slices at p along axis. Returns [grid, dims]. */
export function applySlabOp(g, d, axis, p, t, slab) {
  const nd = d.slice();
  nd[axis] += t;
  const [w, , l] = d, [nw, nh, nl] = nd;
  const out = new Int32Array(nw * nh * nl);
  const sd = d.slice();
  sd[axis] = Math.abs(t);
  const [sw, , sl] = sd;
  for (let y = 0; y < nh; y++) for (let z = 0; z < nl; z++) {
    const dst = (y * nl + z) * nw;
    if (axis === 0) {
      const src = (y * l + z) * w;
      if (t > 0) {
        out.set(g.subarray(src, src + p), dst);
        const ss = (y * sl + z) * sw;
        out.set(slab.subarray(ss, ss + t), dst + p);
        out.set(g.subarray(src + p, src + w), dst + p + t);
      } else {
        out.set(g.subarray(src, src + p), dst);
        out.set(g.subarray(src + p - t, src + w), dst + p);
      }
      continue;
    }
    const a = axis === 1 ? y : z;
    if (t > 0 && a >= p && a < p + t) {
      const sy = axis === 1 ? y - p : y, sz = axis === 2 ? z - p : z;
      const ss = (sy * sl + sz) * sw;
      out.set(slab.subarray(ss, ss + sw), dst);
    } else {
      const shift = a >= p ? t : 0;
      const sy = axis === 1 ? y - shift : y, sz = axis === 2 ? z - shift : z;
      const src = (sy * l + sz) * w;
      out.set(g.subarray(src, src + w), dst);
    }
  }
  return [out, nd];
}

/** Resolve an op's slab to a grid (for t > 0). */
export function slabFor(g, d, axis, p, t, slab) {
  if (slab === "r") return sliceOut(g, d, axis, p - t, t);
  if (slab === "R") return sliceOut(g, d, axis, p, t);
  const sd = d.slice();
  sd[axis] = t;
  return rleDecode(slab, sd[0] * sd[1] * sd[2]);
}

/**
 * Decode variant `index` of machine file `m` to { grid, size, origin }.
 * `memo` (a Map) keeps decoded grids so a chain of variants decodes once.
 */
export function decodeVariant(m, index, memo = new Map()) {
  const hit = memo.get(index);
  if (hit) return hit;
  const v = m.variants[index];
  let grid, size;
  if (v.grid) {
    grid = rleDecode(v.grid, v.size[0] * v.size[1] * v.size[2]);
    size = v.size.slice();
  } else {
    const base = decodeVariant(m, v.from, memo);
    grid = base.grid;
    size = base.size.slice();
    if (v.swap) {
      const map = new Map();
      for (let i = 0; i < v.swap.length; i += 2) map.set(v.swap[i], v.swap[i + 1]);
      grid = grid.map(c => map.get(c) ?? c);
    }
    for (const [axis, p, t, slab] of v.ops ?? []) {
      const s = t > 0 ? slabFor(grid, size, axis, p, t, slab) : null;
      [grid, size] = applySlabOp(grid, size, axis, p, t, s);
    }
    if (v.diff) {
      if (grid === base.grid) grid = grid.slice();
      let i = 0;
      for (let k = 0; k < v.diff.length; k += 2) {
        i += v.diff[k];
        grid[i] = v.diff[k + 1];
      }
    }
    if (size.some((s, a) => s !== v.size[a])) throw new Error(`variant ${index}: decoded ${size} but expected ${v.size}`);
  }
  const out = { grid, size, origin: v.origin };
  memo.set(index, out);
  return out;
}
