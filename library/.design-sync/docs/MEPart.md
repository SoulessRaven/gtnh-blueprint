---
category: Placement
---
Puts an Applied Energistics 2 part on one side of a block inside a `<Structure>`: on the `<MECable>` that runs through that block, or on its own. A dual interface or storage bus can sit flat against a machine with no cable behind it. 58 parts: AE2's own, AE2 Fluid Crafting's, Thaumic Energistics' and ae2thing's.

- `at`: the block the part sits in. `side`: the side it faces (`"north"`, `"up"`...). A terminal on `"north"` is read from the north; an import bus on `"down"` pulls from the block below; a storage bus on `"east"` reads the chest to its east.
- `part`, by its in-game name:
  - Terminals and panels: `"ME Terminal"`, `"ME Crafting Terminal"`, `"ME Pattern Terminal"`, `"ME Processing Pattern Terminal"`, `"ME Interface Terminal"`, `"ME Level Terminal"`, the storage, throughput and conversion monitors, and the three illuminated panels.
  - Buses: `"ME Import Bus"`, `"ME Export Bus"`, `"ME Storage Bus"`, `"ME Fluid Import Bus"`, `"ME Fluid Export Bus"`, `"ME Fluid Storage Bus"`.
  - Interfaces: `"ME Interface"`, `"ME Dual Interface"` (items and fluids).
  - Planes, P2P tunnels and emitters: the annihilation and formation planes (item and fluid), `"P2P Tunnel - ME"` (also Items, Fluids, Redstone, EU, GregTech, Interface...), `"ME Level Emitter"`, toggle buses, quartz fiber, cable anchor.
  - Thaumic Energistics: `"Essentia Import Bus"`, `"Essentia Export Bus"`, `"Essentia Storage Bus"`, `"Essentia Level Emitter"`, `"Essentia Terminal"`, `"Arcane Crafting Terminal"`, `"Vis Relay Interface"`, the essentia storage and conversion monitors.
  - ae2thing: `"ME Mana Import Bus"`, `"ME Mana Export Bus"`, `"ME Infusion Pattern Terminal"`, `"ME Wireless Connector Terminal"`, `"ME Thaumatorium Interface"`.

  `GtnhBlueprint.ME_PARTS` lists every one with its `stage`; `findMEPart(name)` looks one up.
- Dense cable (dense smart, dense covered) takes no parts: the Structure warns. Run a normal cable off the dense line to the part.
- Two parts on the same side: the later one wins. A part and a cable in the same block become one cable bus, whichever comes first.
- The part's settings (filters, priority, cards, P2P links) are not saved; it starts with AE2's defaults. Write them in the design's notes. `STORAGE-NETWORKS.md` has the network rules (channels, subnets, P2P, autocrafting).
- Don't plan with the deprecated parts: the Essentia Level Emitter, Essentia Terminal and the two essentia monitors (since 2.9.0 essentia has its own ME channel, so the normal terminals and buses handle it), and ae2thing's ME Thaumatorium Interface and ME Infusion Pattern Terminal. `ME_PARTS` marks them `deprecated`; the ME Wireless Connector Terminal is `uncraftable` (no recipe in this pack). The Structure warns when one is placed. ae2thing's universal buses are not registered in 2.9.2.
- Cards: `cardsFor("ExportBus")` (an `ME_PARTS` name, or a machine or cell key) lists the cards a part takes and how many; `STORAGE_ITEMS` has every card with its stage. Plan them in the notes.

```tsx
<Structure name="Storage bus wall" size={[5, 3, 3]}>
  <Machine machine="Iron Chest" at={[1, 1, 0]} to={[3, 1, 0]} facing="south" />
  <MECable path={[[0, 1, 1], [4, 1, 1]]} />
  <MEPart at={[1, 1, 1]} side="north" part="ME Storage Bus" />
  <MEPart at={[2, 1, 1]} side="north" part="ME Storage Bus" />
  <MEPart at={[3, 1, 1]} side="north" part="ME Storage Bus" />
  <MEPart at={[2, 1, 1]} side="up" part="ME Terminal" />
</Structure>
```
