import { getAffinityTier, getAffinityTierLabel, getAlignmentLabel } from "../affinity.js";
import { getItemName, getNpcName, getNpcTemplate, isNpcInWorldRoom } from "../data.js";
import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import {
  calcEffectiveLevel,
  calcMaxNeiliCap,
  calcMaxSkillLevel,
  calcPracticeCost,
} from "../formulas.js";
import { findInvItem, hasInvItem } from "../inventory.js";
import { writeMapSvg } from "../map.js";
import { getPartyMembers } from "../party.js";
import { buildContext, buildHud, buildTravelRoutesForRoom, maybeGmHint } from "../presenter.js";
import { getNpcQuestHints } from "../quests.js";
import { calcPrisonCapacity, getPrisonCount, isEligibleInScroll } from "../scroll.js";
import { persistSave } from "../storage.js";
import { advanceTime } from "../time.js";

const VALID_DIRS = new Set(["north", "south", "east", "west"]);

function serializeRoomData(room, save, worldData, lang) {
  const regionTheme = worldData.regionsById?.[room.region_id]?.theme ?? "wuxia";
  const npcs = [];
  for (const [npcId, npcState] of Object.entries(save.world.npcs || {})) {
    if (isNpcInWorldRoom(npcState, room.id)) {
      const tpl = getNpcTemplate(save.world, npcId, worldData);
      if (tpl) {
        const aff = npcState.affinity ?? 0;
        const qHints = getNpcQuestHints(save, npcId, worldData, lang, { includeDesc: false });
        npcs.push({
          id: npcId,
          name: getNpcName(npcState, tpl, lang),
          gender: tpl.gender ?? "male",
          affinity: aff,
          affinity_tier: getAffinityTier(aff),
          allowed_modes: tpl.allowed_modes,
          merchant_items: tpl.merchant_items,
          ...(qHints.available_quests.length > 0 ? { available_quests: qHints.available_quests } : {}),
          ...(qHints.completable_quests.length > 0 ? { completable_quests: qHints.completable_quests } : {}),
        });
      }
    }
  }
  const items = (save.world.ground_items?.[room.id] || []).map((itemId) => {
    const tpl = worldData.itemsById[itemId];
    return {
      id: itemId,
      name: tpl ? getItemName(tpl, lang, regionTheme) : itemId,
    };
  });
  for (const q of save.world.quests?.active || []) {
    const qt = worldData.questsById[q.id];
    if (
      qt?.type === "fetch_action" &&
      qt.action_room === room.id &&
      !hasInvItem(save.player, qt.item_id) &&
      !items.some((item) => item.id === qt.item_id)
    ) {
      const tpl = worldData.itemsById[qt.item_id];
      items.push({
        id: qt.item_id,
        name: tpl ? getItemName(tpl, lang, regionTheme) : qt.item_id,
        action_hint: `take ${qt.item_id}`,
      });
    }
  }

  return {
    type: "room",
    id: room.id,
    name: room.name[lang] ?? room.name.zh,
    desc: room.desc[lang] ?? room.desc.zh,
    exits: Object.entries(room.exits).map(([dir, destId]) => {
      const dest = worldData.roomsById[destId];
      return {
        dir,
        room_id: destId,
        room_name: dest ? (dest.name[lang] ?? dest.name.zh) : destId,
      };
    }),
    env_hints: room.env_hints?.[lang] ?? room.env_hints?.zh ?? [],
    ambient_hints: room.ambient_hints?.[lang] ?? room.ambient_hints?.zh ?? [],
    travel_routes: buildTravelRoutesForRoom(room.id, save, worldData, lang),
    capabilities: {
      can_rest: room.can_rest,
      rest_cost: room.rest_cost,
      can_train: room.can_train,
      can_refill: room.can_refill,
    },
    npcs,
    items,
  };
}

export function handleLook({ args, save, worldData, activeSlot }) {
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const room = worldData.roomsById[save.player.room_id];
  const targetId = args[0];

  const regionTheme = worldData.regionsById?.[room.region_id]?.theme ?? "wuxia";
  const inScroll = Boolean(save.world.active_scroll);
  let data;
  if (inScroll) {
    if (!targetId) {
      const scrollTpl = worldData.itemsById.spirit_scroll;
      data = {
        type: "scroll",
        name: getItemName(scrollTpl, lang, regionTheme),
        desc: scrollTpl?.desc?.[lang] ?? scrollTpl?.desc?.zh ?? "",
        prison_used: getPrisonCount(save.world),
        prison_cap: calcPrisonCapacity(save.player),
        guest_count: Object.values(save.world.npcs || {}).filter((n) => n.membership === "scroll_guest").length,
        party_count: getPartyMembers(save.world).length,
      };
    } else {
      const npcState = save.world.npcs?.[targetId];
      if (isEligibleInScroll(npcState)) {
        const tpl = getNpcTemplate(save.world, targetId, worldData);
        const aff = npcState.affinity ?? 0;
        const tier = getAffinityTier(aff);
        data = {
          type: "npc",
          id: targetId,
          name: getNpcName(npcState, tpl, lang),
          gender: tpl?.gender ?? "male",
          voice: tpl.voice[lang] ?? tpl.voice.zh,
          membership: npcState.membership,
          hp: npcState.hp,
          hp_max: npcState.hp_max,
          neili: npcState.neili,
          neili_max: npcState.neili_max,
          affinity: aff,
          affinity_tier: tier,
          affinity_tier_label: getAffinityTierLabel(tier, lang),
          obedience: npcState.membership === "scroll_prison" ? (npcState.obedience ?? 30) : null,
        };
      } else {
        const invItem = findInvItem(save.player, targetId);
        if (invItem) {
          const tpl = worldData.itemsById[targetId];
          data = {
            type: "item",
            id: targetId,
            name: tpl ? getItemName(tpl, lang, regionTheme) : targetId,
            desc: tpl ? (tpl.desc[lang] ?? tpl.desc.zh) : "",
            item_type: tpl?.type ?? "misc",
            qty: invItem.qty,
            charges: invItem?.charges ?? null,
            undroppable: Boolean(tpl?.undroppable || invItem?.undroppable),
          };
        } else {
          throw new SoftError(
            ERROR_CODES.ENTITY_NOT_FOUND,
            `Target '${targetId}' is not inside the scroll or your bag.`
          );
        }
      }
    }
  } else if (!targetId || targetId === room.id) {
    data = serializeRoomData(room, save, worldData, lang);
  } else {
    const npcState = save.world.npcs?.[targetId];
    if (isNpcInWorldRoom(npcState, room.id) || npcState?.membership === "party") {
      const tpl = getNpcTemplate(save.world, targetId, worldData);
      const aff = npcState.affinity ?? 0;
      const tier = getAffinityTier(aff);
      const qHints = getNpcQuestHints(save, targetId, worldData, lang, { includeDesc: true });
      data = {
        type: "npc",
        id: targetId,
        name: getNpcName(npcState, tpl, lang),
        gender: tpl.gender ?? "male",
        voice: tpl.voice[lang] ?? tpl.voice.zh,
        allowed_modes: tpl.allowed_modes,
        hp: npcState.hp,
        hp_max: npcState.hp_max,
        neili: npcState.neili,
        neili_max: npcState.neili_max,
        affinity: aff,
        affinity_tier: tier,
        affinity_tier_label: getAffinityTierLabel(tier, lang),
        merchant_items: tpl.merchant_items,
        ...(qHints.available_quests.length > 0 ? { available_quests: qHints.available_quests } : {}),
        ...(qHints.completable_quests.length > 0 ? { completable_quests: qHints.completable_quests } : {}),
      };
    } else {
      const onGround = (save.world.ground_items?.[room.id] || []).includes(targetId);
      const isVirtualFetchItem = (save.world.quests?.active || []).some((q) => {
        const qt = worldData.questsById[q.id];
        return qt?.type === "fetch_action" && qt.action_room === room.id && qt.item_id === targetId && !hasInvItem(save.player, targetId);
      });
      const invItem = findInvItem(save.player, targetId);
      if (onGround || isVirtualFetchItem || invItem) {
        const tpl = worldData.itemsById[targetId];
        data = {
          type: "item",
          id: targetId,
          name: tpl ? getItemName(tpl, lang, regionTheme) : targetId,
          desc: tpl ? (tpl.desc[lang] ?? tpl.desc.zh) : "",
          item_type: tpl?.type ?? "misc",
          qty: invItem ? invItem.qty : 1,
          charges: invItem?.charges ?? null,
          undroppable: Boolean(tpl?.undroppable || invItem?.undroppable),
        };
      } else {
        throw new SoftError(
          ERROR_CODES.ENTITY_NOT_FOUND,
          `Target '${targetId}' is not in the current room or your bag.`,
          "Run: look"
        );
      }
    }
  }

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    data,
  });
}

export function handleGo({ args, save, worldData, config, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot leave the room while in combat.",
      "Finish combat or use: fight <npc_id> --action flee"
    );
  }
  if (save.world.active_scroll) {
    throw new SoftError(
      ERROR_CODES.IN_SCROLL,
      "Cannot move across world rooms while inside the scroll.",
      "Use 'scroll close' first."
    );
  }

  const dir = args[0];
  if (!dir || !VALID_DIRS.has(dir)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid direction: ${dir ?? "(none)"}`,
      "Use: go <north|south|east|west>"
    );
  }

  const oldRoomId = save.player.room_id;
  const oldRoom = worldData.roomsById[oldRoomId];
  const nextRoomId = oldRoom.exits[dir];
  if (!nextRoomId) {
    const routesHere = worldData.travelRoutesByRoom?.[oldRoomId] || [];
    const gateRoute = routesHere.find((r) => r.direction === dir);
    const baseHint = `Available exits: ${Object.keys(oldRoom.exits).join(", ") || "none"}`;
    const usageHint = gateRoute
      ? `${baseHint}. Or travel ${dir} to ${gateRoute.target_region}: travel ${gateRoute.target_region}`
      : baseHint;
    throw new SoftError(
      ERROR_CODES.NO_EXIT,
      `There is no exit leading ${dir} from here.`,
      usageHint
    );
  }

  const events = [];
  for (const [npcId, npcState] of Object.entries(save.world.npcs || {})) {
    if (npcState.tactical_debuff && npcState.tactical_debuff.room_id === oldRoomId) {
      npcState.tactical_debuff = null;
      events.push({
        type: EVENT_TYPES.DEBUFF_EXPIRED,
        detail: `You left the area; pre-combat advantage against ${npcId} has expired.`,
        npc_id: npcId,
      });
    }
  }

  save.player.room_id = nextRoomId;
  if (!save.player.explored_rooms.includes(nextRoomId)) {
    save.player.explored_rooms.push(nextRoomId);
  }
  save.player.stats.food = Math.max(0, save.player.stats.food - 1);
  save.player.stats.jingli = Math.max(0, save.player.stats.jingli - 1);

  const timeRes = advanceTime(save.world, save.player, 1, { inCombat: false, worldData });
  events.push(...timeRes.events);

  save.player.turn_count = (save.player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world"], worldData);

  const lang = save.meta.lang === "en" ? "en" : "zh";
  writeMapSvg(worldData, save.player.explored_rooms, save.player.room_id, lang);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    gmHint: maybeGmHint(save.player, config, { lang }),
  });
}

export function handleStatus({ save, worldData, activeSlot }) {
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const player = save.player;
  const maxSkillLevel = calcMaxSkillLevel(player.exp);
  const maxNeiliCap = calcMaxNeiliCap(player);

  const skills = {};
  for (const [skillId, state] of Object.entries(player.skills || {})) {
    const tpl = worldData.skillsById[skillId];
    const nextLvl = state.level + 1;
    const skillCap = tpl?.max_level ?? 60;
    skills[skillId] = {
      name: tpl ? (tpl.name[lang] ?? tpl.name.zh) : skillId,
      category: tpl?.category ?? "basic",
      slot: tpl?.slot ?? null,
      level: state.level,
      progress: state.progress ?? 0,
      next_level_cost: state.level >= skillCap ? null : calcPracticeCost(nextLvl, player.attrs.int),
    };
  }

  const activeQuests = (save.world.quests?.active || []).map((q) => {
    const tpl = worldData.questsById[q.id];
    return {
      id: q.id,
      name: tpl ? (tpl.name[lang] ?? tpl.name.zh) : q.id,
      recipient: q.recipient ?? null,
      spawn_room: q.spawn_room ?? null,
      action_room: q.action_room ?? null,
      item_id: tpl?.item_id ?? null,
      desc: tpl ? (tpl.desc?.[lang] ?? tpl.desc?.zh ?? "") : "",
    };
  });

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    data: {
      name: player.name,
      gender: player.gender ?? "male",
      alignment: player.alignment ?? 0,
      alignment_label: getAlignmentLabel(player.alignment ?? 0, lang),
      attrs: { ...player.attrs },
      stats: { ...player.stats },
      exp: player.exp,
      potential: player.potential,
      silver: player.silver,
      max_skill_level: maxSkillLevel,
      max_neili_cap: maxNeiliCap,
      equipped_weapon: player.equipped_weapon,
      jiali: player.jiali,
      enabled: { ...player.enabled },
      effective_levels: {
        force: calcEffectiveLevel(player, "force"),
        sword: calcEffectiveLevel(player, "sword"),
        dodge: calcEffectiveLevel(player, "dodge"),
        magic: calcEffectiveLevel(player, "magic"),
      },
      skills,
      active_quests: activeQuests,
    },
  });
}

export function handleBag({ save, worldData, activeSlot }) {
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const room = worldData.roomsById[save.player.room_id];
  const regionTheme = worldData.regionsById?.[room?.region_id]?.theme ?? "wuxia";
  const items = [];
  const questItems = [];

  for (const entry of save.player.inventory || []) {
    const tpl = worldData.itemsById[entry.id];
    const formatted = {
      id: entry.id,
      name: tpl ? getItemName(tpl, lang, regionTheme) : entry.id,
      type: tpl?.type ?? "misc",
      qty: entry.qty,
      charges: entry.charges ?? null,
      undroppable: Boolean(tpl?.undroppable || entry.undroppable),
    };
    if (tpl?.is_quest_item) {
      questItems.push(formatted);
    } else {
      items.push(formatted);
    }
  }

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData, { projection: "minimal" }),
    data: {
      silver: save.player.silver,
      equipped_weapon: save.player.equipped_weapon,
      items,
      quest_items: questItems,
    },
  });
}
