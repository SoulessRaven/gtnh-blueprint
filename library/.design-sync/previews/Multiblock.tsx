import { Structure, Fill, Multiblock, setMultiblockSource } from "gtnh-blueprint";

// In the design system the machine files sit at project/multiblocks/, two folders up from this card.
setMultiblockSource("../../multiblocks/");

/** An Electric Blast Furnace with HSS-G coils next to a Distillation Tower turned to face west. */
export function FactoryRow() {
  return (
    <Structure name="Smeltery hall" size={[13, 8, 9]} viewHeight={360}>
      <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[12, 0, 8]} />
      <Multiblock machine="gregtech:1000" at={[2, 1, 3]} setting="coil 5" />
      <Multiblock machine="Distillation Tower" at={[8, 1, 3]} setting="height 6" facing="west" />
    </Structure>
  );
}

/** One machine at three of its sizes: the Mega Distillation Tower grows five blocks per step. */
export function Sizes() {
  return (
    <Structure name="Mega Distillation Tower sizes" size={[53, 32, 17]} viewHeight={360}>
      <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[52, 0, 16]} />
      <Multiblock machine="gregtech:12738" at={[1, 1, 1]} size={[15, 11, 15]} />
      <Multiblock machine="gregtech:12738" at={[19, 1, 1]} size={[15, 21, 15]} />
      <Multiblock machine="gregtech:12738" at={[37, 1, 1]} size={[15, 31, 15]} />
    </Structure>
  );
}

/** Built machines need no file: a 7×4×5 smeltery with two tanks and drains, a steel tank and a Blood Magic ritual, at sizes chosen freely. */
export function BuiltMachines() {
  return (
    <Structure name="Foundry yard" size={[27, 6, 11]} viewHeight={360}>
      <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[26, 0, 10]} />
      <Multiblock machine="Smeltery" at={[1, 1, 1]} size={[7, 4, 5]} options={{ tanks: 2, drains: 2 }} />
      <Multiblock machine="Steel Tank" at={[9, 1, 1]} size={[5, 5, 5]} />
      <Multiblock machine="Well of Suffering" at={[16, 1, 1]} />
    </Structure>
  );
}
