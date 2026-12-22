// Block faces for the vanilla chests (minecraft:chest, trapped_chest,
// ender_chest). Minecraft draws them with a model (TileEntityChestRenderer,
// ModelChest on the 64x64 entity/chest/*.png), so their block texture is a
// placeholder: planks for the chest and trapped chest, obsidian for the ender
// chest. This cuts the model's faces from the texture and paints them where
// the chest sits in its block space (x and z 1..15, y 0..14), so the box the
// catalog already gives it (0.063..0.938, height 0.875) shows the real chest:
//   lid    14x5x14 at texture 0,0:  world y 9..14
//   base   14x10x14 at texture 0,19: world y 0..10 (the lid covers its top row)
//   latch  2x4x1 at texture 0,0:    world x 7..9, y 7..11, on the front
// ModelBox's net for a box w x h x d at u,v: top u+d,v (w x d); bottom
// u+d+w,v; sides on row v+d: -x at u, front (-z) at u+d, +x at u+d+w, back at
// u+2d+w. The renderer turns the model so the front faces the chest's facing
// (meta 2 north, 3 south, 4 west, 5 east). Double chests aren't drawn joined.
// Writes data/extras-2.9.2/textures/minecraft/chest_<kind>_<part>.png and
// block-icons-chests.json (each placed block's six faces: down, up, north,
// south, west, east).
//
// usage: node scripts/extract-chests.mjs <minecraft-1.7.10-client.jar>
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

const jar = process.argv[2];
if (!jar) { console.error("usage: node scripts/extract-chests.mjs <minecraft client jar>"); process.exit(1); }
const here = dirname(fileURLToPath(import.meta.url));
const extras = join(here, "../../data/extras-2.9.2");
const texDir = join(extras, "textures/minecraft");
mkdirSync(texDir, { recursive: true });

const KINDS = { normal: "minecraft:chest", trapped: "minecraft:trapped_chest", ender: "minecraft:ender_chest" };
const LID = { u: 0, v: 0, w: 14, h: 5, d: 14 };
const BASE = { u: 0, v: 19, w: 14, h: 10, d: 14 };

/** Copies a w x h rectangle of the sheet (in 64x64 texels) to x, y of a 16x16 face. */
function blit(sheet, out, sx, sy, w, h, dx, dy) {
  const s = sheet.width / 64;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (Math.floor((sy + y + 0.5) * s) * sheet.width + Math.floor((sx + x + 0.5) * s)) * 4;
    const o = ((dy + y) * 16 + dx + x) * 4;
    for (let c = 0; c < 4; c++) out.data[o + c] = sheet.data[i + c];
  }
}
const blank = () => { const p = new PNG({ width: 16, height: 16 }); p.data.fill(0); return p; };

/** One side of the chest as seen from outside: the lid strip over the base strip, column 0 at the viewer's left. */
function side(sheet, column, latch) {
  const out = blank();
  blit(sheet, out, LID.u + column, LID.v + LID.d, 14, LID.h, 1, 2); // world y 14..9: face rows 2..6
  blit(sheet, out, BASE.u + column, BASE.v + BASE.d + 1, 14, BASE.h - 1, 1, 7); // y 9..0: rows 7..15
  if (latch) blit(sheet, out, 1, 1, 2, 4, 7, 5); // y 11..7: rows 5..8
  return out;
}
function cap(sheet, box, column) {
  const out = blank();
  blit(sheet, out, box.u + column, box.v, 14, 14, 1, 1);
  return out;
}

const icons = {};
for (const [kind, block] of Object.entries(KINDS)) {
  const sheet = PNG.sync.read(execFileSync("unzip", ["-p", jar, `assets/minecraft/textures/entity/chest/${kind}.png`], { maxBuffer: 1 << 20 }));
  const parts = {
    top: cap(sheet, LID, LID.d),
    bottom: cap(sheet, BASE, BASE.d + BASE.w),
    front: side(sheet, LID.d, true),
    back: side(sheet, 2 * LID.d + LID.w, false),
    right: side(sheet, LID.d + LID.w, false), // the model's +x: east when the front faces south
    left: side(sheet, 0, false),
  };
  const name = {};
  for (const [part, png] of Object.entries(parts)) {
    name[part] = `minecraft:chest_${kind}_${part}`;
    writeFileSync(join(texDir, `chest_${kind}_${part}.png`), PNG.sync.write(png));
  }
  // North, east, south, west around a chest whose front faces south; each other facing is a turn of that.
  const ring = [name.back, name.right, name.front, name.left];
  const AROUND = ["north", "east", "south", "west"];
  for (const [meta, facing] of [[2, "north"], [3, "south"], [4, "west"], [5, "east"]]) {
    const turn = (AROUND.indexOf(facing) - AROUND.indexOf("south") + 4) % 4;
    const at = side => ring[(AROUND.indexOf(side) - turn + 4) % 4];
    icons[`${block}@${meta}`] = [name.bottom, name.top, at("north"), at("south"), at("west"), at("east")];
  }
}
writeFileSync(join(extras, "block-icons-chests.json"), JSON.stringify(icons, null, 1));
console.log(`chest faces for ${Object.keys(icons).length} placed blocks -> ${texDir}`);
