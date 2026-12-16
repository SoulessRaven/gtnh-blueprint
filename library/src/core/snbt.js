// Reads tile entity NBT as Minecraft 1.7.10 prints it (NBTTagCompound.toString)
// into the tagged values core/nbt.js writes. That text is not fully
// reversible, and this parser fills the gaps:
//   byte arrays print as "[6 bytes]": read back as that many zero bytes;
//   strings are not escaped: a string ends at the first `"` followed by , } or ];
//   lists print as [0:a,1:b]: the index prefixes are skipped;
//   a list of plain numbers with no index prefixes is an int array.
import { byte, short, int, long, float, double, byteArray, intArray, list, TAG } from "./nbt.js";

export function parseSnbt(text) {
  let i = 0;
  const s = text;
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const fail = msg => { throw new Error(`SNBT: ${msg} at ${i} in ${s.slice(Math.max(0, i - 20), i + 20)}`); };

  function value() {
    ws();
    const c = s[i];
    if (c === "{") return compound();
    if (c === "[") return bracket();
    if (c === '"') return string();
    return scalar();
  }

  function compound() {
    i++;
    const out = {};
    for (;;) {
      ws();
      if (s[i] === "}") { i++; return out; }
      if (s[i] === ",") { i++; continue; }
      let key;
      if (s[i] === '"') key = string(true);
      else {
        const st = i;
        while (i < s.length && s[i] !== ":") i++;
        key = s.slice(st, i).trim();
      }
      if (s[i] !== ":") fail("expected :");
      i++;
      out[key] = value();
    }
  }

  // A quoted key ("def:6", AE2's cable bus: the name holds a colon) ends at a quote before ":".
  function string(key = false) {
    i++;
    const st = i;
    for (;;) {
      const q = s.indexOf('"', i);
      if (q < 0) fail("unterminated string");
      let j = q + 1;
      while (j < s.length && /\s/.test(s[j])) j++;
      if (key ? s[j] === ":" : j >= s.length || s[j] === "," || s[j] === "}" || s[j] === "]") { i = j; if (!key) i = q + 1; return s.slice(st, q); }
      i = q + 1;
    }
  }

  function bracket() {
    const m = /^\[(\d+) bytes\]/.exec(s.slice(i, i + 24));
    if (m) { i += m[0].length; return byteArray(new Uint8Array(Number(m[1]))); }
    i++;
    const items = [];
    let indexed = false;
    for (;;) {
      ws();
      if (s[i] === "]") { i++; break; }
      if (s[i] === ",") { i++; continue; }
      const im = /^(\d+):/.exec(s.slice(i, i + 12));
      if (im) { indexed = true; i += im[0].length; }
      items.push(value());
    }
    if (!items.length) return list(TAG.End, []);
    if (!indexed && items.every(v => v && v.__tag === TAG.Int)) return intArray(items.map(v => v.value));
    const t = typeOfValue(items[0]);
    return list(t, items.map(v => (v && typeof v === "object" && "__tag" in v && v.__tag !== TAG.List ? v.value : v)));
  }

  function scalar() {
    const st = i;
    while (i < s.length && !",}]".includes(s[i])) i++;
    const raw = s.slice(st, i).trim();
    const m = /^(-?[\d.eE+-]+)([bBsSlLfFdD]?)$/.exec(raw);
    if (!m) return raw; // a bare word: keep it as a string
    const [, num, suf] = m;
    switch (suf.toLowerCase()) {
      case "b": return byte(Number(num));
      case "s": return short(Number(num));
      case "l": return long(BigInt(num));
      case "f": return float(Number(num));
      case "d": return double(Number(num));
      default: return num.includes(".") || /e/i.test(num) ? double(Number(num)) : int(Number(num));
    }
  }

  const out = value();
  return out;
}

function typeOfValue(v) {
  if (v && typeof v === "object" && "__tag" in v) return v.__tag;
  if (typeof v === "string") return TAG.String;
  return TAG.Compound;
}

/**
 * The top-level entries of a compound as printed, [key, value text][], or
 * null when the text is not a compound. Values are left as text, so a
 * compound can be edited and printed again without parsing its values.
 */
export function topLevelEntries(text) {
  const s = text.trim();
  if (s[0] !== "{" || s[s.length - 1] !== "}") return null;
  const out = [];
  let depth = 0, start = 1, inStr = false;
  for (let i = 1; i < s.length; i++) {
    const c = s[i];
    // Strings are not escaped: one ends at a `"` followed by , } or ].
    if (inStr) { if (c === '"' && /[,}\]]/.test(s[i + 1] ?? "")) inStr = false; continue; }
    if (c === '"') { inStr = true; continue; }
    if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && depth > 0) depth--;
    else if ((c === "," && depth === 0) || i === s.length - 1) {
      const kv = s.slice(start, i);
      if (kv.trim()) { const j = kv.indexOf(":"); out.push([kv.slice(0, j), kv.slice(j + 1)]); }
      start = i + 1;
    }
  }
  return out;
}

/** `text` with these top-level entries set (replaced in place, or added). */
export function withTopLevel(text, values) {
  const entries = topLevelEntries(text);
  if (!entries) return text;
  const left = new Map(Object.entries(values));
  const out = entries.map(([k, v]) => { if (left.has(k)) { const nv = left.get(k); left.delete(k); return [k, nv]; } return [k, v]; });
  for (const [k, v] of left) out.push([k, v]);
  return `{${out.map(([k, v]) => `${k}:${v}`).join(",")}}`;
}
