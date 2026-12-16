// Moves the big data out of the design-system artifact's bundle.js into
// library scripts, components/lib/gtnh-data-<set>-<n>.js, so a code change
// re-sends ~1 MB instead of ~13 MB, and a data change re-sends only the data
// set that changed. Run after .ds-sync/artifact-layout.mjs:
//
//   node scripts/split-artifact-data.mjs ds-bundle
//
// The design-system format loads every library listed in the index's
// "libraries" (in order, classic scripts, at most 2 MB each) before
// bundle.js, for previews; pages and design canvases load what README.md's
// "Consuming" section lists, so this rewrites that section too.
//
// Each data line of the bundle is `  var <set>_default = <literal>;`. The
// literal is checked to be pure data (no code), converted to a value, and
// written out as JSON statements that rebuild it on window.GtnhBlueprintData;
// the bundle line then reads it back from there. The output is checked by
// running the scripts in a sandbox and comparing each set with the original.
// Same data in, same bytes out, so unchanged sets publish nothing.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import vm from "node:vm";
import { isDeepStrictEqual } from "node:util";

const here = dirname(fileURLToPath(import.meta.url));
const ts = createRequire(import.meta.url)(join(here, "../node_modules/typescript"));
const out = process.argv[2] ?? join(here, "../ds-bundle");
const project = join(out, ".artifact/project");
const LIMIT = 1_950_000; // a library file's cap is 2 MB; leave room
const BIG = 300_000; // data lines longer than this move out
// Statements are grouped a little under LIMIT, so the short set-up lines a
// file starts with (`D["catalog"] = {}` ...) fit beside the first big group
// instead of filling a file of their own.
const GROUP = LIMIT - 10_000;
const GLOBAL = "GtnhBlueprintData";
const fail = msg => { console.error("split-artifact-data: " + msg); process.exit(1); };

// --- a JS literal to a value, refusing anything that is not plain data
function literal(text) {
  const src = ts.createSourceFile("x.js", text, ts.ScriptTarget.ES2022, true);
  const K = ts.SyntaxKind;
  const conv = n => {
    switch (n.kind) {
      case K.ObjectLiteralExpression: {
        const o = {};
        for (const p of n.properties) {
          if (p.kind !== K.PropertyAssignment) throw new Error("not data: " + K[p.kind]);
          const k = p.name.kind === K.ComputedPropertyName ? conv(p.name.expression) : p.name.text;
          o[k] = conv(p.initializer);
        }
        return o;
      }
      case K.ArrayLiteralExpression: return n.elements.map(conv);
      case K.StringLiteral: case K.NoSubstitutionTemplateLiteral: return n.text;
      case K.NumericLiteral: return Number(n.text);
      case K.TrueKeyword: return true;
      case K.FalseKeyword: return false;
      case K.NullKeyword: return null;
      case K.PrefixUnaryExpression:
        if (n.operator === K.MinusToken && n.operand.kind === K.NumericLiteral) return -Number(n.operand.text);
        throw new Error("not data: unary");
      default: throw new Error("not data: " + K[n.kind]);
    }
  };
  if (src.statements.length !== 1) throw new Error("more than one statement");
  const decl = src.statements[0].declarationList?.declarations?.[0];
  if (!decl || src.statements[0].declarationList.declarations.length !== 1) throw new Error("not one var");
  return { name: decl.name.text, value: conv(decl.initializer) };
}

// --- a value to statements of at most LIMIT bytes that rebuild it at `at`
const json = v => JSON.stringify(v).replace(/</g, "\\u003c");
function statements(value, at, list) {
  const whole = json(value);
  if (whole.length + at.length + 4 <= GROUP) { list.push(`${at} = ${whole};`); return; }
  if (typeof value === "string") {
    list.push(`${at} = "";`);
    const step = LIMIT - at.length - 100; // a string's pieces each fill a file: no set-up lines to make room for
    for (let i = 0; i < value.length; i += step) list.push(`${at} += ${json(value.slice(i, i + step))};`);
    return;
  }
  if (Array.isArray(value)) {
    list.push(`${at} = [];`);
    let group = [], size = 0;
    const flush = () => { if (group.length) list.push(`[${group.join(",")}].forEach(function (x) { ${at}.push(x); });`); group = []; size = 0; };
    value.forEach((item, i) => {
      const s = json(item);
      if (s.length + at.length + 60 > GROUP) { flush(); list.push(`${at}.push(null);`); statements(item, `${at}[${i}]`, list); return; }
      if (size + s.length + at.length + 60 > GROUP) flush();
      group.push(s); size += s.length + 1;
    });
    flush();
    return;
  }
  if (value && typeof value === "object") {
    list.push(`${at} = {};`);
    let group = [], size = 0;
    const flush = () => { if (group.length) list.push(`Object.assign(${at}, {${group.join(",")}});`); group = []; size = 0; };
    for (const [k, v] of Object.entries(value)) {
      const s = `${json(k)}:${json(v)}`;
      if (s.length + at.length + 40 > GROUP) { flush(); statements(v, `${at}[${json(k)}]`, list); continue; }
      if (size + s.length + at.length + 40 > GROUP) flush();
      group.push(s); size += s.length + 1;
    }
    flush();
    return;
  }
  throw new Error("cannot split " + typeof value);
}

// --- read the bundle and find the data lines
const bundlePath = join(project, "components/bundle.js");
const lines = readFileSync(bundlePath, "utf8").split("\n");
const sets = [];
lines.forEach((line, i) => {
  const m = /^  var ([A-Za-z_$][\w$]*)_default = /.exec(line);
  if (!m || line.length < BIG) return;
  let lit;
  try { lit = literal(line); } catch (e) { fail(`line ${i + 1} (${m[1]}) is not plain data: ${e.message}`); }
  sets.push({ line: i, set: m[1].replace(/_/g, "-"), key: m[1], name: lit.name, value: lit.value });
});
if (!sets.length) fail("no data lines found: was the bundle already split?");

// --- write the library files
const libDir = join(project, "components/lib");
mkdirSync(libDir, { recursive: true });
for (const f of readdirSync(libDir)) if (/^gtnh-data-/.test(f)) rmSync(join(libDir, f));
const libraries = [];
for (const s of sets) {
  const list = [];
  statements(s.value, `D[${json(s.key)}]`, list);
  list.push(`D[${json("ok:" + s.key)}] = true;`);
  const files = [];
  let cur = [];
  let size = 0;
  for (const st of list) {
    if (st.length > LIMIT) fail(`a statement of ${s.set} is ${st.length} bytes`);
    if (size + st.length + 1 > LIMIT && cur.length) { files.push(cur); cur = []; size = 0; }
    cur.push(st); size += st.length + 1;
  }
  files.push(cur);
  files.forEach((body, n) => {
    const file = `components/lib/gtnh-data-${s.set}-${n + 1}.js`;
    const text = `/* gtnh-blueprint data: ${s.set}, part ${n + 1} of ${files.length}. Generated by scripts/split-artifact-data.mjs; load before components/bundle.js. */\n` +
      `(function (D) {\n${body.join("\n")}\n})(window.${GLOBAL} = window.${GLOBAL} || {});\n`;
    if (/<\/script|<!--/i.test(text)) fail(`${file} holds </script or <!--`);
    if (Buffer.byteLength(text) > 2_000_000) fail(`${file} is over 2 MB`);
    writeFileSync(join(project, file), text);
    libraries.push({ name: `gtnh-data-${s.set}-${n + 1}`, version: "2.9.2", global: GLOBAL, file, bytes: Buffer.byteLength(text) });
  });
  s.files = files.length;
}

// --- check: run the libraries in a sandbox and compare every set
const sandbox = { window: {} };
vm.createContext(sandbox);
for (const l of libraries) vm.runInContext(readFileSync(join(project, l.file), "utf8"), sandbox, { filename: l.file });
for (const s of sets) {
  const got = sandbox.window[GLOBAL][s.key];
  if (!sandbox.window[GLOBAL]["ok:" + s.key]) fail(`${s.set} did not finish loading`);
  if (!isDeepStrictEqual(JSON.parse(JSON.stringify(got)), s.value)) fail(`${s.set} rebuilt from the libraries differs from the bundle's`);
}

// --- rewrite the bundle's data lines to read the data back
const keys = sets.map(s => s.key);
const guard = `  var gtnhData = window.${GLOBAL} || {}, gtnhMissing = ${json(keys)}.filter(function (k) { return !gtnhData["ok:" + k]; });\n` +
  `  if (gtnhMissing.length) throw new Error("gtnh-blueprint: its data scripts (components/lib/gtnh-data-*.js) must load before components/bundle.js; missing: " + gtnhMissing.join(", "));`;
for (const s of sets) lines[s.line] = `  var ${s.name} = gtnhData[${json(s.key)}];`;
lines[sets[0].line] = guard + "\n" + lines[sets[0].line];
writeFileSync(bundlePath, lines.join("\n"));

// --- README: the Consuming section names the data scripts
const readmePath = join(project, "README.md");
let readme = readFileSync(readmePath, "utf8");
const names = libraries.map(l => "`" + l.file + "`");
const listed = names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
const swap = (re, to, what) => { if (!re.test(readme)) fail("README: cannot find " + what); readme = readme.replace(re, to); };
swap(/(`components\/bundle\.js` defines `window\.GtnhBlueprint` \(\d+ components\)\.)/,
  `$1 Its block data and textures are in ${libraries.length} data scripts that must load before it, in this order: ${listed}. They set \`window.${GLOBAL}\`; without them the bundle stops with an error naming them.`,
  "the bundle sentence");
swap(/(`https:\/\/cdn\.jsdelivr\.net\/npm\/react-dom@[\d.]+\/umd\/react-dom\.production\.min\.js`) and `components\/bundle\.js`\./,
  `$1, the ${libraries.length} data scripts in the order above, and \`components/bundle.js\`.`,
  "the Any page load order");
swap(/copy `components\/bundle\.js` and `components\/index\.d\.ts` in full, each to the same path under the canvas's `project\/ds\/<folder>\/`\./,
  `copy the ${libraries.length} data scripts above, \`components/bundle.js\` and \`components/index.d.ts\` in full, each to the same path under the canvas's \`project/ds/<folder>/\`, and load the data scripts, in the order above, before \`components/bundle.js\`.`,
  "the Design canvas copy list");
writeFileSync(readmePath, readme);

// --- the index's libraries, and a record for the publish step
const indexPath = join(project, "design-system.json");
const index = JSON.parse(readFileSync(indexPath, "utf8"));
index.libraries = [...(index.libraries ?? []).filter(l => !String(l.name).startsWith("gtnh-data-")), ...libraries.map(({ bytes, ...l }) => l)];
writeFileSync(indexPath, JSON.stringify(index, null, 2) + "\n");
writeFileSync(join(out, ".artifact/data-libraries.json"), JSON.stringify(libraries, null, 2) + "\n");

const bundleBytes = Buffer.byteLength(lines.join("\n"));
console.log(`split ${sets.length} data sets into ${libraries.length} scripts:`);
for (const l of libraries) console.log(`  ${l.file}  ${(l.bytes / 1e6).toFixed(2)} MB`);
console.log(`bundle.js now ${(bundleBytes / 1e6).toFixed(2)} MB; checked: every set rebuilds equal to the original`);
