import { hasInvItem } from "./inventory.js";

export function findCompletableQuestsAtNpc(save, npcId, worldData) {
  const active = save.world.quests?.active || [];
  const matches = [];
  for (const q of active) {
    const tpl = worldData.questsById[q.id];
    if (!tpl) continue;
    if (tpl.type === "deliver_item" && npcId === q.recipient && hasInvItem(save.player, tpl.item_id)) {
      matches.push({ active: q, tpl });
    } else if (
      (tpl.type === "find_item" || tpl.type === "fetch_action") &&
      npcId === tpl.giver &&
      hasInvItem(save.player, tpl.item_id)
    ) {
      matches.push({ active: q, tpl });
    }
  }
  return matches;
}

export function getNpcQuestHints(save, npcId, worldData, lang, { includeDesc = false } = {}) {
  const npcState = save.world.npcs?.[npcId];
  if (save.world.active_scroll || npcState?.alive === false) {
    return { available_quests: [], completable_quests: [] };
  }

  const dailyUsage = save.world.quests?.quests_daily_usage || {};
  const activeIds = new Set((save.world.quests?.active || []).map((q) => q.id));

  const completable_quests = findCompletableQuestsAtNpc(save, npcId, worldData)
    .filter(({ tpl }) => (dailyUsage[tpl.id] ?? 0) < tpl.daily_limit)
    .map(({ tpl }) => ({
      id: tpl.id,
      name: tpl.name[lang] ?? tpl.name.zh,
    }));

  const available_quests = (worldData.quests || [])
    .filter((q) => q.giver === npcId && !activeIds.has(q.id) && (dailyUsage[q.id] ?? 0) < q.daily_limit)
    .map((q) => {
      const entry = {
        id: q.id,
        name: q.name[lang] ?? q.name.zh,
      };
      if (includeDesc) {
        entry.desc = q.desc?.[lang] ?? q.desc?.zh ?? "";
      }
      return entry;
    });

  return { available_quests, completable_quests };
}
