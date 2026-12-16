# Planning AE2 and Logistics Pipes networks (GTNH 2.9.2)

How Applied Energistics 2 and Logistics Pipes work in this pack, for laying out
networks with `<MECable>`, `<MEPart>`, `<Machine>` and `<LogisticsPipe>`.

Sources:
- the pack's own config files and the mods' code (marked *code*);
- the GTNH wiki pages
  [Applied Energistics 2](https://wiki.gtnewhorizons.com/wiki/Applied_Energistics_2)
  and [Logistics Pipes](https://wiki.gtnewhorizons.com/wiki/Logistics_Pipes)
  (marked *wiki*). The wiki's AE2 page links a companion page,
  [Good Practices With AE](https://wiki.gtnewhorizons.com/wiki/Good_Practices_With_AE).
- the [AE2 guide for Minecraft 1.20.1](https://guide.appliedenergistics.org/1.20.1/)
  (marked *1.20 guide*). It describes a newer AE2 than this pack's, so only
  rules that also hold here are used. Where this pack's code was checked
  against it, the mark is *code*. Things only in newer AE2 (Pattern
  Providers, channel modes x2–x4, crystal growth accelerators) don't exist
  here: an ME Interface is also the pattern holder.

**Stages.** `stage` on `ME_CABLES`, `ME_PARTS`, `LOGISTICS_PIPES` and every
machine is the earliest tier at which every step of the item's recipe can be
done. It allows multi-amp multiblocks: two HV hatches run recipes up to
2,048 EU/t. That is earlier than the quest book's pacing:
- Recipes allow most of AE2 at MV and HV (controller, drive, interface MV;
  dense smart cable and 1k cells HV).
- The wiki calls AE2 an **EV-age** system and LP "the best and cheapest option
  for early game". LP autocrafting starts in late LV.

Plan by `stage` when the player asks "what can I make", and treat AE2 as the
EV step up from LP when they ask what is sensible.

**Plan what a schematic can't hold.** P2P links, filters, priorities, patterns,
cards and LP modules can't be saved in a schematic. Plan them anyway and write
them in the design's notes, so the player sets them up in game.

## Applied Energistics 2

### Power

- A network does nothing without power. 1 EU = 2 AE (*wiki*).
- Feed EU with a GregTech cable into the **ME Controller** or an **Energy
  Acceptor** anywhere on the network (*wiki*). GregTech cables connect to AE2's
  power acceptors directly (*code*).
- **Energy Cells** (200,000 AE) and **Dense Energy Cells** (1,600,000 AE)
  buffer against power spikes: put one or two on the network (*code*).
- A network can't take in or spend more AE in one tick than it can store
  (*1.20 guide*). A bare network with only an acceptor and a drive can run dry
  when a full inventory is imported at once, and reboots. A cell fixes it.
- Use: each controller block draws 3 AE/t and stores 8,000 AE (*code*).
  Channels cost 1/128 AE/t for each channel on each block it passes through
  (*code*), so long cable runs full of channels cost a little power.
- **Quartz Fiber** (a part) passes power between two networks without joining
  them: no items, no channels (*code*). This is how a subnet gets power from
  the main network.

### Channels (on in this pack, *code*)

- Devices that need **one channel**:
  - drives, ME chests, interfaces (block and part);
  - import, export and storage buses;
  - terminals and panels, planes;
  - level emitters (*code*; in newer AE2 they need none, here they do);
  - P2P tunnels, the IO Port;
  - the crafting CPU, which takes one channel for the whole multiblock;
  - the security station, the spatial blocks;
  - every GregTech ME hatch or bus, except the Crafting Input Proxy.
- Devices that need **no channel**: cables, the controller, energy acceptors and
  cells, Quartz Fiber, cable anchors, Molecular Assemblers.
- **No controller** (an ad-hoc network): at most **8** channel devices. A 9th
  switches them **all** off.
- **Controller**: each face of each controller block gives **32** channels.
- **Cables**:
  - Glass, covered and smart cable carry **8** channels. Smart cable shows how
    many are in use.
  - Dense smart and dense covered cable carry **32**.
  - Full-block devices (drives, interface blocks, ME chests) pass the
    network through themselves like a normal cable, 8 channels (*1.20 guide*).
- **How channels are routed** (*code*: this pack has the same routing as
  newer AE2, *1.20 guide*). Each device's channel takes:
  1. the shortest way from the device to the nearest normal cable;
  2. then the shortest way along normal cable to the nearest dense cable;
  3. then the shortest way along dense cable to a controller face.

  Once a route has reached dense cable it stays on dense cable. Routes follow
  the shortest path, not the emptiest one: if the shortest path is full, the
  devices past it stay off, even when a longer path has room.
  - So build networks like a tree: dense cable from the controller to each
    area of the base, normal cable branching off it, devices in clusters of 8
    or fewer on each branch. One dense line feeds four full branches.
  - Avoid loops and two equal-length paths. Split them with colours, a Cable
    Anchor, or by moving a device; don't rely on AE2 picking the empty one.
  - Smart cable shows the routes: on normal smart cable the first 4 channels
    light in the cable's colour and the next 4 in white; on dense smart cable
    each stripe is 4 channels (*1.20 guide*). The Network Tool lists every
    device on a network.
- **Dense cable takes no parts.** Terminals, buses, flat interfaces and other
  parts can't sit on dense cable (*wiki*). Run a normal cable off the dense line
  to them. The library warns when a part is put on dense cable.
- Put at least one smart cable on each link, so a channel shortage is visible
  in game (*wiki*).
- **The library counts channels** the way AE2 routes them (*code*): each
  network's devices search from the controller faces, dense cable first, then
  normal cable, then the rest; a device whose shortest route is full gets
  none. The Structure warns with the device names and the full cable, and
  `meNetworks(grid)` returns every network with `devices`, `online` and
  `offline`. A network without a controller and over 8 devices is flagged,
  and so is an invalid controller (it gives no channels).

### Controller shape (*wiki*, checked in *code*)

The controller is a free-form multiblock of ME Controller blocks (the
Neutronium-Infused ME Controller counts too). The rules, from the pack's code:

- **The crossing rule is per block.** A controller block is broken only when it
  has controller neighbours on **both** sides along **two or more** axes: a "+"
  crossing. Neighbours on one side only don't count. So all of these are valid:
  - a straight line, an L, a T;
  - a **hollow cube frame** (only the 12 edges), up to 7×7×7: a corner has
    neighbours along three axes, but one side each; an edge block has both
    sides along one axis only;
  - a frame with **spokes** from the middle of an edge in towards a face's
    centre (the edge block becomes a T). Two spokes may meet in a straight
    line, three in a T;
  - a solid 2×2×2 cube, or any shape two blocks thick.
- Invalid: four spokes meeting in a face's centre, a full 3×3 face or plate
  (its centre is a "+"), a solid 3×3×3.
- A crossing block turns red and connects on **no** side: it is not part of the
  network, and cables on it get nothing. The rest keeps working, unless losing
  that block splits the structure into separate pieces.
- **Size**: the blocks that touch must fit in **7** along each axis.
- **One controller per network**: two separate structures on one network
  conflict.
- A structure over 7, or a conflict, takes the whole network off: no device
  gets a channel (*code*).
- Each controller block gives 32 channels on each of its free faces. Hollow
  frames and spokes give many free faces, so many dense lines can come out.
- The library checks every design: it warns about crossing blocks, splits, and
  structures over 7.

### Colours

- Cables come in 16 colours plus **fluix**. A coloured cable joins only cables
  of its own colour or fluix; fluix joins every colour. Machines and parts take
  any colour.
- Dye cable by crafting; a water bucket or a spray can removes the dye (*wiki*).
- Use colours to run two networks side by side: a red main line next to a blue
  subnet line stays two networks. A fluix cable between them would join both.
- A **Cable Anchor** (part) stops two cables connecting at that side, even
  cables of the same colour (*wiki*). **Facades** hide cables.
- Cable colour only decides which cables join. It doesn't change channels and
  doesn't make a subnet by itself: two red cables touching a fluix one are one
  network (*1.20 guide*).

### Subnets

A subnet is a separate network with:
- its own cable: another colour, or a cable that doesn't touch the main one;
- its own power: Quartz Fiber, or its own acceptor;
- a controller, if it has more than 8 channel devices.

Patterns:

- **Passive read** (*wiki*): a Storage Bus on network A, facing an Interface
  of network B, lets A see B's items. B can't see A.
  - A subnet storage bus on a main-network interface lets the subnet use main
    storage: an export bus feeding one machine, a stocking hatch.
  - Don't make a loop, with each network's storage bus on the other's
    interface.
- **Multiblock recipe subnet** (*wiki*): processing patterns go in an interface
  on the main network. A second interface touching it ("kissing interfaces")
  joins the subnet. On the subnet, storage buses sit on the multiblock's GT
  input hatches and buses, so the subnet's "storage" is the machine's inputs.
  Put an Advanced Blocking Card in the subnet interface.
  - **Interface blocks pass the network through.** Two interface blocks that
    touch join into one network. Keep them apart by turning one with a wrench
    so it points at the other: an interface block doesn't connect on the side
    it points at (*code*). Or use a flat interface part on the subnet cable:
    a part's face never joins the block in front of it (*1.20 guide*).
- **Pipe subnets** (*1.20 guide*; every part exists here). A subnet whose only
  storage is a storage bus moves things like a pipe, without touching main
  storage:
  - Import bus on the source + storage bus on the target: everything (or the
    import bus's filter) moves to the target.
  - Storage bus on the source + export bus on the target: an export bus moves
    only what its filter names, so filter it.
  - Import bus + export bus alone does nothing: the subnet has no storage.
  - Interface + Formation Plane: whatever goes into the interface is placed or
    dropped in the world. Annihilation Plane + storage bus: the plane's drops
    go only where the storage bus allows.
  - Many-to-one and one-to-many work: several buses on each side.
- **Saving main channels** (*1.20 guide*): one interface on the main network
  feeding a subnet of storage buses on several machines costs the main network
  one channel, not one per machine.
- **Overflow and junk**: a chest or tank with its own storage bus on a subnet
  keeps recycling or overflow out of main storage.
- In the library, give each subnet's cable its own `color`, and note in the
  design which interface each storage bus reads.

### P2P tunnels

- **ME P2P** (*code*):
  - Each tunnel takes **1 channel** on the network it sits on.
  - Each output carries up to **32 channels** of the network fed into the input.
  - Tunnels can't run through other ME tunnels: the inner network's tunnels go
    offline. Other tunnel types (redstone, items...) can run through an ME
    tunnel (*1.20 guide*).
  - The channels fed into an input are shared out among its outputs, not
    copied: one input with two outputs still carries 32 in total (*1.20
    guide*).
- Usual layout:
  - Put the tunnels on their own small **tunnel network**. Up to 8 tunnels need
    no controller; power it with Quartz Fiber.
  - At the main base, dense cable from a controller face goes into the input
    tunnel. At each distant area, an output tunnel feeds a dense cable there.
- Other types, all enabled (*code*):
  - Items, Fluids, Redstone, Light, Sound;
  - EU and GregTech;
  - Interface, ME Dual Interface, OpenComputers.
- A GregTech EU tunnel loses 5%: output voltage × 0.95, so full-amp machines
  need a buffer after it (*wiki*).
- Link tunnels in game with a Memory Card (*wiki*); the schematic can't save
  the links. Place the tunnels with `<MEPart part="P2P Tunnel - ME">` and write
  the pairs in the design's notes.
- **Quantum Network Bridge** (Quantum Ring, *wiki*): a 3×3 ring at each end
  carries 32 channels over any distance, even across dimensions. Each ring needs
  a Quantum Entangled Singularity, and both ends must be powered and
  chunkloaded.

### Storage (*wiki*)

- **ME Drive**: 10 cells, 1 channel. **ME Chest**: 1 cell.
- **Item cells**: 8 items per byte, up to 63 types. Each type uses 1/128 of the
  cell, so a few big stacks fit better than many types. A 1k cell holds
  (1,024 − 8) × 8 = 8,128 items of one type (*code*).
- **Fluid cells** (AE2 Fluid Crafting, *code*): 2,048 L per byte. The plain
  fluid cells hold **1** fluid; the Multi-Fluid cells hold **5**.
- **Essentia cells** (Thaumic Energistics, *code*): 2 essentia per byte; 12
  aspects for 1k–64k, 24 for 256k, 36 for 1024k, 48 for 4096k, 60 for 16384k,
  1 for quantum and singularity.
- **Mana cells** (ae2thing): 500 mana per byte, 1k = 1,000 bytes (*code*).
- `cellCapacity(cell, types)` works out any cell; `STORAGE_ITEMS` has them all
  with bytes, types and stage.
- **Cell cards** (*code*): an item cell has 5 card slots, set in a Cell
  Workbench: Fuzzy, Ore Dictionary Filter, Inverter, Sticky, Overflow Void and
  Equal Distribution, one each.
- **Priority**: higher priority fills first and empties last.
- **Storage buses** can sit on drawers, super chests and tanks. The wiki warns
  these scale worse and lag more than cells, especially on drawer controllers.

### Buses and interfaces (*wiki*)

- **Import and export buses**: 4 card slots. Capacity cards add filter slots;
  acceleration cards add speed (*code*: items per operation 1, then 8, 32, 64,
  96 with 1–4 Acceleration Cards; Hyper-Acceleration adds 16/128/1,024/8,192
  and Superluminal 131,072 up to 67,108,864).
- **Cards per device** (*code*, `cardsFor(device)`):

  | Device | Card slots | Cards (most of each) |
  |---|---|---|
  | Import bus | 4 | Capacity 2, Redstone 1, Fuzzy 1, Ore Filter 1, Acceleration / Hyper / Superluminal 4 |
  | Export bus | 4 | as import, plus Crafting 1 |
  | Storage bus | 5 | Capacity 5, Fuzzy 1, Inverter 1, Ore Filter 1, Sticky 1 |
  | Formation plane | 5 | Capacity 5, Fuzzy 1, Inverter 1 |
  | Level emitter | 4 | Fuzzy 1, Crafting 1 |
  | Interface (block, part, P2P) | 4 | Pattern Capacity 3, Fuzzy 3, Crafting 1, Locking 1; block and part also Advanced Blocking 1, Fake Crafting 1 |
  | IO Port | 3 | Acceleration / Hyper / Superluminal 3, Redstone 1 |
  | Molecular Assembler | 5 | Acceleration 5 |
  | Inscriber / Advanced Inscriber | 3 / 5 | Acceleration 3 / 5 |
  | Fluid import / export bus | 4 | Capacity 2, Redstone 1, Acceleration 4, Hyper 4; export also Crafting 1 |
  | Fluid storage bus | 5 | Capacity 5, Inverter 1, Sticky 1 |
  | Essentia import / export bus | | Capacity 2, Redstone 1, Acceleration 4; export also Crafting 1 |
  | Essentia storage bus | | Inverter 1, Capacity 1, Sticky 1 |

  Card stages (recipes): Redstone, Fuzzy, Acceleration, Inverter, Advanced
  Blocking, Locking, Fake Crafting MV; Capacity, Crafting, Sticky, Equal
  Distribution HV; Pattern Capacity, Ore Filter EV; Hyper-Acceleration ZPM;
  Superluminal UV; Overflow Void UEV.
- **ME Dual Interface**: an interface for items and fluids. Fluid ingredients
  in patterns need it.
- **Blocking mode**: the interface waits until the machine's inputs are empty
  before pushing the next recipe.
- **Level maintainers** keep stock. The wiki suggests passive production
  instead for things like rubber and plastic, because maintainers lag.

### Autocrafting

- **Crafting CPU**: a cuboid of Crafting Units plus Crafting Storage (sized in
  bytes), Co-Processors and a Crafting Monitor. It uses 1 channel.
  - Each co-processor lets the CPU push to one more interface at once: for 4
    interfaces, add 3 co-processors (*wiki*).
- **Crafting patterns** (3×3 recipes): Molecular Assemblers next to an
  interface holding the patterns.
- **Processing patterns**: everything else. An interface or Dual Interface
  stands against the machine, and the machine's output must come back to the
  network: an import bus, or an output bus or hatch (ME) on a multiblock.
- If an expected output never comes back, that pattern can't start again
  (*wiki*). Make sure every output route works.
- **GregTech ME hatches** (connect on the **front only** by default; a wire
  cutter switches them to every side, *wiki*):
  - **Output Bus / Output Hatch (ME)**: outputs go straight into the network.
    EV.
  - **Stocking Input Bus / Hatch (ME)**: the multiblock takes up to 16 kinds of
    items or fluids from the network. EV.
    - The Advanced versions pull automatically: the first 16 kinds by ID, every
      5 s. Use them only on controlled subnets. IV.
  - **Crafting Input Bus (ME)**: holds patterns, so the multiblock is an
    autocrafting target. **Crafting Input Buffer (ME)** does the same with
    fluids, and keeps each recipe's inputs apart. **Crafting Input Proxy**
    shares a buffer across a wall and takes no channel.
    - Recipes allow the bus and buffer at LuV and the proxy at ZPM.
    - The wiki lists them later in progression: Crafting Input Bus at LuV,
      Crafting Input Proxy at UV, Crafting Input Buffer at UIV.

## Logistics Pipes

### Power (on in this pack, *code*)

- Pipes use power; a network without power stops.
- Put a **Logistics Power Junction** against a pipe of the network:
  - Feed it EU from a GregTech cable or straight from a generator, at any
    voltage. 1 EU = 2 LP power (*code*). It also takes RF.
  - It stores 2,000,000.
  - A network can have several junctions; pipes draw from the closest (*wiki*).
- **Power death spiral** (*wiki*): a big request into a machine with only a
  bare pipe on it makes items bounce around and drain the power. Give machines
  input buffers.
- Place it with `<Machine machine="Logistics Power Junction" at={...} />` (LV),
  touching a pipe, with a GregTech `<Cable>` ending at it.

### Routing

- Every pipe except the **Unrouted Transport Pipe** is a router.
- The Unrouted Transport Pipe is the cheap backbone for distance. It doesn't
  touch inventories and doesn't route, so don't use it at a junction (*wiki*).
- Between two routers there can be at most **50** pipes (`detectionLength`,
  *code*).
- Items travel in the pipes; nothing is digital (*wiki*). A pipe touching an
  inventory acts on that inventory.

### Pipes

**Item pipes**

- **Basic Logistics Pipe** (LV):
  - routes, and is the junction piece;
  - on an inventory, takes a filter (what to put there) or is the **default
    route**, where everything unclaimed goes.
  - It's the ingredient of every other pipe.
- **Provider Logistics Pipe** (MV; Mk2 HV): offers the touching inventory's
  items, 16 every half second (Mk2: bigger stacks, faster). It also works on an
  AE2 interface.
- **Request Logistics Pipe** (LV; Mk2 MV): the player orders items with a
  wrench. Items go into the inventory on it, or drop.
- **Logistics Request Table** (MV): a full block, LP's crafting terminal. Set
  the recipe in its grid; it has its own buffer.
- **Remote Orderer Logistics Pipe** (MV): orders from anywhere with a bound
  Remote Orderer.
- **Supplier Logistics Pipe** (MV): keeps the touching machine or chest
  stocked, up to 127 per slot.
  - Modes: Bulk50, Bulk100, Infinite, Partial, Full. **Partial** is the safest
    (*wiki*).
- **Crafting Logistics Pipe** (MV; Mk2 MV, Mk3 HV): holds one recipe, sends the
  ingredients into the touching machine and waits for the result there.
  1 / 16 / a stack per cycle.
- **Satellite Logistics Pipe** (MV): a second input point for a crafting pipe,
  set by a satellite number.
- **Logistics Chassis Mk1–Mk5** (LV–HV): hold 1, 2, 3, 4 or 8 modules, each
  acting on the touching inventory on its own.
- **Logistics Firewall Pipe** (LV): joins two networks, letting only chosen
  items through.
- **Unrouted Transport Pipe** (Steam): the backbone, see Routing.

**Fluid pipes** (LV–MV)

- **Basic**: a default route for fluids; it must have a filter.
- **Insertion**: brings fluids in passively.
- **Extractor**: pulls fluid out into the network.
- **Provider**: offers fluids on request.
- **Request**: the player orders fluids into a tank.
- **Fluid Supplier** (Mk2): keeps a tank at a level.
- **Fluid Container Supplier**: fills a tank using buckets.
- **Fluid Satellite**: a fluid input point for crafting.

The Inventory System Connector and the System Entrance/Destination pipes have
no recipe in this pack.

### Chassis modules (*wiki*)

**ItemSink family** (destinations)

- **ItemSink**: a destination for chosen items. ItemSink MK2 adds a filter.
- **Polymorphic**: whatever is already in the inventory; good for drawers.
- **OreDict**: by ore dictionary name.
- **Mod Based**: by mod. It clogs with big mods like GregTech.
- **Type Filter** (a GTNH addition): by GregTech type (dust, ingot, plate,
  bolt...). Watch for cells and circuits, which also have types.
- **Creative Tab**: by creative tab.
- **Enchantment Sink**: enchanted items.
- **Thaumic AspectSink**: by Thaumcraft aspect.

**Extractors**

- **Extractor**: 5 items every 20 ticks. MK2: 32 every 20 ticks. MK3: 64 every
  tick, which lags. Each operation costs LP energy: 5, 7, 10 (advanced 6, 8,
  11) (*code*).
- **Advanced Extractor** (MK2, MK3): the same, with a filter.
- **QuickSort**: empties the inventory to wherever ItemSinks want the items.

**Others**

- **Provider** (MK2): a faster source than the provider pipe.
- **Passive Supplier**: a priority destination; it doesn't request.
- **Active Supplier**: requests from the whole network, and can start crafting.
- **Terminus**: a destination below ItemSink and Passive Supplier, above the
  OreDict, Mod and Type filter sinks and the default route (*code*).
- **Crafting** (MK2, MK3): a crafting pipe inside a chassis.
- **Electric Manager**: charges IC2 items only, not GregTech batteries or
  machines. **Electric Buffer**: an ItemSink for chargeable items.
- **Bee modules**: Bee Analyzer, BeeSink, Apiary Refiller, Drone Terminus.

**Which sink wins** (*code*): an item goes to the sink with the highest
priority class, then the highest priority number, then the nearest: Electric
Manager > Electric Buffer > Passive Supplier > ItemSink and Polymorphic >
Bee Analyzer > BeeSink > Terminus > Enchantment > OreDict > Type Filter >
Mod Based > an ItemSink set as default route.

**Chassis sizes** (*code*): Mk1 1 module, Mk2 2, Mk3 3, Mk4 4, Mk5 8. Every
pipe has 9 upgrade slots.

### Upgrades (*wiki*)

- **Item Speed**: faster items.
- **Disconnection**: cuts one side.
- **Sneaky**: inserts into a chosen face of the inventory.
- **Fuzzy**: matches by ore dictionary, damage or NBT.
- **Advanced Satellite**: each slot to its own satellite.
- **Fluid Crafting**: lets a crafting pipe send a fluid to a fluid satellite;
  up to 3 fluids.
- **Crafting Byproduct Extraction**: pulls out one filtered byproduct.
- **Crafting Cleanup**: removes leftovers after a craft.
- **Placement Rules**: suppliers choose the slot.
- **Crafting Monitor**: Request Table only; shows the request tree.
- **Opaque**: rendering only.

### Layouts (*wiki*)

**Basic storage**
1. Generator → Power Junction.
2. A Request Table, or a Request pipe.
3. Storage, one of:
   - cheap: a chest with a Basic pipe as default route, plus a Provider pipe;
   - bulk: a Mk1 chassis with a Polymorphic ItemSink on a drawer controller,
     plus a Provider pipe or module;
   - a Basic pipe on each drawer or barrel.

**Machine rows**
- A crafting pipe, or a chassis with Crafting modules, on each machine, plus a
  provider or default route for outputs.
- Put **8–10 recipes at most** on one machine.
- Recipes that are requested in bulk (motors, pumps) get their own machine.
- Copy the crafting module to a second machine to run in parallel.
- Programmed circuits: give each machine one circuit number, and run the
  no-circuit recipes on separate machines, or recipes clash.

**Fluids in crafting**
- Fluids can be inputs, through the Fluid Crafting upgrade and fluid
  satellites.
- Fluids never link in a crafting chain: LP doesn't craft a fluid on request.
  Keep fluid stock with extractors or suppliers, or use cells.

**Other warnings**
- Requests can't be cancelled; breaking the pipes involved, or reloading the
  world, clears them.
- Satellite numbers are hard to manage in big builds; log them as
  "[machine] [circuit] [satellite] [fluid satellite]", e.g.
  "Assembler C24 S12 F5".

**Logistics Crafting Table**: LP's Molecular Assembler, set to one recipe. A
crafting pipe with the same recipe must sit on it. GregTech tools need the
Fuzzy variant and fuzzy upgrades. It's expensive.

### Layout rules for the library

- A provider, supplier, crafting or chassis pipe goes **against** the inventory
  it serves. Keep one inventory per pipe (with two, it picks one; it can be
  turned in game).
- Basic pipes join everything into one network; Unrouted Transport for long
  runs.
- LP's blocks are `<Machine>`s:
  - Logistics Power Junction (LV);
  - Logistics Security Station, Logistics Crafting Table, Logistics Fuzzy
    Crafting Table, Logistics Statistics Table, Logistics RF Power Provider (MV);
  - Soldering Station (LV).

  The Logistics EU Power Provider has no recipe in this pack.

## Drawers, barrels and chests (*code*, the pack's configs)

- **Storage Drawers**: a drawer has 5 upgrade slots. Capacity = the block's
  base stacks × the **sum** of its storage upgrades' multipliers (II ×2, III ×4,
  IV ×8, V ×16, VI ×32, VII ×64, VIII ×128; ×1 with none):
  `drawerStacks(base, [levels])`. Void, status, redstone, lock, concealment,
  quantify and personal upgrades and keys are in `STORAGE_ITEMS`.
- **Drawer Controller**: links touching drawers, trim and Controller Slaves
  within **4** blocks of it on each axis, up to **50** drawers
  (`StorageDrawers.cfg`). Insert into the controller (or a slave) and items go
  to the drawers that hold them. One storage bus or LP pipe on a controller
  reaches every linked drawer; the wiki warns this lags with AE2.
- **JABBA barrel**: one item type, 64 stacks × (1 + storage slots used).
  Structural upgrades MK1–MK14 (wood, copper, iron, bronze, steel, aluminium,
  stainless, titanium, tungstensteel, chrome, iridium, osmium, neutronium,
  black plutonium) give 2^L − 1 core slots; apply them in order. Storage
  upgrades use 1, 3, 9 ... 6,561 slots; BSpace and void use 2, redstone and
  hopper 1 (`barrelSize(level)`).
- **Iron Chests and Iron Tanks**: upgrade items change a placed chest or tank to
  the next kind and keep the contents.

## Deprecated and uncraftable (*code*, checked in game)

Not to plan with; `deprecated` / `uncraftable` on `MACHINES` and `ME_PARTS`,
and the Structure warns when one is placed:
- **Deprecated**: Essentia Discretizer (IV recipe, but replaced: since 2.9.0
  Thaumic Energistics gives essentia its own ME channel), ME Infusion
  Interface, ME Thaumatorium Interface, ME Infusion Pattern Terminal
  (ae2thing), and Thaumic Energistics' Essentia Level Emitter, Essentia
  Terminal, Essentia Storage Monitor and Essentia Conversion Monitor.
- **No recipe in the pack**: Fluix Mana Pool, ME Wireless Connector Terminal.

## Items a schematic can't hold

`STORAGE_ITEMS` lists 214 items a design can't place but a plan needs: AE2
cards and cells (items, fluid, essentia, mana, spatial), LP modules, chassis
and upgrades, and drawer, barrel, chest and tank upgrades. Each has its
in-game name, `stage` and `rule`. `storageItems({ kind, mod, stage })`
filters them, so "what can I use at HV" is
`storageItems({ stage: "HV" })`. `STORAGE_RULES` repeats this file's
code-checked rules as data. Write the chosen items into the design's notes.

## What the library places, and how it pastes

| | Matter Manipulator | WorldEdit (`Export WorldEdit`) | Schematica printer |
| --- | --- | --- | --- |
| AE2 cables and parts | yes (confirmed) | should | no |
| Logistics Pipes | no: the pipes come out empty | **yes (confirmed)** | no |
| Chests, drawers, tanks, machines | yes | yes | yes |

- AE2 parts and Logistics Pipes are saved by numeric item id, and a world
  upgraded from an older GTNH has different ids. Before exporting for such a
  world, click **Target world…** under the view and pick its `level.dat`.
- Not saved: AE2 part settings, cards, P2P links, patterns; LP modules,
  upgrades, recipes and satellite numbers. Everything pastes with defaults.
