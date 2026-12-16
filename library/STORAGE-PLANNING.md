# Planning a storage system by stage (GTNH 2.9.2)

How to plan a player's storage for the stage they are at: which blocks, how
many, which network, and the items a schematic can't hold. The rules for
using AE2 and Logistics Pipes are in `STORAGE-NETWORKS.md`; this page is the
order to work in and what each stage offers.

## The steps

1. **Ask for the stage and what to store.** The stage is a GregTech tier
   (`STAGES`: Stone, Steam, LV, MV, HV, EV, IV...): "what I can make during each tier
   and what my machines allow". What to store: how many different items (a
   mixed store), which items in bulk and how many (ores, dusts, ingots,
   cobblestone), which fluids and how many litres. Ask which storage mods they
   use if they don't say; pass them as `mods`.
2. **Get a first plan**: `planStorage({ stage, itemTypes, itemsPerType, bulk,
   fluids, network, mods })`. It returns:
   - `network`: `"none"`, `"lp"` or `"ae2"`, and `why`;
   - `lines`: each block to place (`place: "block"`, a `<Machine machine>`
     name), AE2 part (`"part"`, an `<MEPart part>`), LP pipe (`"pipe"`, a
     `<LogisticsPipe pipe>`) or item to make and put in (`"item"`: cells,
     modules, upgrades), with `count`, `stage` and what it is `for`;
   - `holds` (item types, items, litres) and `notes`.
3. **Check it with the player.** It picks the lowest-stage option that does
   the job in the fewest blocks, preferring drawers, then JABBA barrels, then
   GregTech chests when stages tie. It doesn't know what the player already
   has, how much they like each mod, or the space. Change the inputs (`mods`,
   `network`) rather than editing lines by hand.
4. **Lay it out** with `<Machine>`, `<MECable>`/`<MEPart>` and
   `<LogisticsPipe>`, following `STORAGE-NETWORKS.md` (channels, controller
   shape, power, LP routing). The Structure warns about channel shortages,
   invalid controllers and deprecated or uncraftable blocks.
5. **Write the notes.** Cells, cards, modules, upgrades, filters, priorities
   and P2P links aren't saved in a schematic. List the plan's `item` lines and
   the settings in the design's notes so the player sets them up in game.

`storageOptions(stage, { kind, mods })` lists every storage block available
at a stage, best first: `kind` `"chest"` (slots), `"bulk"` (one item type;
drawers and barrels also give `upgraded`: the most with upgrades made by that
stage) or `"fluid"` (litres). `STORAGE_ITEMS` and `cardsFor`, `cellCapacity`,
`drawerStacks`, `barrelSize` size anything by hand.

## How it chooses

- **Network** (`network: "auto"`):
  - before MV, none: LP's provider pipe and request table and all of AE2 need
    MV. Plain chests, drawers and tanks, filled by hand, hoppers or pipes.
  - MV and HV, Logistics Pipes: the wiki calls LP "the best and cheapest
    option for early game".
  - EV and later, AE2: the wiki calls it the EV-age system.
  - Forcing `"ae2"` at MV/HV works (controller, drive and terminal are MV,
    the first item cells HV) and is a fair choice for a player who prefers it.
- **Mixed items**: chests, one slot per 64 items of each type, when there is no
  network or with LP; item cells in ME Drives with AE2 (the cell that needs the
  fewest, then the lowest stage; a type costs bytes, so many small types fill
  a cell's 63 type slots first).
- **Bulk items**: one block per item if any block holds it all, at the lowest
  stage counting its upgrades; otherwise the fewest blocks. Drawers share a
  Drawer Controller (up to 50 drawers within 4 blocks), so the network
  needs one chassis or storage bus for all of them.
- **Fluids**: the lowest-stage tank that holds each fluid in one block, else
  several of the biggest. LP adds a fluid provider and insertion pipe per
  tank; AE2 a fluid storage bus.
- **LP access**: one Logistics Chassis per inventory with a Polymorphic
  ItemSink (takes what the inventory already holds) and a Provider module;
  one ItemSink set to default route on an overflow chest; a Request Table and
  a Power Junction fed by a GregTech cable.
- **AE2 access**: a storage bus per chest, bulk block or drawer controller;
  controller, energy acceptor and a crafting terminal. The note counts the
  channel devices.

## What each stage offers

Computed from the pack's recipes and your world's items (`storageOptions`),
best per block. Drawer: one 1×1 drawer slot with 5 of the best storage upgrade
made by then. Barrel: JABBA with the highest structural level and storage
upgrades made by then.

| Stage | Best chest | Drawer | JABBA barrel | GregTech chest | Best tank | Network |
|---|---|---|---|---|---|---|
| Stone | Gold Barrel, 81 slots | 4,096 | 4,096 | - | Raintank 30,000 L | none |
| Steam | 81 | 81,920 | 262,144 | - | Aluminium Tank 96,000 L | none |
| LV | Dark Steel Chest / Barrel, 135 | 327,680 | 262,144 | Super Chest I 4M | Drum 256,000 L | none |
| MV | 135 | 2,621,440 | 1,048,576 | Super Chest II 8M | Super Tank II 8M L | LP |
| HV | 135 | 2,621,440 | 1,048,576 | Super Chest IV 32M | Super Tank IV 32M L | LP (AE2 possible) |
| EV | 135 | 2,621,440 | 16,777,216 | Super Chest V 64M | Quantum Tank I 128M L | AE2 |
| IV | 135 | 2,621,440 | 16,777,216 | Quantum Chest I 128M | Quantum Tank II 256M L | AE2 |
| UV | 135 | 2,621,440 | 67,108,864 | Quantum Chest III 512M | Quantum Tank III 512M L | AE2 |

Stages come from what the player's world already holds as well as recipes:
items found in the world (aluminium, for one) count from Stone, so some tanks
and upgrades appear earlier than the quest book suggests. Ask the player when
something looks early.

## Rules of thumb (from the pack's data)

- **Stone Age**: chests and plain drawers or barrels; storage upgrades come
  with Steam.
- **Early (Steam, LV)**: chests for mixed items, drawers with storage upgrades
  for bulk; a Drawer Controller gives one insertion point. A GregTech Super
  Chest I (LV) holds 4 million of one item.
- **LP (MV, HV)**: route everything through chassis on chests and on the drawer
  controller; keep the default-route ItemSink on an overflow chest so nothing
  stalls. Crafting pipes start at MV.
- **AE2 (EV on)**: cells for many types, storage buses on drawer controllers
  and GregTech chests for bulk (one channel each); dense cable from the
  controller, branches of at most 8 devices.
- **Fluids**: GregTech Super Tanks from MV, Quantum Tanks from EV; Railcraft
  tanks are multiblocks (`litresPerBlock` × outer size) when one tank must
  hold a lot.
- Skip anything marked `deprecated` or `uncraftable` (the Structure warns).
