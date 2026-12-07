import {
  AFFINITY_HOSTILE_THRESHOLD,
  AFFINITY_RESENTFUL_THRESHOLD,
  getAffinityTier,
} from "../affinity.js";
import { getNpcTemplate, isNpcInWorldRoom } from "../data.js";
import {
  grantMasterLinDailySpar,
  handlePlayerDefeatedRescued,
  resolveNpcStrike,
  restoreNpcFull,
} from "../combat.js";
import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { addInvItem, findInvItem, hasInvItem, removeInvItem } from "../inventory.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { persistSave } from "../storage.js";
import { advanceTime } from "../time.js";

function findRoomMerchant(save, worldData) {
  const roomId = save.player.room_id;
  for (const [npcId, npcState] of Object.entries(save.world.npcs || {})) {
    if (isNpcInWorldRoom(npcState, roomId)) {
      const tpl = getNpcTemplate(save.world, npcId, worldData);
      if (tpl && Array.isArray(tpl.merchant_items) && tpl.merchant_items.length > 0) {
        return { npcId, npcState, tpl };
      }
    }
  }
  return null;
}

function getBuyPrice(tpl, merchantTpl, merchantState) {
  let price = tpl.price;
  let discounted = false;
  let surcharged = false;
  const aff = merchantState?.affinity ?? 0;
  const perk = merchantTpl?.affinity_perk;
  if (aff <= AFFINITY_RESENTFUL_THRESHOLD) {
    price = Math.ceil(price * 1.25);
    surcharged = true;
  } else if (perk?.type === "discount" && aff >= perk.threshold) {
    price = Math.max(1, Math.floor(price * (perk.rate ?? 0.8)));
    discounted = true;
  }
  return { price, discounted, surcharged };
}

export function handleUse({ args, flags, save, worldData, config, rng, activeSlot }) {
  const itemId = args[0];
  if (!itemId) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Missing item_id for 'use'.",
      "Use: use <item_id> [--refill]"
    );
  }

  const itemTpl = worldData.itemsById[itemId];
  const inCombat = Boolean(save.world.active_combat);
  if (save.world.active_combat?.combat_scene === "scroll_spar") {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      `Cannot use '${itemId}' during an illusion scroll spar.`,
      "Finish or flee the scroll spar first."
    );
  }
  if (inCombat && (!itemTpl?.usable_in_combat || flags.refill)) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      `Cannot use '${itemId}' during combat.`,
      "Only combat-usable healing items (e.g. jinchuang_yao, yulu_wan) are allowed during combat."
    );
  }
  if (flags.refill && save.world.active_scroll) {
    throw new SoftError(
      ERROR_CODES.IN_SCROLL,
      "Cannot refill water_flask while inside the scroll.",
      "Use 'scroll close' first."
    );
  }

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const player = save.player;
  const room = worldData.roomsById[player.room_id];
  const invItem = findInvItem(player, itemId);

  if (flags.refill) {
    if (itemId !== "water_flask") {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Only water_flask supports --refill.",
        "Use: use water_flask --refill"
      );
    }
    if (!invItem) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, "You do not have a water_flask.");
    }
    if (!room.can_refill) {
      throw new SoftError(
        ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
        "There is no clean water source to refill here.",
        "Refill at Yuelai Inn (inn) or East Village Well (well)."
      );
    }
    invItem.charges = 3;
    if (itemId === "spirit_scroll") {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "The Spirit Scroll cannot be used directly with 'use'.",
      "Use: scroll open"
    );
  }

  const events = [];
    const timeRes = advanceTime(save.world, player, 1, { inCombat: false, worldData });
    events.push(...timeRes.events);
    player.turn_count = (player.turn_count ?? 0) + 1;
    persistSave(activeSlot, save, ["meta", "player", "world"]);
    const refillData = { used: itemId, action: "refill", charges: 3 };
    const pendingFetch = (save.world.quests?.active || []).find((q) => {
      const qt = worldData.questsById[q.id];
      return qt?.type === "fetch_action" && qt.action_room === player.room_id && !hasInvItem(player, qt.item_id);
    });
    if (pendingFetch) {
      const qt = worldData.questsById[pendingFetch.id];
      refillData.quest_reminder =
        `Active quest '${qt.id}' requires drawing water separately with: take ${qt.item_id}`;
    }
    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      events,
      data: refillData,
      gmHint: maybeGmHint(player, config, { lang }),
    });
  }

  if (!invItem) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `Item '${itemId}' is not in your bag.`,
      "Run: bag"
    );
  }

  if (itemId === "spirit_scroll") {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "The Spirit Scroll cannot be used directly with 'use'.",
      "Use: scroll open"
    );
  }

  const events = [];
  let data = { used: itemId };

  if (itemTpl?.type === "weapon") {
    player.equipped_weapon = itemId;
    data = { used: itemId, action: "equip", equipped_weapon: itemId };
  } else if (itemTpl?.type === "consumable") {
    removeInvItem(player, itemId, 1);
    const eff = itemTpl.effects || {};
    data = { used: itemId, action: eff.hp ? "heal" : "eat" };
    if (eff.hp) {
      const beforeHp = player.stats.hp;
      player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + eff.hp);
      data.hp_gained = player.stats.hp - beforeHp;
    }
    if (eff.food) {
      const beforeFood = player.stats.food;
      player.stats.food = Math.min(100, player.stats.food + eff.food);
      data.food_gained = player.stats.food - beforeFood;
    }
    if (eff.jingli) {
      const beforeJingli = player.stats.jingli;
      player.stats.jingli = Math.min(player.stats.jingli_max, player.stats.jingli + eff.jingli);
      data.jingli_gained = player.stats.jingli - beforeJingli;
    }
  } else if (itemId === "water_flask") {
    if ((invItem.charges ?? 0) <= 0) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        "Your water flask is empty.",
        "Refill at Yuelai Inn (inn) or East Village Well (well) using: use water_flask --refill"
      );
    }
    invItem.charges -= 1;
    const beforeJingli = player.stats.jingli;
    const beforeFood = player.stats.food;
    player.stats.jingli = Math.min(player.stats.jingli_max, player.stats.jingli + 5);
    if (player.stats.food < 21) {
      player.stats.food = Math.min(21, player.stats.food + 7);
    }
    data = {
      used: itemId,
      action: "drink",
      charges_left: invItem.charges,
      jingli_gained: player.stats.jingli - beforeJingli,
      food_gained: player.stats.food - beforeFood,
    };
  } else {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Item '${itemId}' cannot be used directly with 'use'.`,
      "Use a weapon, consumable, or water_flask."
    );
  }

  // In-combat healing counterattack / busy negation
  if (inCombat && itemTpl?.usable_in_combat) {
    const combat = save.world.active_combat;
    const npcState = save.world.npcs[combat.npc_id];
    const npcTpl = worldData.npcsById[combat.npc_id];
    if (combat.npc_busy > 0) {
      combat.npc_busy -= 1;
      events.push({
        type: EVENT_TYPES.COMBAT_HEAL_COUNTER,
        countered: false,
        busy_consumed: true,
        npc_busy_left: combat.npc_busy,
        detail: "Enemy was off-balance; you healed safely while their opening closed.",
      });
    } else {
      const counter = resolveNpcStrike({
        player,
        npcState,
        npcTpl,
        activeCombat: combat,
        stance: "normal",
        rng,
      });
      events.push({
        type: EVENT_TYPES.COMBAT_HEAL_COUNTER,
        countered: true,
        strike: counter,
        detail: counter.hit
          ? `Enemy seized the opening and struck for ${counter.damage} damage.`
          : "Enemy lunged at the opening, but missed.",
      });
      if (combat.mode === "kill" && player.stats.hp <= 0) {
        const rescueEvents = handlePlayerDefeatedRescued({
          save,
          npcState,
          npcTpl,
          worldData,
          config,
        });
        events.push(...rescueEvents);
      } else if (combat.mode === "spar" && player.stats.hp <= Math.floor(player.stats.hp_max * 0.1)) {
        save.world.active_combat = null;
        restoreNpcFull(npcState, npcTpl);
        const sparRewards = grantMasterLinDailySpar(save, npcState, npcTpl);
        events.push({
          type: EVENT_TYPES.COMBAT_SPAR_END,
          winner: npcTpl.id,
          rewards: sparRewards,
          detail: "You conceded the spar after taking a heavy blow.",
        });
      }
    }
  } else if (!inCombat) {
    const timeRes = advanceTime(save.world, player, 1, { inCombat: false, worldData });
    events.push(...timeRes.events);
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world", "memories"]);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData, { projection: "minimal" }),
    events,
    data,
    gmHint: maybeGmHint(player, config, { lang }),
  });
}

export function handleTake({ args, save, worldData, config, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot pick up items while in combat.",
      "Finish or flee combat first."
    );
  }
  if (save.world.active_scroll) {
    throw new SoftError(
      ERROR_CODES.IN_SCROLL,
      "Cannot pick up world items while inside the scroll.",
      "Use 'scroll close' first."
    );
  }

  const itemId = args[0];
  if (!itemId) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Missing item_id for 'take'.",
      "Use: take <item_id>"
    );
  }

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const player = save.player;
  if (itemId === "spirit_scroll") {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "The Spirit Scroll cannot be used directly with 'use'.",
      "Use: scroll open"
    );
  }

  const events = [];

  const fetchQuestTpl = worldData.quests.find((q) => q.type === "fetch_action" && q.item_id === itemId);
  if (fetchQuestTpl) {
    if (player.room_id !== fetchQuestTpl.action_room) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `Cannot draw ${itemId} here.`,
        `Go to ${fetchQuestTpl.action_room} to run: take ${itemId}`
      );
    }
    const hasFetchQuest = (save.world.quests?.active || []).some((q) => q.id === fetchQuestTpl.id);
    if (!hasFetchQuest || hasInvItem(player, itemId)) {
      throw new SoftError(
        ERROR_CODES.QUEST_NOT_ACTIVE,
        `You do not have an active '${fetchQuestTpl.id}' task (or already carry ${itemId}).`,
        `Accept the quest from ${fetchQuestTpl.giver}: talk ${fetchQuestTpl.giver} quest`
      );
    }
    const costFood = fetchQuestTpl.action_cost?.food ?? 15;
    const costJingli = fetchQuestTpl.action_cost?.jingli ?? 10;
    const costKe = fetchQuestTpl.action_cost?.ke ?? 2;
    if (player.stats.food < costFood || player.stats.jingli < costJingli) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `Drawing water requires at least ${costFood} Food and ${costJingli} Jingli.`,
        "Eat rations, drink water, or rest before drawing water."
      );
    }
    player.stats.food -= costFood;
    player.stats.jingli -= costJingli;
    addInvItem(player, itemId, 1, { undroppable: true });
    const timeRes = advanceTime(save.world, player, costKe, { inCombat: false, worldData });
    events.push(...timeRes.events);
  } else {
    const roomGround = save.world.ground_items?.[player.room_id] || [];
    const idx = roomGround.indexOf(itemId);
    if (idx === -1) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `Item '${itemId}' is not on the ground here.`,
        "Run: look"
      );
    }
    roomGround.splice(idx, 1);
    const tpl = worldData.itemsById[itemId];
    addInvItem(player, itemId, 1, tpl?.undroppable ? { undroppable: true } : {});
    const timeRes = advanceTime(save.world, player, 1, { inCombat: false, worldData });
    events.push(...timeRes.events);
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world"]);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data: { taken: itemId },
    gmHint: maybeGmHint(player, config, { lang }),
  });
}

export function handleTrade({ args, save, worldData, config, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot trade while in combat.",
      "Finish or flee combat first."
    );
  }
  if (save.world.active_scroll) {
    throw new SoftError(
      ERROR_CODES.IN_SCROLL,
      "Cannot trade with outside merchants while inside the scroll.",
      "Use 'scroll close' first."
    );
  }

  const merchant = findRoomMerchant(save, worldData);
  if (!merchant) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      "There is no merchant in this room.",
      "Visit Zhenyuan Martial Hall (dojo), Yuelai Inn (inn), or Huichun Apothecary (pharmacy)."
    );
  }

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const sub = args[0] || "list";
  const player = save.player;
  const merchantAffinity = merchant.npcState.affinity ?? 0;
  const merchantTier = getAffinityTier(merchantAffinity);

  if (sub === "list") {
    const catalog = merchant.tpl.merchant_items.map((itemId) => {
      const tpl = worldData.itemsById[itemId];
      const { price, discounted, surcharged } = getBuyPrice(tpl, merchant.tpl, merchant.npcState);
      return {
        id: itemId,
        name: tpl.name[lang] ?? tpl.name.zh,
        buy_price: price,
        sell_price: tpl.sell_price,
        discounted,
        surcharged,
        desc: tpl.desc[lang] ?? tpl.desc.zh,
      };
    });
    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      data: {
        merchant_id: merchant.npcId,
        merchant_name: merchant.tpl.name[lang] ?? merchant.tpl.name.zh,
        affinity_tier: merchantTier,
        refused: merchantAffinity <= AFFINITY_HOSTILE_THRESHOLD,
        catalog,
      },
    });
  }

  if (sub !== "buy" && sub !== "sell") {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid trade action '${sub}'.`,
      "Use: trade <list|buy|sell> [item_id] [qty]"
    );
  }

  if (merchantAffinity <= AFFINITY_HOSTILE_THRESHOLD) {
    throw new SoftError(
      ERROR_CODES.AFFINITY_TOO_LOW,
      `${merchant.tpl.name[lang] ?? merchant.tpl.name.zh} refuses to trade with you due to hostility.`,
      "Complete quests or speak respectfully (talk --affinity) to mend relations."
    );
  }

  const itemId = args[1];
  if (!itemId) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Missing item_id for 'trade ${sub}'.`,
      `Use: trade ${sub} <item_id> [qty]`
    );
  }

  const qty = args[2] !== undefined ? Number(args[2]) : 1;
  if (!Number.isInteger(qty) || qty <= 0) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid quantity '${args[2]}'.`,
      "Quantity must be a positive integer."
    );
  }

  if (itemId === "spirit_scroll") {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "The Spirit Scroll cannot be used directly with 'use'.",
      "Use: scroll open"
    );
  }

  const events = [];
  let data;

  if (sub === "buy") {
    if (!merchant.tpl.merchant_items.includes(itemId)) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `Merchant '${merchant.npcId}' does not sell '${itemId}'.`,
        "Run: trade list"
      );
    }
    const tpl = worldData.itemsById[itemId];
    const { price, discounted } = getBuyPrice(tpl, merchant.tpl, merchant.npcState);
    const totalCost = price * qty;
    if (player.silver < totalCost) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `Insufficient silver: need ${totalCost}, have ${player.silver}.`,
        "Earn silver from quests or combat."
      );
    }
    player.silver -= totalCost;
    addInvItem(player, itemId, qty);
    if (discounted) {
      events.push({
        type: EVENT_TYPES.AFFINITY_PERK,
        detail: "Apothecary Keeper gave you the 20% regular-customer discount (4 taels each).",
        npc_id: merchant.npcId,
      });
    }
    data = { action: "buy", item_id: itemId, qty, unit_price: price, total_cost: totalCost };
  } else {
    const invItem = findInvItem(player, itemId);
    if (!invItem) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `You do not have '${itemId}' in your bag.`,
        "Run: bag"
      );
    }
    const tpl = worldData.itemsById[itemId];
    if (tpl?.undroppable || invItem.undroppable || tpl?.is_quest_item || tpl?.sell_price === null) {
      throw new SoftError(
        ERROR_CODES.ITEM_UNDROPPABLE,
        `Item '${itemId}' cannot be sold or dropped.`,
        "Keep this item in your bag."
      );
    }
    if (invItem.qty < qty) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `You only have ${invItem.qty} of '${itemId}'.`
      );
    }
    const totalGain = tpl.sell_price * qty;
    removeInvItem(player, itemId, qty);
    if (player.equipped_weapon === itemId && !hasInvItem(player, itemId)) {
      player.equipped_weapon = null;
    }
    player.silver += totalGain;
    data = { action: "sell", item_id: itemId, qty, unit_price: tpl.sell_price, total_gain: totalGain };
  }

  const timeRes = advanceTime(save.world, player, 1, { inCombat: false, worldData });
  events.push(...timeRes.events);
  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world"]);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData, { projection: "minimal" }),
    events,
    data,
    gmHint: maybeGmHint(player, config, { lang }),
  });
}
