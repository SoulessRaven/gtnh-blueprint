// Storage items a design cannot place but a plan has to count: AE2 cards and
// cells, LP modules, chassis and upgrades, drawer / barrel / chest / tank
// upgrades. scripts/extract-storage-items.py writes generated/storage-items.json
// from the mods' lang files and configs, the stages from tiers.json, and the
// numbers read from the mods' code.

import data from "./generated/storage-items.json";
import { STAGES, stageIndex, type Stage } from "./catalog";

export type StorageItemKind = "card" | "cell" | "module" | "chassis" | "upgrade" | "tool";

export interface CellSize {
  /** Total bytes. */
  bytes: number;
  /** Most types it holds. */
  types: number;
  /** Bytes each stored type costs. */
  perType?: number;
  /** Units per byte: 8 items, 2,048 L, 2 essentia or 500 mana. */
  unitsPerByte: number;
  unit: "items" | "L" | "essentia" | "mana";
  /** Units it holds when it holds one type. */
  oneType?: number;
}

export interface StorageItem {
  /** "mod:name@meta", as in tiers.json and NEI. */
  key: string;
  name: string;
  mod: string;
  kind: StorageItemKind;
  /** Earliest stage that can make it (`STAGES`). null: no recipe reaches it. */
  stage: Stage | null;
  /** True when the recipe dump has no recipe for it. */
  noRecipe?: boolean;
  /** What it does, in one or two sentences. */
  rule: string;
  /** AE2 cards: devices that take it and how many at most. A device is an
   * `ME_PARTS` name (e.g. "ExportBus") or a machine / cell key. */
  fits?: { device: string; max: number }[];
  cell?: CellSize;
  /** LP chassis: module slots. JABBA core upgrade: core slots it uses. */
  slots?: number;
  /** Storage Drawers storage upgrade: its multiplier. */
  multiplier?: number;
  /** JABBA structural upgrade: level and the core slots it gives. */
  level?: number;
  coreSlots?: number;
}

export interface StorageRule {
  system: string;
  topic: string;
  text: string;
}

export const STORAGE_ITEMS: readonly StorageItem[] = data.items as StorageItem[];
export const STORAGE_RULES: readonly StorageRule[] = data.rules;
/** Upgrade slots per AE2 device ("cell" for any item cell). */
export const UPGRADE_SLOTS: Readonly<Record<string, number>> = data.upgradeSlots;
/** Pack config: JABBA stacks per barrel and top structural level; drawer controller range and drawer cap. */
export const STORAGE_CONFIG = { jabba: data.jabba, drawers: data.drawers } as const;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** An item by key ("appliedenergistics2:item.ItemMultiMaterial@27") or name ("Capacity Card"). */
export function storageItem(keyOrName: string): StorageItem | undefined {
  const n = norm(keyOrName);
  return STORAGE_ITEMS.find(i => i.key === keyOrName) ?? STORAGE_ITEMS.find(i => norm(i.name) === n);
}

/** Items of a kind and/or mod that can be made by `stage` (all stages when omitted). */
export function storageItems(opts: { kind?: StorageItemKind; mod?: string; stage?: Stage | number } = {}): StorageItem[] {
  const max = opts.stage === undefined ? STAGES.length - 1 : stageIndex(opts.stage);
  return STORAGE_ITEMS.filter(i =>
    (!opts.kind || i.kind === opts.kind) &&
    (!opts.mod || i.mod === opts.mod) &&
    (opts.stage === undefined || (i.stage !== null && stageIndex(i.stage) <= max)));
}

/** AE2 cards a device takes, with the most of each. `device` is an ME part name or a machine / cell key. */
export function cardsFor(device: string): { card: StorageItem; max: number }[] {
  const out: { card: StorageItem; max: number }[] = [];
  for (const card of STORAGE_ITEMS) for (const f of card.fits ?? []) if (f.device === device) out.push({ card, max: f.max });
  return out;
}

/** Units an AE cell holds when `types` types share it evenly (1 by default). */
export function cellCapacity(keyOrName: string, types = 1): number | undefined {
  const c = storageItem(keyOrName)?.cell;
  if (!c || types < 1 || types > c.types) return undefined;
  const free = c.bytes - types * (c.perType ?? 0);
  return free > 0 ? free * c.unitsPerByte : 0;
}

/** Stacks one drawer slot holds: base stacks × the sum of its storage
 * upgrades' multipliers (×1 with none). Levels are 2..8, as on the
 * upgrade items (StorageDrawers:upgrade@level). At most 5 upgrades. */
export function drawerStacks(baseStacks: number, upgradeLevels: number[] = []): number {
  const mult = upgradeLevels.slice(0, 5).reduce((sum, lv) => sum + (storageItem(`StorageDrawers:upgrade@${lv}`)?.multiplier ?? 0), 0);
  return baseStacks * (mult || 1);
}

/** JABBA barrel: core slots at a structural level (0 to STORAGE_CONFIG.jabba.maxLevel) and stacks with
 * `storageSlots` of those slots used by storage upgrades. */
export function barrelSize(structuralLevel: number, storageSlots?: number): { coreSlots: number; stacks: number } {
  const level = Math.min(Math.max(0, structuralLevel), data.jabba.maxLevel ?? structuralLevel);
  const coreSlots = 2 ** level - 1;
  const used = Math.min(storageSlots ?? coreSlots, coreSlots);
  return { coreSlots, stacks: data.jabba.stacks * (1 + used) };
}
