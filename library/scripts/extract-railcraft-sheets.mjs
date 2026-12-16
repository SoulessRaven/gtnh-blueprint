// Cuts Railcraft's sheet icons into the tiles the dumps could not save.
// Railcraft registers many block faces as "railcraft:<sheet>.<N>": tile N of
// assets/railcraft/textures/blocks/<sheet>.png, cut while the game loads
// (mods.railcraft.client.util.textures.TextureAtlasSheet: column N % columns,
// row N / columns). The dumpers look for a file per icon, so these end up in
// missing-textures.txt and the faces fall back to grey (detectors, anchors,
// loaders, the rock crusher, steam oven, boilers...).
// Reads every data/*/missing-textures.txt, cuts each railcraft tile from its
// sheet in the jar (16-pixel tiles; columns = sheet width / 16) and writes it
// to data/extras-2.9.2/textures/railcraft/<sheet>.<N>.png, where
// scripts/build-catalog.mjs finds it.
//
// usage: node scripts/extract-railcraft-sheets.mjs <mods/Railcraft-*.jar>
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

const jar = process.argv[2];
if (!jar) { console.error("usage: node scripts/extract-railcraft-sheets.mjs <Railcraft jar>"); process.exit(1); }
const here = dirname(fileURLToPath(import.meta.url));
const data = join(here, "../../data");
const texDir = join(data, "extras-2.9.2/textures/railcraft");
mkdirSync(texDir, { recursive: true });

const want = new Map(); // sheet -> Set of tile numbers
for (const d of readdirSync(data)) {
  const f = join(data, d, "missing-textures.txt");
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = /^railcraft:(.+)\.(\d+)$/.exec(line.trim());
    if (!m) continue;
    if (!want.has(m[1])) want.set(m[1], new Set());
    want.get(m[1]).add(Number(m[2]));
  }
}

const TILE = 16;
let cut = 0;
const problems = [];
for (const [sheetName, tiles] of [...want].sort()) {
  let sheet;
  try {
    sheet = PNG.sync.read(execFileSync("unzip", ["-p", jar, `assets/railcraft/textures/blocks/${sheetName}.png`], { maxBuffer: 1 << 22, stdio: ["ignore", "pipe", "ignore"] }));
  } catch {
    problems.push(`${sheetName}: no sheet in the jar`);
    continue;
  }
  const cols = Math.floor(sheet.width / TILE), rows = Math.floor(sheet.height / TILE);
  if (sheet.width % TILE || sheet.height % TILE) problems.push(`${sheetName}: ${sheet.width}x${sheet.height} is not whole 16-pixel tiles`);
  for (const n of [...tiles].sort((a, b) => a - b)) {
    if (n >= cols * rows) { problems.push(`${sheetName}.${n}: past the ${cols}x${rows} sheet`); continue; }
    const ox = (n % cols) * TILE, oy = Math.floor(n / cols) * TILE;
    const out = new PNG({ width: TILE, height: TILE });
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const i = ((oy + y) * sheet.width + ox + x) * 4, o = (y * TILE + x) * 4;
      for (let c = 0; c < 4; c++) out.data[o + c] = sheet.data[i + c];
    }
    writeFileSync(join(texDir, `${sheetName}.${n}.png`), PNG.sync.write(out));
    cut++;
  }
}
console.log(`railcraft: ${cut} tiles from ${want.size} sheets${problems.length ? `; ${problems.length} problem(s):\n  ${problems.join("\n  ")}` : ""}`);
