import { Structure, Fill, Little } from "gtnh-blueprint";

/** A stone-brick wall with rounded coping and an inlaid quartz line. */
export function RoundedCoping() {
  return (
    <Structure name="Rounded coping" size={[7, 5, 3]} viewHeight={300}>
      <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[6, 0, 2]} />
      <Fill block="minecraft:stonebrick@0" from={[0, 1, 0]} to={[6, 2, 0]} />
      <Little block="minecraft:stonebrick@0" at={[0, 3, 0]} to={[6, 3, 0]} shape="rounded" edge="top-south" radius={8} />
      <Little block="minecraft:quartz_block@0" at={[0, 2, 1]} to={[6, 2, 1]} box={[0, 12, 0, 16, 13, 1]} />
    </Structure>
  );
}

/** The shapes: slab, panel, post, a rounded edge, and a free box straddling two spaces. */
export function Shapes() {
  return (
    <Structure name="LittleTiles shapes" size={[7, 2, 2]} viewHeight={260}>
      <Fill block="minecraft:quartz_block@0" from={[0, 0, 0]} to={[6, 0, 1]} />
      <Little block="minecraft:planks@5" at={[0, 1, 0]} shape="slab" />
      <Little block="minecraft:planks@5" at={[1, 1, 0]} shape="panel" side="north" />
      <Little block="minecraft:planks@5" at={[2, 1, 0]} shape="post" />
      <Little block="minecraft:planks@5" at={[3, 1, 0]} shape="rounded" edge="top-south" radius={12} />
      <Little block="minecraft:wool@14" at={[4, 1, 0]} box={[8, 0, 4, 24, 6, 12]} />
    </Structure>
  );
}
