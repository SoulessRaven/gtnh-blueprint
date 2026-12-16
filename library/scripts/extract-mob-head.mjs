// Block faces for the mob head (minecraft:skull@1, the skull standing on the
// floor, used by the Witchery altar). Minecraft draws skulls with a model
// (TileEntitySkullRenderer, ModelSkeletonHead: an 8x8x8 box at texture 0,0 of
// the 64x32 skeleton texture), so the dumps saw no block texture. Cuts the
// box's six faces from the cube net (ModelBox: up at 8,0, down at 16,0;
// -x at 0,8, front at 8,8, +x at 16,8, back at 24,8), doubled to 16 pixels,
// and turns them the way catalog blocks are stored: the face on the south
// side, like an item form's front. Writes data/extras-2.9.2/textures/
// minecraft/skull_skeleton_<side>.png and block-icons-mobhead.json.
//
// usage: node scripts/extract-mob-head.mjs <minecraft-1.7.10-client.jar>
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

const jar = process.argv[2];
if (!jar) { console.error("usage: node scripts/extract-mob-head.mjs <minecraft client jar>"); process.exit(1); }
const here = dirname(fileURLToPath(import.meta.url));
const extras = join(here, "../../data/extras-2.9.2");
const texDir = join(extras, "textures/minecraft");
mkdirSync(texDir, { recursive: true });

const sheet = PNG.sync.read(execFileSync("unzip", ["-p", jar, "assets/minecraft/textures/entity/skeleton/skeleton.png"], { maxBuffer: 1 << 20 }));
const scale = sheet.width / 64;
// Net position of each world side once the head faces south (the renderer
// mirrors x, and the face is the model's -z side).
const NET = { down: [16, 0], up: [8, 0], north: [24, 8], south: [8, 8], west: [0, 8], east: [16, 8] };
const SIDES = ["down", "up", "north", "south", "west", "east"];
const names = SIDES.map(side => {
  const [ox, oy] = NET[side];
  const out = new PNG({ width: 16, height: 16 });
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const sx = Math.floor((ox + x / 2) * scale), sy = Math.floor((oy + y / 2) * scale);
    const i = (sy * sheet.width + sx) * 4, o = (y * 16 + x) * 4;
    for (let c = 0; c < 4; c++) out.data[o + c] = sheet.data[i + c];
  }
  const name = `skull_skeleton_${side}`;
  writeFileSync(join(texDir, `${name}.png`), PNG.sync.write(out));
  return `minecraft:${name}`;
});
writeFileSync(join(extras, "block-icons-mobhead.json"), JSON.stringify({ "minecraft:skull@1": names }, null, 1));
console.log(`mob head faces -> ${texDir}`);
