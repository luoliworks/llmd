/**
 * Inventory helper utilities.
 */

export function findInvItem(player, itemId) {
  return (player.inventory || []).find((entry) => entry.id === itemId) ?? null;
}

export function hasInvItem(player, itemId, qty = 1) {
  const entry = findInvItem(player, itemId);
  return Boolean(entry && entry.qty >= qty);
}

export function addInvItem(player, itemId, qty = 1, extra = {}) {
  if (!Array.isArray(player.inventory)) {
    player.inventory = [];
  }
  const existing = findInvItem(player, itemId);
  if (existing && extra.charges === undefined) {
    existing.qty += qty;
    if (extra.undroppable) existing.undroppable = true;
    return existing;
  }
  const item = { id: itemId, qty, ...extra };
  player.inventory.push(item);
  return item;
}

export function removeInvItem(player, itemId, qty = 1) {
  if (!Array.isArray(player.inventory)) return false;
  const idx = player.inventory.findIndex((entry) => entry.id === itemId);
  if (idx === -1) return false;
  const entry = player.inventory[idx];
  if (entry.qty < qty) return false;
  entry.qty -= qty;
  if (entry.qty <= 0) {
    player.inventory.splice(idx, 1);
  }
  return true;
}
