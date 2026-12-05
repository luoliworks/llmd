import {
  adjustNpcAffinity,
  getAffinityDeltaHint,
  getAffinityTier,
  getAffinityTierLabel,
} from "../affinity.js";
import { getItemName, getNpcName, getNpcTemplate, isNpcInWorldRoom } from "../data.js";
import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { findInvItem, removeInvItem } from "../inventory.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { touchSpotlight } from "../scroll.js";
import { persistSave } from "../storage.js";
import { advanceTime } from "../time.js";

function clampObedience(val) {
  return Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
}

export function handleGift({ args, save, worldData, config, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot give gifts while in combat.",
      "Finish or flee combat first."
    );
  }

  const npcId = args[0];
  const itemId = args[1];
  if (!npcId || !itemId) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Missing npc_id or item_id for 'gift'.",
      "Use: gift <npc_id> <item_id>"
    );
  }

  const player = save.player;
  const world = save.world;
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const inScroll = Boolean(world.active_scroll);

  const npcState = world.npcs?.[npcId];
  const npcTpl = getNpcTemplate(world, npcId, worldData);
  const membership = npcState?.membership ?? "world_room";

  const validOutside = isNpcInWorldRoom(npcState, player.room_id) || membership === "party";
  const validInScroll =
    Boolean(npcState) &&
    (membership === "party" || membership === "scroll_prison" || membership === "scroll_guest");

  if (!npcState || !npcTpl || !(inScroll ? validInScroll : validOutside)) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `NPC '${npcId}' is not available here for gifting.`,
      inScroll ? "Target a party member or scroll resident." : "Run: look"
    );
  }

  if (membership === "world_room" && Array.isArray(npcTpl.allowed_modes) && npcTpl.allowed_modes.includes("kill")) {
    throw new SoftError(
      ERROR_CODES.COMBAT_MODE_FORBIDDEN,
      `Cannot give gifts to hostile NPC '${getNpcName(npcState, npcTpl, lang)}' in the world.`,
      "Capture them into the scroll first if you wish to pacify them."
    );
  }

  const invItem = findInvItem(player, itemId);
  const itemTpl = worldData.itemsById[itemId];
  if (!invItem || !itemTpl) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `Item '${itemId}' is not in your bag.`,
      "Run: bag"
    );
  }

  const isSoleEquippedWeapon = player.equipped_weapon === itemId && invItem.qty < 2;
  if (itemTpl.undroppable || invItem.undroppable || itemTpl.is_quest_item || isSoleEquippedWeapon) {
    throw new SoftError(
      ERROR_CODES.ITEM_UNDROPPABLE,
      isSoleEquippedWeapon
        ? `Cannot gift your only equipped '${itemId}'.`
        : `Item '${itemId}' cannot be given away.`,
      "Choose a consumable or spare item."
    );
  }

  const healHp = Number(itemTpl.effects?.hp ?? 0);
  const isCompanionOrPrisoner =
    membership === "party" || membership === "scroll_guest" || membership === "scroll_prison";
  const canHealTarget = healHp > 0 && isCompanionOrPrisoner && npcState.hp < npcState.hp_max;
  const alreadyGiftedToday = Boolean(npcState.daily_player_gift_done);

  if (alreadyGiftedToday && !canHealTarget) {
    throw new SoftError(
      ERROR_CODES.DAILY_GIFT_DONE,
      `You have already given a gift to ${getNpcName(npcState, npcTpl, lang)} today.`,
      "Wait until Zi Q1 tomorrow."
    );
  }

  removeInvItem(player, itemId, 1);

  let hpGained = 0;
  if (canHealTarget) {
    const beforeHp = npcState.hp;
    npcState.hp = Math.min(npcState.hp_max, npcState.hp + healHp);
    hpGained = npcState.hp - beforeHp;
  }

  let affinityDelta = 0;
  let obedienceDelta = 0;
  const isFavorite = Array.isArray(npcTpl.fav_items) && npcTpl.fav_items.includes(itemId);

  if (!alreadyGiftedToday) {
    npcState.daily_player_gift_done = true;
    const gain = isFavorite ? 4 : 2;
    const res = adjustNpcAffinity(npcState, gain);
    affinityDelta = res.appliedDelta;

    if (membership === "scroll_prison") {
      const beforeOb = npcState.obedience ?? 30;
      const afterOb = clampObedience(beforeOb + 8);
      npcState.obedience = afterOb;
      obedienceDelta = afterOb - beforeOb;
    }
  }

  const regionTheme = worldData.regionsById?.[worldData.roomsById?.[player.room_id]?.region_id]?.theme ?? "wuxia";
  const npcName = getNpcName(npcState, npcTpl, lang);
  const itemName = getItemName(itemTpl, lang, regionTheme);
  const tier = getAffinityTier(npcState.affinity);
  const tierLabel = getAffinityTierLabel(tier, lang);
  const affinityHint = affinityDelta ? getAffinityDeltaHint(affinityDelta, npcName, lang) : null;

  const events = [
    {
      type: EVENT_TYPES.GIFT_GIVEN,
      npc_id: npcId,
      npc_name: npcName,
      item_id: itemId,
      item_name: itemName,
      favorite: isFavorite,
      heal_only: alreadyGiftedToday,
      affinity_delta: affinityDelta,
      obedience_delta: obedienceDelta,
      hp_gained: hpGained,
    },
  ];

  if (affinityDelta !== 0) {
    events.push({
      type: EVENT_TYPES.AFFINITY_CHANGED,
      npc_id: npcId,
      npc_name: npcName,
      delta: affinityDelta,
      affinity: npcState.affinity,
      tier,
      tier_label: tierLabel,
      hint: affinityHint,
    });
  }

  if (inScroll) {
    const shift = touchSpotlight(world, npcId, worldData, lang);
    if (shift.shifted) {
      events.push({
        type: EVENT_TYPES.SPOTLIGHT_SHIFTED,
        focused_id: shift.focused_id,
        evicted_id: shift.evicted_id,
      });
    }
  }

  const timeRes = advanceTime(world, player, 1, { inCombat: false, worldData });
  events.push(...timeRes.events);
  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world", "memories"], worldData);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data: {
      npc_id: npcId,
      npc_name: npcName,
      item_id: itemId,
      item_name: itemName,
      favorite: isFavorite,
      heal_only: alreadyGiftedToday,
      hp: npcState.hp,
      hp_max: npcState.hp_max,
      hp_gained: hpGained,
      affinity: npcState.affinity,
      affinity_tier: tier,
      affinity_tier_label: tierLabel,
      affinity_delta: affinityDelta,
      affinity_hint: affinityHint,
      obedience: npcState.obedience ?? null,
      obedience_delta: obedienceDelta,
    },
    gmHint: maybeGmHint(player, config, { lang }),
  });
}
