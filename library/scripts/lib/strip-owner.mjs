// The dumpers place every block as a FakePlayer called "[Minecraft]" (UUID
// 41c82c87-7afb-4024-ba57-13d2c99cae77). Its name and UUID are taken out of
// tile data before it reaches the library, so an exported machine has no
// owner (as if placed by whoever pastes it) instead of belonging to the fake
// player: locked to it, or (GregTech wireless) on its energy network.
// Used by scripts/build-catalog.mjs and scripts/build-multiblocks.mjs.
const OWNER_KEY = /^(owner|tileOwner|Owner|cbOwner|ownerId|ownerUuid|ownerName|OwnerName|owner_uid|playerName|login|WITCPlacer|_name)$/;

/** Removes the dump's fake owner wherever it appears in SNBT text. */
export function stripOwner(text) {
  // key:"[Minecraft]" / key:"<uuid>" pairs at any depth
  // (Gendustry even names the key after the owner: "[Minecraft]_name".)
  let t = text.replace(/(,?)((?:\[Minecraft\])?[A-Za-z_.]+):"(\[Minecraft\]|41c82c87-7afb-4024-ba57-13d2c99cae77)"(,?)/g, (_, a, k, v, b) => (a && b ? "," : ""));
  // owner compounds left empty, and owner keys holding nothing else
  t = t.replace(/(,?)([A-Za-z_]+):\{\}(,?)/g, (m, a, k, b) => (OWNER_KEY.test(k) ? (a && b ? "," : "") : m));
  return t.replace(/\{,/g, "{").replace(/,\}/g, "}").replace(/\[0:\{\}\]/g, "[]");
}

/** True if text still names the fake owner anywhere. */
export const hasFakeOwner = text => /\[Minecraft\]|41c82c87-7afb-4024-ba57-13d2c99cae77/.test(text);
