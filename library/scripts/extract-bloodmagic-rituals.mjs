// Reads every Blood Magic ritual's stone layout out of the mod jar and writes
// src/core/bloodmagic-rituals.json for the ritual builders (src/core/builders.js).
//
// AlchemicalWizardry.initRituals() registers each ritual (key, crystal tier,
// effect class, name); each RitualEffect*.getRitualComponentList() builds its
// stones with plain int code, loops and the RitualEffect helpers
// (addCornerRunes, addParallelRunes, addOffsetRunes). This runs that bytecode,
// as `javap -c` prints it, with a small interpreter, so the layouts are the
// mod's own and not a transcription.
//
// It also copies the six element ritual stone textures (metas 1-6, which the
// block dump never saw: the creative tab lists only meta 0) into
// data/extras-2.9.2, with block-icons-bloodmagic.json and block-names-bloodmagic.json
// that build-catalog.mjs reads.
// RitualStone.getIcon: 1 water, 2 fire, 3 earth, 4 air, 5 dusk, 6 dawn
// ("LightRitualStone"), anything else blank.
//
// usage: node scripts/extract-bloodmagic-rituals.mjs <BloodMagic jar>
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const jar = process.argv[2];
if (!jar) { console.error("usage: node scripts/extract-bloodmagic-rituals.mjs <BloodMagic jar>"); process.exit(1); }
const here = dirname(fileURLToPath(import.meta.url));
const PKG = "WayofTime.alchemicalWizardry";
const javap = cls => execFileSync("javap", ["-p", "-c", "-constants", "-cp", jar, cls], { encoding: "utf8", maxBuffer: 64 << 20 });

/** Body lines of a method whose declaration line matches `decl`. */
function method(dump, decl) {
  const lines = dump.split("\n");
  const i = lines.findIndex(l => /^  \S/.test(l) && decl.test(l));
  if (i < 0) return null;
  const out = [];
  for (let j = i + 1; j < lines.length && lines[j].trim() !== ""; j++) out.push(lines[j]);
  return out.join("\n");
}

const base = javap(`${PKG}.api.rituals.RitualEffect`);
const STONE = { BLANK: 0, WATER: 1, FIRE: 2, EARTH: 3, AIR: 4, DUSK: 5, DAWN: 6 };
const cmp = (k, a, b) => ({ eq: a === b, ne: a !== b, lt: a < b, ge: a >= b, gt: a > b, le: a <= b })[k];

/** Runs a component-list method body; `args` are its locals on entry. Returns the components it adds. */
function run(txt, args = []) {
  const code = [];
  for (const l of txt.split("\n")) {
    const m = /^\s*(\d+): (\w+)\s*(.*)$/.exec(l);
    if (m) code.push({ off: +m[1], op: m[2], arg: m[3] });
  }
  const at = new Map(code.map((c, i) => [c.off, i]));
  const stack = [], locals = [...args], out = [];
  let pc = 0, steps = 0;
  while (pc < code.length) {
    if (++steps > 1e6) throw new Error("runaway loop");
    const { op, arg } = code[pc++];
    const num = () => +/^(-?\d+)/.exec(arg)[1];
    const jump = () => { pc = at.get(+/(\d+)/.exec(arg)[1]); };
    const bin = f => { const b = stack.pop(), a = stack.pop(); stack.push(f(a, b)); };
    let m;
    if (op === "iconst_m1") stack.push(-1);
    else if ((m = /^iconst_(\d)$/.exec(op))) stack.push(+m[1]);
    else if (op === "bipush" || op === "sipush") stack.push(num());
    else if ((m = /^[ia]load(?:_(\d))?$/.exec(op))) stack.push(locals[m[1] ?? num()]);
    else if ((m = /^[ia]store(?:_(\d))?$/.exec(op))) locals[m[1] ?? num()] = stack.pop();
    else if (op === "iinc") { const [v, d] = arg.split(",").map(s => +s.trim()); locals[v] += d; }
    else if (op === "iadd") bin((a, b) => a + b);
    else if (op === "isub") bin((a, b) => a - b);
    else if (op === "imul") bin((a, b) => a * b);
    else if (op === "idiv") bin((a, b) => Math.trunc(a / b));
    else if (op === "irem") bin((a, b) => a % b);
    else if (op === "ineg") stack.push(-stack.pop());
    else if ((m = /^if_icmp(\w+)$/.exec(op))) { const b = stack.pop(), a = stack.pop(); if (cmp(m[1], a, b)) jump(); }
    else if ((m = /^if(eq|ne|lt|ge|gt|le)$/.exec(op))) { if (cmp(m[1], stack.pop(), 0)) jump(); }
    else if (op === "goto") jump();
    else if (op === "new") stack.push(arg.includes("ArrayList") ? { list: [] } : {});
    else if (op === "dup") stack.push(stack[stack.length - 1]);
    else if (op === "pop") stack.pop();
    else if (op === "getstatic" && (m = /RitualComponent\.(\w+):I/.exec(arg))) stack.push(STONE[m[1]]);
    else if (op === "invokespecial" && arg.includes('RitualComponent."<init>":(IIII)V')) { const c = stack.splice(-4); stack.pop(); stack.pop(); stack.push({ comp: c }); }
    else if (op === "invokespecial" && arg.includes('ArrayList."<init>"')) stack.pop();
    else if (/^invoke(virtual|interface)$/.test(op) && /\.add:\(Ljava\/lang\/Object;\)Z/.test(arg)) { const o = stack.pop(); stack.pop(); out.push(o.comp); stack.push(1); }
    else if (op === "invokestatic" && /Math\.abs:\(I\)I/.test(arg)) stack.push(Math.abs(stack.pop()));
    else if (op === "invokevirtual" && (m = /Method (add\w+Runes):\(Ljava\/util\/ArrayList;(I+)\)V/.exec(arg))) {
      const ints = stack.splice(-m[2].length);
      const list = stack.pop();
      stack.pop(); // this
      const body = method(base, new RegExp(`\\b${m[1]}\\(`));
      if (!body) throw new Error(`no helper ${m[1]}`);
      out.push(...run(body, [null, list, ...ints]));
    }
    else if (op === "return" || op === "areturn") break;
    else throw new Error(`unsupported bytecode: ${op} ${arg}`);
  }
  return out;
}

// Registrations, in order.
const init = method(javap(`${PKG}.AlchemicalWizardry`), /\binitRituals\(\)/);
const rituals = [];
let cur = null;
for (const l of init.split("\n")) {
  let m;
  if (!cur && (m = /\/\/ String (AW\S+)$/.exec(l))) { cur = { key: m[1], ints: [], costSeen: false, effect: null, name: null }; continue; }
  if (!cur) continue;
  if (/getstatic.*Field ritualCost/.test(l)) cur.costSeen = true;
  if (!cur.costSeen && (m = /\s(iconst_(\d)|bipush\s+(\d+))$/.exec(l))) cur.ints.push(+(m[2] ?? m[3]));
  if (!cur.effect && (m = /\/\/ class WayofTime\/alchemicalWizardry\/common\/rituals\/(RitualEffect\w+)$/.exec(l))) cur.effect = m[1];
  if (cur.effect && !cur.name && (m = /\/\/ String (.+)$/.exec(l))) cur.name = m[1].replace(/\\'/g, "'");
  if (l.includes("Rituals.registerRitual")) { rituals.push(cur); cur = null; }
}

const out = [];
for (const r of rituals) {
  const body = method(javap(`${PKG}.common.rituals.${r.effect}`), /getRitualComponentList\(\)/);
  const components = run(body);
  // The crystal tier is the int between the key and the cost. Convocation
  // picks 10 (config: creative only) or 2; keep the survival value, 2.
  const crystal = r.ints[r.ints.length - 1];
  const seen = new Set();
  for (const c of components) {
    const k = c.slice(0, 3).join();
    if (seen.has(k)) throw new Error(`${r.key}: two stones at ${k}`);
    seen.add(k);
  }
  out.push({ key: r.key, name: r.name, crystal, ...(r.ints.length > 1 ? { crystalNote: `${r.ints[0]} when the config makes it creative only` } : {}), effect: r.effect, components });
}
const file = join(here, "../src/core/bloodmagic-rituals.json");
writeFileSync(file, JSON.stringify({ source: "BloodMagic jar, AlchemicalWizardry.initRituals + RitualEffect*.getRitualComponentList", rituals: out }));
for (const r of out) console.log(r.key.padEnd(24), `crystal ${r.crystal}`.padEnd(11), String(r.components.length).padStart(4), " ", r.name);
console.log(`${out.length} rituals -> ${file}`);

const extras = join(here, "../../data/extras-2.9.2");
const texDir = join(extras, "textures/alchemicalwizardry");
mkdirSync(texDir, { recursive: true });
const STONE_ICON = ["RitualStone", "WaterRitualStone", "FireRitualStone", "EarthRitualStone", "AirRitualStone", "DuskRitualStone", "LightRitualStone"];
const icons = {};
STONE_ICON.forEach((name, meta) => {
  const png = execFileSync("unzip", ["-p", jar, `assets/alchemicalwizardry/textures/blocks/${name}.png`], { maxBuffer: 1 << 20 });
  if (!png.length) throw new Error(`no texture ${name}`);
  writeFileSync(join(texDir, `${name}.png`), png);
  icons[`AWWayofTime:ritualStone@${meta}`] = Array(6).fill(`alchemicalwizardry:${name}`);
});
writeFileSync(join(extras, "block-icons-bloodmagic.json"), JSON.stringify(icons, null, 1));
// The game names every meta "Ritual Stone"; a plan needs the element.
const ELEMENT = ["", "Water", "Fire", "Earth", "Air", "Dusk", "Dawn"];
const names = {};
ELEMENT.forEach((e, meta) => { if (e) names[`AWWayofTime:ritualStone@${meta}`] = `Ritual Stone (${e})`; });
writeFileSync(join(extras, "block-names-bloodmagic.json"), JSON.stringify(names, null, 1));
console.log(`ritual stone textures -> ${texDir}`);
