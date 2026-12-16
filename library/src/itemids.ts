// Numeric item ids inside tile data, per world.
//
// A schematic names its blocks (SchematicaMapping), so blocks paste right in
// any world. Some mods' tile data stores an item by its numeric id instead:
// AE2's cable bus keeps each part as an item stack ("def:<side>": {id, ...}),
// and a Logistics Pipes pipe keeps its kind as "pipeId". Forge hands out those
// numbers per world, when the world is made: two GTNH 2.9.2 worlds can
// disagree (10,337 of 11,599 item ids differed between two worlds checked).
// Cells hold a fresh GTNH 2.9.2 world's ids; picking a world's level.dat (the
// Structure's "Target world" button, setWorldItemIds) rewrites them to that
// world's at export.
import { decode } from "./core/nbt.js";

/** Item registry name -> id in a fresh GTNH 2.9.2 world (what cells' tile text holds). */
const DEFAULT = new Map<string, number>();
const NAME_OF = new Map<number, string>();
/** Registers the id a cell's tile text uses for an item (ae2.ts, logistics.ts). */
export function defaultItemId(name: string, id: number) {
  DEFAULT.set(name, id);
  NAME_OF.set(id, name);
}

export interface WorldItemIds { world: string; ids: Record<string, number> }
const STORE = "gtnh-blueprint:world-item-ids";
let current: WorldItemIds | null = (() => {
  try { const s = globalThis.localStorage?.getItem(STORE); return s ? JSON.parse(s) as WorldItemIds : null; } catch { return null; }
})();
const listeners = new Set<() => void>();

/** The registry name of an item id as cells' tile text holds it (a fresh GTNH 2.9.2 world's), if known. */
export function itemIdName(id: number): string | undefined { return NAME_OF.get(id); }

type Tagged = { __tag: number; value: number };
/** The item ids in parsed tile data (AE2 cable bus stacks, Logistics Pipes pipeId), as it holds them. */
export function tileItemIds(tile: Record<string, unknown>): number[] {
  const out: number[] = [];
  if (tile.id === "BlockCableBus") {
    for (const [k, v] of Object.entries(tile)) {
      if (!k.startsWith("def:") || !v || typeof v !== "object") continue;
      const id = (v as Record<string, Tagged>).id;
      if (id && typeof id.value === "number") out.push(id.value);
    }
  } else if (tile.id === "logisticspipes.pipes.basic.LogisticsTileGenericPipe") {
    const p = tile.pipeId as Tagged | undefined;
    if (p && typeof p.value === "number") out.push(p.value);
  }
  return out;
}

/** The world whose item ids exports use, or null for a fresh GTNH 2.9.2 world's. */
export function worldItemIds(): WorldItemIds | null { return current; }
export function onWorldItemIds(f: () => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }
export function setWorldItemIds(w: WorldItemIds | null) {
  current = w;
  try { if (w) globalThis.localStorage?.setItem(STORE, JSON.stringify(w)); else globalThis.localStorage?.removeItem(STORE); } catch { /* storage blocked: keep it for this page */ }
  listeners.forEach(f => f());
}

/** Reads a world's level.dat (gzipped NBT): its name and the item ids of the items tile data uses. */
export async function readLevelDat(file: Blob): Promise<WorldItemIds> {
  const stream = file.stream().pipeThrough(new DecompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const { value: root } = decode(bytes) as { value: Record<string, any> };
  const entries: { K: string; V: { value: number } }[] = root.FML?.ItemData?.value ?? [];
  if (!entries.length) throw new Error("no FML item ids in this file (pick the level.dat in the world's save folder)");
  const ids: Record<string, number> = {};
  for (const e of entries) {
    if (typeof e.K !== "string" || e.K[0] !== "\u0002") continue;
    const name = e.K.slice(1);
    if (DEFAULT.has(name)) ids[name] = e.V.value;
  }
  return { world: String(root.Data?.LevelName ?? "world"), ids };
}

/** An item id from cell tile text (fresh-world numbering) in the chosen world's numbering. */
export function worldId(id: number): number {
  if (!current) return id;
  const name = NAME_OF.get(id);
  return name !== undefined ? current.ids[name] ?? id : id;
}

/** Rewrites the item ids in parsed tile data (AE2 cable bus stacks, Logistics Pipes pipeId) to the chosen world's. */
export function remapTileItemIds(tile: Record<string, unknown>): void {
  if (!current) return;
  if (tile.id === "BlockCableBus") {
    for (const [k, v] of Object.entries(tile)) {
      if (!k.startsWith("def:") || !v || typeof v !== "object") continue;
      const id = (v as Record<string, Tagged>).id;
      if (id && typeof id.value === "number") id.value = worldId(id.value);
    }
  } else if (tile.id === "logisticspipes.pipes.basic.LogisticsTileGenericPipe") {
    const p = tile.pipeId as Tagged | undefined;
    if (p && typeof p.value === "number") p.value = worldId(p.value);
  }
}
