import { Structure, Fill, Machine } from "gtnh-blueprint";

/** An LV machine room: GregTech machines facing the aisle, a transformer, a battery buffer and an input bus. */
export function MachineRoom() {
  return (
    <Structure name="LV machine room" size={[9, 3, 5]} viewHeight={360}>
      <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[8, 0, 4]} />
      <Machine machine="Basic Macerator" at={[0, 1, 1]} facing="south" />
      <Machine machine="Basic Electric Furnace" at={[1, 1, 1]} to={[3, 1, 1]} facing="south" />
      <Machine machine="Basic Microwave" at={[4, 1, 1]} facing="south" />
      <Machine machine="Low Voltage Transformer" at={[6, 1, 1]} facing="south" />
      <Machine machine="Input Bus (LV)" at={[7, 1, 1]} facing="south" />
      <Machine machine="Super Tank I" at={[8, 1, 1]} facing="south" />
    </Structure>
  );
}

/** Other mods' machines and furniture: IC2, AE2, Forestry, a chest and a BiblioCraft bookcase (boxes of their real size). */
export function OtherMods() {
  return (
    <Structure name="Workshop corner" size={[7, 3, 3]} viewHeight={360}>
      <Fill block="minecraft:planks@1" from={[0, 0, 0]} to={[6, 0, 2]} />
      <Machine machine="IC2:blockMachine@1" at={[0, 1, 1]} facing="south" />
      <Machine machine="IC2:blockMachine@3" at={[1, 1, 1]} facing="south" />
      <Machine machine="ME Controller" at={[2, 1, 1]} />
      <Machine machine="Carpenter" at={[3, 1, 1]} facing="south" />
      <Machine machine="minecraft:chest@0" at={[4, 1, 1]} facing="south" />
      <Machine machine="BiblioCraft:Bibliotheca@0" at={[5, 1, 1]} facing="south" />
      <Machine machine="Alloy Smelter" at={[6, 1, 1]} facing="south" />
    </Structure>
  );
}
