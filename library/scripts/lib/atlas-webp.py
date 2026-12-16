# Writes the texture atlas as a lossless WebP (about 35% smaller than the PNG)
# and checks that every pixel, RGBA, decodes back equal to the PNG's,
# including the colour under fully transparent pixels (exact=True).
#
# The bundle inlines the atlas, and the design-system page stops running its
# previews once its data scripts pass about 12 MB, so the atlas size matters.
#
# usage: python3 scripts/lib/atlas-webp.py src/generated/atlas.png src/generated/atlas.webp
import sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
png = Image.open(src).convert("RGBA")
png.save(dst, "WEBP", lossless=True, exact=True, method=6, quality=100)
back = Image.open(dst).convert("RGBA")
if back.size != png.size or back.tobytes() != png.tobytes():
    sys.exit(f"atlas-webp: {dst} does not decode equal to {src}")
