import { Structure, Fill, Machine, Cable, Pipe } from "gtnh-blueprint";

/** An LV machine row fed by one tin cable along the top: the route joins each machine below it (connect down; a basic machine takes no cable on its front) and the transformer at its end, whose output faces up. */
export function PowerLine() {
  return (
    <Structure name="LV power line" size={[9, 3, 5]} viewHeight={360}>
      <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[8, 0, 4]} />
      <Machine machine="Basic Macerator" at={[1, 1, 1]} facing="south" />
      <Machine machine="Basic Electric Furnace" at={[2, 1, 1]} to={[4, 1, 1]} facing="south" />
      <Machine machine="Basic Electrolyzer" at={[5, 1, 1]} facing="south" />
      <Machine machine="Low Voltage Transformer" at={[6, 1, 1]} facing="up" />
      <Cable cable="1x Tin Cable" path={[[1, 2, 1], [6, 2, 1]]} connect={["down"]} />
    </Structure>
  );
}

/** Sizes and kinds: insulated cables 1x to 16x, a bare wire turning a corner, and optical fiber. */
export function Sizes() {
  return (
    <Structure name="Cable sizes" size={[8, 4, 6]} viewHeight={360}>
      <Fill block="minecraft:stone" from={[0, 0, 0]} to={[7, 0, 5]} />
      <Cable cable="1x Tin Cable" path={[[0, 1, 0], [7, 1, 0]]} />
      <Cable cable="4x Tin Cable" path={[[0, 1, 1], [7, 1, 1]]} />
      <Cable cable="16x Tin Cable" path={[[0, 1, 2], [7, 1, 2]]} />
      <Cable cable="4x Copper Wire" path={[[0, 1, 4], [5, 1, 4], [5, 3, 4]]} />
      <Cable cable="Optical Fiber Cable" path={[[0, 1, 5], [7, 1, 5]]} />
    </Structure>
  );
}

/** GregTech paint colour-codes runs: each cable joins only the hatch of its own colour (a painted cable refuses a painted block of another colour); a painted machine and fluid pipe for comparison. */
export function Painted() {
  return (
    <Structure name="Painted runs" size={[9, 3, 6]} viewHeight={360}>
      <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[8, 0, 5]} />
      <Machine machine="LV Energy Hatch" at={[1, 1, 1]} facing="south" paint="red" />
      <Machine machine="LV Energy Hatch" at={[3, 1, 1]} facing="south" paint="blue" />
      <Cable cable="1x Tin Cable" path={[[1, 1, 5], [1, 1, 2]]} paint="red" />
      <Cable cable="1x Tin Cable" path={[[3, 1, 5], [3, 1, 2]]} paint="blue" />
      <Machine machine="Basic Macerator" at={[6, 1, 1]} facing="south" paint="orange" />
      <Pipe pipe="Small Bronze Fluid Pipe" path={[[5, 1, 4], [8, 1, 4]]} paint="lime" />
      <Pipe pipe="Small Bronze Fluid Pipe" path={[[5, 2, 5], [8, 2, 5]]} />
    </Structure>
  );
}
