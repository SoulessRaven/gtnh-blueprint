import { Structure, Machine, MECable, MEPart } from "gtnh-blueprint";

/** Storage buses on a cable reading a row of chests, a terminal on top, and a dual interface on its own against a tank. */
export function StorageBusWall() {
  return (
    <Structure name="Storage bus wall" size={[6, 3, 3]} viewHeight={340}>
      <Machine machine="Iron Chest" at={[1, 1, 0]} to={[3, 1, 0]} facing="south" />
      <MECable path={[[0, 1, 1], [4, 1, 1]]} />
      <MEPart at={[1, 1, 1]} side="north" part="ME Storage Bus" />
      <MEPart at={[2, 1, 1]} side="north" part="ME Storage Bus" />
      <MEPart at={[3, 1, 1]} side="north" part="ME Fluid Storage Bus" />
      <MEPart at={[2, 1, 1]} side="up" part="ME Terminal" />
      <MEPart at={[5, 1, 1]} side="north" part="ME Dual Interface" />
    </Structure>
  );
}

/** Every part, one per block, on a cable facing up. */
export function AllParts() {
  const parts = ["ME Terminal", "ME Crafting Terminal", "ME Pattern Terminal", "ME Processing Pattern Terminal", "ME Interface Terminal",
    "ME Import Bus", "ME Export Bus", "ME Storage Bus", "ME Interface", "ME Dual Interface", "ME Annihilation Plane", "ME Formation Plane",
    "P2P Tunnel - ME", "ME Level Emitter", "ME Toggle Bus", "ME Storage Monitor"];
  return (
    <Structure name="AE2 parts" size={[8, 2, 4]} viewHeight={320}>
      {parts.map((p, i) => <MEPart key={p} at={[i % 8, 0, Math.floor(i / 8) * 2]} side="up" part={p} />)}
      <MECable path={[[0, 0, 0], [7, 0, 0]]} />
      <MECable path={[[0, 0, 2], [7, 0, 2]]} />
    </Structure>
  );
}
