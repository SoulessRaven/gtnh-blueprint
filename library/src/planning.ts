// Storage planning: what the player can make at a stage, and a first plan for
// what they want to store. Rules are in STORAGE-PLANNING.md; numbers come from
// MACHINES (storage, stage), ME_PARTS, LOGISTICS_PIPES and STORAGE_ITEMS.

import { STAGES, stageIndex, type Stage } from "./catalog";
import { MACHINES, findMachine, type MachineInfo } from "./machines";
import { findMEPart } from "./ae2";
import { findLogisticsPipe } from "./logistics";
import { STORAGE_CONFIG, STORAGE_ITEMS, storageItem, type StorageItem } from "./storageItems";

export type StorageKind = "chest" | "bulk" | "fluid";
export type StorageNetwork = "none" | "lp" | "ae2";

/** A storage block the player can make, with what one block holds. */
export interface StorageOption {
  machine: MachineInfo;
  kind: StorageKind;
  stage: Stage;
  /** chest: slots; bulk: items of one type; fluid: litres. Without upgrades. */
  holds: number;
  /** bulk with upgrades (drawers, JABBA): items of one type at most at this stage, and the upgrades for it. */
  upgraded?: { holds: number; upgrades: { item: StorageItem; count: number }[] };
}

// Mods whose storage isn't for planning: shared ender inventories, the smeltery's tank,
// and blocks with no stage (creative, debug, loot-only).
const SKIP_MODS = new Set(["EnderStorage", "TConstruct"]);
const kindOf = (m: MachineInfo): StorageKind | undefined =>
  !m.storage ? undefined : m.storage.litres ? "fluid" : m.storage.items || m.storage.drawers ? "bulk" : m.storage.slots ? "chest" : undefined;

function stageNum(stage: Stage | number): number {
  const s = stageIndex(stage);
  if (s < 0) throw new Error(`unknown stage "${stage}" (use ${STAGES.join(", ")})`);
  return s;
}
const at = (i: StorageItem | undefined, s: number) => !!i && i.stage !== null && stageIndex(i.stage) <= s;
const ok = (m: MachineInfo | undefined, s: number): m is MachineInfo => !!m && m.stage !== undefined && m.stage <= s && !m.deprecated && !m.uncraftable;

/** Storage Drawers storage upgrades the player can make at stage s, best first. */
function drawerUpgrades(s: number) {
  return [8, 7, 6, 5, 4, 3, 2].map(lv => storageItem(`StorageDrawers:upgrade@${lv}`)).filter(i => at(i, s)) as StorageItem[];
}
/** Items one drawer slot holds with up to 5 of the best upgrade, and the fewest upgrades to hold `need`. */
function drawerFit(baseStacks: number, s: number, need?: number) {
  const ups = drawerUpgrades(s);
  const per = baseStacks * 64;
  if (!ups.length || (need !== undefined && need <= per)) return { holds: per, upgrades: [] as { item: StorageItem; count: number }[] };
  // The cheapest upgrade (lowest stage, then lowest level) that holds `need` with at most 5; else 5 of the best.
  let use = ups[0], k = 5;
  if (need !== undefined) {
    const fits = ups.map(u => ({ u, k: Math.ceil(need / per / u.multiplier!) })).filter(x => x.k <= 5)
      .sort((a, b) => stageIndex(a.u.stage!) - stageIndex(b.u.stage!) || a.u.multiplier! - b.u.multiplier! || a.k - b.k);
    if (fits.length) { use = fits[0].u; k = fits[0].k; }
  }
  return { holds: per * k * use.multiplier!, upgrades: [{ item: use, count: k }] };
}
/** JABBA: highest structural level and the core upgrades the player can make at stage s, and what fills `need`. */
function barrelFit(s: number, need?: number) {
  const structural = STORAGE_ITEMS.filter(i => i.key.startsWith("JABBA:upgradeStructural@") && at(i, s)).sort((a, b) => a.level! - b.level!);
  let top = 0;
  for (const st of structural) if (st.level === top + 1) top++; else break;
  const cores = STORAGE_ITEMS.filter(i => i.key.startsWith("JABBA:upgradeCore@") && /^Storage upgrade/i.test(i.name) && at(i, s))
    .sort((a, b) => b.slots! - a.slots!);
  const maxSlots = 2 ** top - 1;
  const base = STORAGE_CONFIG.jabba.stacks * 64;
  const wantSlots = need === undefined ? maxSlots : Math.min(maxSlots, Math.max(0, Math.ceil(need / base) - 1));
  let level = 0;
  while (2 ** level - 1 < wantSlots) level++;
  const upgrades: { item: StorageItem; count: number }[] = structural.filter(st => st.level! <= level).map(item => ({ item, count: 1 }));
  let left = wantSlots;
  for (const c of cores) { const n = Math.floor(left / c.slots!); if (n) { upgrades.push({ item: c, count: n }); left -= n * c.slots!; } }
  const used = wantSlots - left;
  return { holds: base * (1 + used), upgrades };
}

/** Storage blocks the player can make by `stage`, best first within each kind. `mods`: only these mod ids. */
export function storageOptions(stage: Stage | number, opts: { kind?: StorageKind; mods?: string[] } = {}): StorageOption[] {
  const s = stageNum(stage);
  const out: StorageOption[] = [];
  for (const m of MACHINES) {
    const kind = kindOf(m);
    if (!kind || !ok(m, s) || SKIP_MODS.has(m.mod) || (opts.kind && kind !== opts.kind) || (opts.mods && !opts.mods.includes(m.mod))) continue;
    const st = m.storage!;
    const holds = kind === "fluid" ? st.litres! : kind === "chest" ? st.slots! : st.items ?? st.drawers! * st.stacks! * 64;
    const o: StorageOption = { machine: m, kind, stage: STAGES[m.stage!], holds };
    if (kind === "bulk" && st.drawers === 1 && m.mod.startsWith("StorageDrawers")) o.upgraded = drawerFit(st.stacks!, s);
    if (m.key === "JABBA:barrel@0") o.upgraded = barrelFit(s);
    out.push(o);
  }
  return out.sort((a, b) => a.kind.localeCompare(b.kind) || (b.upgraded?.holds ?? b.holds) - (a.upgraded?.holds ?? a.holds) || stageIndex(a.stage) - stageIndex(b.stage));
}

/** What to store. Amounts are totals; give `stage` as a name ("MV") or an index. */
export interface StorageNeed {
  stage: Stage | number;
  /** Mixed items: how many different item types, and roughly how many of each (default 256). */
  itemTypes?: number;
  itemsPerType?: number;
  /** Items kept in bulk, one type each (ores, dusts, ingots...). */
  bulk?: { name?: string; amount: number }[];
  /** Fluids, one tank each. */
  fluids?: { name?: string; litres: number }[];
  /** "auto" (default) picks by stage; or force one. */
  network?: "auto" | StorageNetwork;
  /** Only use storage blocks from these mod ids (e.g. ["minecraft", "IronChest", "StorageDrawers", "gregtech"]). */
  mods?: string[];
}

/** One line of a plan: something to place (`block`, `part`, `pipe`) or to make and put in (`item`). */
export interface PlanLine {
  /** What to pass to <Machine machine>, <MEPart part>, <LogisticsPipe pipe>, or an item name. */
  name: string;
  key: string;
  count: number;
  place: "block" | "part" | "pipe" | "item";
  stage: Stage | null;
  for: string;
}

export interface StoragePlan {
  stage: Stage;
  network: StorageNetwork;
  why: string;
  lines: PlanLine[];
  /** What the plan holds. */
  holds: { itemTypes: number; items: number; litres: number };
  notes: string[];
}

const stageOf = (n: number | undefined | null): Stage | null => (n === undefined || n === null ? null : STAGES[n]);

/**
 * A first storage plan for a stage: which blocks, how many, and the items a
 * schematic can't hold (cells, modules, upgrades). It picks the lowest-stage
 * option that does the job in the fewest blocks; check it against what the
 * player has and adjust. Layout is left to the design.
 */
export function planStorage(need: StorageNeed): StoragePlan {
  const s = stageNum(need.stage);
  const lines: PlanLine[] = [];
  const notes: string[] = [];
  const holds = { itemTypes: 0, items: 0, litres: 0 };
  const add = (place: PlanLine["place"], name: string, key: string, count: number, stage: Stage | null, why: string) => {
    if (count <= 0) return;
    const l = lines.find(x => x.key === key && x.for === why);
    if (l) l.count += count; else lines.push({ name, key, count, place, stage, for: why });
  };
  const addMachine = (m: MachineInfo, count: number, why: string) => add("block", m.display, m.key, count, stageOf(m.stage), why);
  const addItem = (i: StorageItem, count: number, why: string) => add("item", i.name, i.key, count, i.stage, why);

  // Network: none before both systems' cores exist; LP until EV (the wiki's advice), then AE2.
  const aeCore = ["ME Controller", "ME Drive", "Energy Acceptor"].map(n => findMachine(n));
  const aeOk = aeCore.every(m => ok(m, s)) && (findMEPart("ME Terminal")?.stage ?? 99) <= s && STORAGE_ITEMS.some(i => i.kind === "cell" && i.cell?.unit === "items" && at(i, s));
  const lpOk = ["Provider Logistics Pipe", "Logistics Request Table", "Basic Logistics Pipe"].every(n => (findLogisticsPipe(n)?.stage ?? 99) <= s)
    && ok(findMachine("LogisticsPipes:logisticsSolidBlock@1"), s);
  let network: StorageNetwork, why: string;
  const want = need.network ?? "auto";
  if (want === "ae2" && !aeOk) throw new Error(`AE2 storage needs MV-HV parts (controller, drive, terminal, a cell): not all can be made at ${STAGES[s]}`);
  if (want === "lp" && !lpOk) throw new Error(`Logistics Pipes storage needs a provider pipe, request table and power junction: not all can be made at ${STAGES[s]}`);
  if (want !== "auto") { network = want; why = "chosen"; }
  else if (s >= stageIndex("EV") && aeOk) { network = "ae2"; why = "EV and later: AE2 (the wiki calls it the EV-age system; cells and channels scale best)"; }
  else if (lpOk) { network = "lp"; why = `${STAGES[s]}: Logistics Pipes, the cheaper early system (provider pipe and request table from MV); AE2 becomes the step up at EV`; }
  else if (aeOk) { network = "ae2"; why = `${STAGES[s]}: AE2 parts are available, Logistics Pipes' are not`; }
  else { network = "none"; why = `${STAGES[s]}: no item network yet (LP's provider pipe and AE2 both need MV); plain storage, sorted by hand or with hoppers and pipes`; }

  const opts = storageOptions(s, { mods: need.mods });
  const chests = opts.filter(o => o.kind === "chest");
  const tanks = opts.filter(o => o.kind === "fluid");
  const bulkOpts = opts.filter(o => o.kind === "bulk");
  let inventories = 0; // blocks an LP chassis or AE2 storage bus serves
  let drawers = 0;     // drawer blocks: served through a Drawer Controller

  // Mixed items.
  const types = need.itemTypes ?? 0;
  const per = need.itemsPerType ?? 256;
  if (types > 0) {
    holds.itemTypes += types; holds.items += types * per;
    if (network === "ae2") {
      const cells = STORAGE_ITEMS.filter(i => i.kind === "cell" && i.cell?.unit === "items" && i.cell.types >= 63 && at(i, s) && i.cell.perType);
      let best: { cell: StorageItem; n: number } | undefined;
      for (const cell of cells) {
        const c = cell.cell!;
        let n = Math.ceil(types / c.types);
        for (;;) { const t = Math.ceil(types / n); if (t * per <= (c.bytes - t * c.perType!) * c.unitsPerByte) break; n++; }
        if (!best || n < best.n || (n === best.n && stageIndex(cell.stage!) < stageIndex(best.cell.stage!))) best = { cell, n };
      }
      if (best) {
        addItem(best.cell, best.n, `${types} item types, ~${per} each`);
        addMachine(findMachine("ME Drive")!, Math.ceil(best.n / 10), `${best.n} cells, 10 per drive`);
        const t = Math.ceil(types / best.n), c = best.cell.cell!;
        notes.push(`Cells: ${best.n} × ${best.cell.name}, about ${t} types each (limit: ${t >= c.types ? `${c.types} types per cell` : `bytes; each type costs ${c.perType} bytes plus 1 per 8 items`}). A bigger cell needs fewer when it can be made.`);
      }
    } else {
      const c = chests[0];
      if (c) {
        const slotsPer = Math.max(1, Math.ceil(per / 64));
        const n = Math.ceil(types * slotsPer / c.holds);
        addMachine(c.machine, n, `${types} item types, ${slotsPer} slot${slotsPer > 1 ? "s" : ""} each`);
        inventories += n;
      }
    }
  }

  // Bulk items: the lowest-stage block that holds each in one, else the biggest, several.
  for (const b of need.bulk ?? []) {
    holds.itemTypes += 1; holds.items += b.amount;
    const label = b.name ? `${b.name} (${b.amount.toLocaleString("en")})` : `bulk item (${b.amount.toLocaleString("en")})`;
    type Pick = { o: StorageOption; count: number; holds: number; upgrades: { item: StorageItem; count: number }[] };
    // All 1x1 drawers hold the same: plan the plain Oak Drawer when it is allowed.
    const plain = bulkOpts.some(o => o.machine.key === "StorageDrawers:fullDrawers1@0");
    const picks: Pick[] = bulkOpts.filter(o => o.machine.storage!.drawers === undefined
      || (o.machine.storage!.drawers === 1 && (!plain || !o.machine.mod.startsWith("StorageDrawers") || o.machine.key === "StorageDrawers:fullDrawers1@0"))).map(o => {
      if (o.upgraded) {
        const f = o.machine.key === "JABBA:barrel@0" ? barrelFit(s, b.amount) : drawerFit(o.machine.storage!.stacks!, s, b.amount);
        return { o, count: Math.ceil(b.amount / f.holds), holds: f.holds, upgrades: f.upgrades };
      }
      return { o, count: Math.ceil(b.amount / o.holds), holds: o.holds, upgrades: [] };
    });
    // One block if any can; then the lowest stage counting upgrades; then (when several blocks are needed)
    // the fewest; then drawers (cheapest, and a controller serves many), JABBA, GregTech.
    const eff = (p: Pick) => Math.max(stageIndex(p.o.stage), ...p.upgrades.map(u => stageIndex(u.item.stage!)));
    const pref = (p: Pick) => (p.o.machine.mod.startsWith("StorageDrawers") ? 0 : p.o.machine.mod === "JABBA" ? 1 : 2);
    const cost = (p: Pick) => p.count * 1000 + p.upgrades.reduce((n, u) => n + u.count, 0);
    picks.sort((a, c) => (a.count === 1 ? 0 : 1) - (c.count === 1 ? 0 : 1) || eff(a) - eff(c)
      || (a.count > 1 ? cost(a) - cost(c) : 0) || pref(a) - pref(c) || cost(a) - cost(c));
    const p = picks[0];
    if (!p) { notes.push(`No bulk storage for ${label} with these mods.`); continue; }
    addMachine(p.o.machine, p.count, label);
    for (const u of p.upgrades) addItem(u.item, u.count * p.count, label);
    if (p.o.machine.mod.startsWith("StorageDrawers")) drawers += p.count; else inventories += p.count;
  }

  // Fluids: the lowest-stage tank that holds each in one block.
  for (const f of need.fluids ?? []) {
    holds.litres += f.litres;
    const label = f.name ? `${f.name} (${f.litres.toLocaleString("en")} L)` : `fluid (${f.litres.toLocaleString("en")} L)`;
    const fit = tanks.filter(t => t.holds >= f.litres).sort((a, b) => stageIndex(a.stage) - stageIndex(b.stage) || a.holds - b.holds)[0];
    const t = fit ?? tanks[0];
    if (!t) { notes.push(`No tank for ${label} with these mods.`); continue; }
    const n = Math.ceil(f.litres / t.holds);
    addMachine(t.machine, n, label);
    if (network === "ae2") {
      const bus = findMEPart("ME Fluid Storage Bus");
      if (bus && (bus.stage ?? 99) <= s) add("part", bus.display, bus.item, n, stageOf(bus.stage), label);
    } else if (network === "lp") {
      for (const pn of ["Logistics Fluid Provider Pipe", "Logistics Fluid Insertion Pipe"]) {
        const pipe = findLogisticsPipe(pn);
        if (pipe && (pipe.stage ?? 99) <= s) add("pipe", pipe.display, pipe.item, n, stageOf(pipe.stage), label);
      }
    }
  }

  // Drawers share a controller: one access point for a network (range and cap from StorageDrawers.cfg).
  if (drawers) {
    const ctl = findMachine("StorageDrawers:controller@0");
    if (network !== "none" && ok(ctl, s)) {
      const n = Math.ceil(drawers / STORAGE_CONFIG.drawers.controllerMaxDrawers);
      addMachine(ctl, n, `links up to ${STORAGE_CONFIG.drawers.controllerMaxDrawers} touching drawers within ${STORAGE_CONFIG.drawers.controllerRange} blocks`);
      inventories += n;
    } else inventories += drawers;
  }

  // The network around it.
  if (network === "ae2") {
    const busFor = inventories;
    const bus = findMEPart("ME Storage Bus")!;
    if (busFor) add("part", bus.display, bus.item, busFor, stageOf(bus.stage), "one per chest, drawer controller or bulk block");
    for (const n of ["ME Controller", "Energy Acceptor"]) addMachine(findMachine(n)!, 1, "network core");
    const term = findMEPart("ME Crafting Terminal")!;
    add("part", term.display, term.item, 1, stageOf(term.stage), "access");
    const channels = lines.filter(l => l.key === findMachine("ME Drive")!.key || l.place === "part").reduce((n, l) => n + l.count, 0);
    notes.push(`About ${channels} channel devices: ${channels > 8 ? "use a controller, dense cable from it, and branches of at most 8 devices (STORAGE-NETWORKS.md)" : "one cable branch is enough"}.`);
    notes.push("Bulk blocks behind storage buses: on drawers, put one bus on a Drawer Controller rather than one per drawer.");
  } else if (network === "lp") {
    const ch = ["Logistics Chassis Mk2", "Logistics Chassis Mk1"].map(n => findLogisticsPipe(n)!).find(p => (p.stage ?? 99) <= s)!;
    if (inventories) add("pipe", ch.display, ch.item, inventories, stageOf(ch.stage), "one per inventory, on its side");
    const sinkMod = storageItem("LogisticsPipes:item.itemModule@4");      // Polymorphic ItemSink
    const provMod = [storageItem("LogisticsPipes:item.itemModule@501"), storageItem("LogisticsPipes:item.itemModule@500")].find(i => at(i, s));
    if (inventories && at(sinkMod, s)) addItem(sinkMod!, inventories, "in each chassis: accepts what the inventory already holds");
    if (inventories && provMod) addItem(provMod, inventories, "in each chassis: lets the network take items out");
    const table = findLogisticsPipe("Logistics Request Table")!;
    add("pipe", table.display, table.item, 1, stageOf(table.stage), "access and requests");
    const junction = findMachine("LogisticsPipes:logisticsSolidBlock@1")!;
    addMachine(junction, 1, "LP power, fed by a GregTech cable");
    const sink = storageItem("LogisticsPipes:item.itemModule@1");
    if (inventories && at(sink, s)) addItem(sink!, 1, "one ItemSink set to default route, on an overflow chest");
    notes.push("Join every chassis, the request table and the power junction with Basic Logistics Pipes (LogisticsPipe path).");
    notes.push("Each inventory needs a first item to make the Polymorphic ItemSink take that item; set those in game.");
  }
  notes.push("Settings, modules, cells and upgrades aren't saved in a schematic: list them in the design's notes.");
  return { stage: STAGES[s], network, why, lines, holds, notes };
}
