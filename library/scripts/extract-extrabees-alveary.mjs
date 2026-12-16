// Cuts block faces for the ExtraBees alveary parts out of their model
// sheets. In game they are drawn from 64x32 cube nets
// (assets/extrabees/textures/tile/alveary/Alveary<Name>.png); as items and
// unformed blocks they report dirt, so neither dump has a real texture.
// Writes the faces to data/extras-2.9.2/textures/extrabees/ and
// block-icons-extrabees.json for scripts/build-catalog.mjs.
//
// Meta order is binnie.extrabees.apiary.machine.AlvearyMachine's:
// Mutator, Frame, RainShield, Lighting, Stimulator, Hatchery, Transmission, Unlighting.
//
// usage: node scripts/extract-extrabees-alveary.mjs <mods/binnie-mods-*.jar>
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

const jar = process.argv[2];
if (!jar) { console.error("usage: node scripts/extract-extrabees-alveary.mjs <binnie-mods jar>"); process.exit(1); }
const here = dirname(fileURLToPath(import.meta.url));
const extras = join(here, "../../data/extras-2.9.2");
const texDir = join(extras, "textures/extrabees");
mkdirSync(texDir, { recursive: true });

const PARTS = ["Mutator", "Frame", "RainShield", "Lighting", "Stimulator", "Hatchery", "Transmission", "Unlighting"];
// Cube net of a 16-pixel box at texture offset 0,0 (ModelRenderer.addBox):
// top row: up at 16, down at 32; bottom row: east 0, north 16, west 32, south 48.
const NET = { down: [32, 0], up: [16, 0], north: [16, 16], south: [48, 16], west: [32, 16], east: [0, 16] };
const SIDES = ["down", "up", "north", "south", "west", "east"];
const icons = {};
PARTS.forEach((part, meta) => {
  const sheet = PNG.sync.read(execFileSync("unzip", ["-p", jar, `assets/extrabees/textures/tile/alveary/Alveary${part}.png`], { maxBuffer: 1 << 20 }));
  const scale = sheet.width / 64; // HD sheets
  const names = SIDES.map(side => {
    const [ox, oy] = NET[side];
    const size = 16 * scale;
    const out = new PNG({ width: size, height: size });
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = ((oy * scale + y) * sheet.width + ox * scale + x) * 4, o = (y * size + x) * 4;
      for (let c = 0; c < 4; c++) out.data[o + c] = sheet.data[i + c];
    }
    const name = `alveary_${part}_${side}`;
    writeFileSync(join(texDir, `${name}.png`), PNG.sync.write(out));
    return `extrabees:${name}`;
  });
  icons[`ExtraBees:alveary@${meta}`] = names;
});
writeFileSync(join(extras, "block-icons-extrabees.json"), JSON.stringify(icons, null, 1));
console.log(`${PARTS.length} alveary parts -> ${texDir}`);
