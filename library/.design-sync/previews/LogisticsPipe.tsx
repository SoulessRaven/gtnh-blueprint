import { Structure, Fill, Machine, Cable, LogisticsPipe } from "gtnh-blueprint";

/** A storage row: chests under a basic pipe run, a provider pipe on the first chest, chassis pipes (for item sink modules) on the rest, a request table at the end, and a Power Junction fed by a tin cable at the start. */
export function StorageRow() {
  return (
    <Structure name="LP storage row" size={[8, 3, 3]} viewHeight={340}>
      <Fill block="minecraft:stonebrick@0" from={[0, 0, 0]} to={[7, 0, 2]} />
      <Machine machine="Iron Chest" at={[1, 1, 1]} to={[5, 1, 1]} />
      <LogisticsPipe path={[[0, 2, 1], [7, 2, 1]]} />
      <LogisticsPipe pipe="Provider Logistics Pipe" at={[1, 2, 1]} />
      <LogisticsPipe pipe="Logistics Chassis Mk2" at={[2, 2, 1]} to={[5, 2, 1]} />
      <LogisticsPipe pipe="Logistics Request Table" at={[7, 1, 1]} />
      <Machine machine="Logistics Power Junction" at={[0, 1, 1]} />
      <Cable cable="1x Tin Cable" at={[0, 1, 0]} connect={["south"]} />
    </Structure>
  );
}

/** Every pipe, one per block in rows, each joined to its neighbours. */
export function AllPipes() {
  const names = ["Basic Logistics Pipe", "Request Logistics Pipe", "Request Logistics Pipe Mk2", "Provider Logistics Pipe", "Provider Logistics Pipe Mk2",
    "Crafting Logistics Pipe", "Crafting Logistics Pipe Mk2", "Crafting Logistics Pipe Mk3", "Satellite Logistics Pipe", "Supplier Logistics Pipe",
    "Logistics Chassis Mk1", "Logistics Chassis Mk2", "Logistics Chassis Mk3", "Logistics Chassis Mk4", "Logistics Chassis Mk5",
    "Logistics Firewall Pipe", "Remote Orderer Logistics Pipe", "Logistics Fluid Basic Pipe", "Logistics Fluid Provider Pipe", "Logistics Fluid Request Pipe",
    "Logistics Fluid Insertion Pipe", "Logistics Fluid Extractor Pipe", "Logistics Fluid Satellite Pipe", "Unrouted Transport Pipe", "Logistics Request Table"];
  return (
    <Structure name="Logistics Pipes" size={[10, 1, 5]} viewHeight={320}>
      {names.map((n, i) => <LogisticsPipe key={n} pipe={n} at={[(i % 5) * 2, 0, Math.floor(i / 5)]} to={[(i % 5) * 2 + 1, 0, Math.floor(i / 5)]} />)}
    </Structure>
  );
}
