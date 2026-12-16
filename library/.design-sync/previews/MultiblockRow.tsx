import { Structure, Fill, Machine, MultiblockRow, setMultiblockSource } from "gtnh-blueprint";

// In the design system the machine files sit at project/multiblocks/, two folders up from this card.
setMultiblockSource("../../multiblocks/");

/** Four Electric Blast Furnaces sharing their side walls, each with a muffler facing up in its roof. */
export function EbfRow() {
  return (
    <Structure name="Wallshared EBF row" size={[11, 6, 5]} viewHeight={360}>
      <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[10, 0, 4]} />
      <MultiblockRow machine="gregtech:1000" at={[1, 1, 1]} count={4} along="east" setting="coil 5" />
      {[0, 1, 2, 3].map(i => <Machine key={i} machine="Muffler Hatch (LV)" at={[2 + 2 * i, 4, 2]} facing="up" />)}
    </Structure>
  );
}

/** Two Vacuum Freezers sharing a wall, and the warning box when a wall does not match: the second row puts an EBF against a Vacuum Freezer. */
export function Mismatch() {
  return (
    <Structure name="Wall check" size={[9, 6, 9]} viewHeight={360}>
      <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[8, 0, 8]} />
      <MultiblockRow machine="gregtech:1002" at={[1, 1, 1]} count={2} along="east" />
      <MultiblockRow machine="gregtech:1000" at={[1, 1, 5]} count={1} />
      <MultiblockRow machine="gregtech:1002" at={[3, 1, 5]} count={1} />
    </Structure>
  );
}
