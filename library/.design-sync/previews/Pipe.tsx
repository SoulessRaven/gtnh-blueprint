import { Structure, Fill, Machine, Pipe } from "gtnh-blueprint";

/** A tank feeding a boiler: the pipe's two ends join the machines beside them. */
export function BoilerWater() {
  return (
    <Structure name="Boiler water" size={[8, 3, 5]} viewHeight={360}>
      <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[7, 0, 4]} />
      <Machine machine="Super Tank I" at={[0, 1, 2]} />
      <Machine machine="Small Coal Boiler" at={[7, 1, 2]} facing="west" />
      <Pipe pipe="Bronze Fluid Pipe" path={[[1, 1, 2], [6, 1, 2]]} />
    </Structure>
  );
}

/** Pipe sizes and kinds: small to quadruple fluid pipes, a steel pipe over an arch, an item pipe and a laser vacuum pipe. */
export function Sizes() {
  return (
    <Structure name="Pipe sizes" size={[8, 4, 7]} viewHeight={360}>
      <Fill block="minecraft:stone" from={[0, 0, 0]} to={[7, 0, 6]} />
      <Pipe pipe="Small Bronze Fluid Pipe" path={[[0, 1, 0], [7, 1, 0]]} />
      <Pipe pipe="Bronze Fluid Pipe" path={[[0, 1, 1], [7, 1, 1]]} />
      <Pipe pipe="Huge Bronze Fluid Pipe" path={[[0, 1, 2], [7, 1, 2]]} />
      <Pipe pipe="Quadruple Bronze Fluid Pipe" path={[[0, 1, 3], [7, 1, 3]]} />
      <Pipe pipe="Large Steel Fluid Pipe" path={[[0, 1, 4], [2, 1, 4], [2, 3, 4], [5, 3, 4], [5, 1, 4], [7, 1, 4]]} />
      <Pipe pipe="Tin Item Pipe" path={[[0, 1, 5], [7, 1, 5]]} />
      <Pipe pipe="Laser Vacuum Pipe" path={[[0, 1, 6], [7, 1, 6]]} />
    </Structure>
  );
}
