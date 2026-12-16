import { Structure, Fill, Machine, MECable, MEPart } from "gtnh-blueprint";

/** A small ME room: controller, a row of drives fed from behind (their fronts with the cell slots face out, north), a fluix covered cable joining them, and a terminal on the end of the run. */
export function MERoom() {
  return (
    <Structure name="ME room" size={[7, 3, 5]} viewHeight={360}>
      <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[6, 0, 4]} />
      <Machine machine="ME Controller" at={[0, 1, 2]} />
      <Machine machine="ME Drive" at={[2, 1, 0]} to={[4, 1, 0]} facing="north" />
      <Machine machine="Energy Acceptor" at={[6, 1, 2]} />
      <MECable path={[[1, 1, 2], [5, 1, 2]]} />
      <MECable at={[2, 1, 1]} to={[4, 1, 1]} />
      <MEPart at={[5, 1, 2]} side="up" part="ME Terminal" />
    </Structure>
  );
}

/** The five cable types, and colours: a red and a blue run side by side stay apart; fluix between them would join both. */
export function TypesAndColours() {
  return (
    <Structure name="ME cables" size={[8, 2, 8]} viewHeight={360}>
      <Fill block="minecraft:stone" from={[0, 0, 0]} to={[7, 0, 7]} />
      <MECable type="glass" path={[[0, 1, 0], [7, 1, 0]]} />
      <MECable type="covered" path={[[0, 1, 1], [7, 1, 1]]} />
      <MECable type="smart" path={[[0, 1, 2], [7, 1, 2]]} />
      <MECable type="dense-smart" path={[[0, 1, 3], [7, 1, 3]]} />
      <MECable type="dense-covered" path={[[0, 1, 4], [7, 1, 4]]} />
      <MECable color="red" path={[[0, 1, 6], [7, 1, 6]]} />
      <MECable color="blue" path={[[0, 1, 7], [7, 1, 7]]} />
    </Structure>
  );
}

/** One run with a part on every block: import buses under a row of machine outputs. */
export function BusRow() {
  return (
    <Structure name="Import bus row" size={[6, 3, 3]} viewHeight={320}>
      <Machine machine="Basic Macerator" at={[1, 2, 1]} to={[4, 2, 1]} facing="south" />
      <MECable path={[[0, 1, 1], [5, 1, 1]]} parts={{ up: "ME Import Bus" }} />
    </Structure>
  );
}
