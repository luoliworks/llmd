import { getAffinityTier, getAlignmentLabel } from "./affinity.js";
import { getItemName, getNpcName, getNpcTemplate, isNpcInWorldRoom } from "./data.js";
import { calcMaxSkillLevel } from "./formulas.js";
import { hasInvItem } from "./inventory.js";
import { renderAsciiMap } from "./map.js";
import { formatMemoryTime } from "./memories.js";
import { getMembersByZone, getPartyMembers, hasPartyTrait } from "./party.js";
import { getNpcQuestHints } from "./quests.js";
import { sanitizeSpotlight } from "./scroll.js";
import { formatVirtualTime } from "./time.js";

export function getGmHint(lang = "zh") {
  if (lang === "en") {
    return "Keep the single-line top HUD, bold real interactive NPC names (**Name**) while never bolding ambient_hints crowd, never output 1/2/3 choice menus, and never leak internal IDs or dice formulas.";
  }
  return "保持顶部单行 HUD，可交互实体 NPC 名字用粗体（**名字**）标出、背景路人绝不加粗，严禁输出 1/2/3 选项菜单，严禁泄露内部 ID 与骰子明细。";
}

export function maybeGmHint(player, config, { force = false, lang = "zh" } = {}) {
  if (force) return getGmHint(lang);
  const interval = config?.gm_hint_interval ?? 8;
  if (interval > 0 && player?.turn_count > 0 && player.turn_count % interval === 0) {
    return getGmHint(lang);
  }
  return null;
}

export function buildHud(save, worldData) {
  const { meta, player, world } = save;
  const lang = meta.lang === "en" ? "en" : "zh";
  const room = worldData.roomsById[player.room_id];
  const roomName = room ? (room.name[lang] ?? room.name.zh) : player.room_id;
  const regionId = room?.region_id ?? meta.region_id ?? "pingan";
  const region = worldData.regionsById?.[regionId];
  const regionName = region ? (region.name[lang] ?? region.name.zh) : regionId;
  const timeFormat = meta.time_format ?? "shichen";
  const regionTheme = region?.theme ?? "wuxia";
  const inScroll = Boolean(world.active_scroll);
  const scrollName = inScroll && worldData.itemsById?.spirit_scroll
    ? getItemName(worldData.itemsById.spirit_scroll, lang, regionTheme)
    : null;

  const npcsList = Object.values(world.npcs || {});
  const partyCount = npcsList.filter((n) => n.membership === "party").length;
  const prisonCount = npcsList.filter((n) => n.membership === "scroll_prison").length;
  const guestCount = npcsList.filter((n) => n.membership === "scroll_guest").length;
  const maxLevel = calcMaxSkillLevel(player.exp ?? 0);
  const prisonCap = 1 + Math.floor(maxLevel / 10);
  const alignment = player.alignment ?? 0;

  return {
    player_name: player.name,
    player_gender: player.gender ?? "male",
    region_name: regionName,
    room_name: scrollName ?? roomName,
    time: formatVirtualTime(world.time, lang, timeFormat, regionTheme),
    hp: `${player.stats.hp}/${player.stats.hp_max}`,
    neili: `${player.stats.neili}/${player.stats.neili_max}`,
    jingli: `${player.stats.jingli}/${player.stats.jingli_max}`,
    food: player.stats.food,
    silver: player.silver,
    alignment,
    alignment_label: getAlignmentLabel(alignment, lang),
    party_count: partyCount,
    scroll_prison: `${prisonCount}/${prisonCap}`,
    scroll_guest: guestCount,
  };
}

function collectRelevantMemories(save, roomNpcs, lang, timeFormat, regionTheme) {
  const mems = save.memories || {};
  const result = [];
  const pushEntries = (entries) => {
    if (!Array.isArray(entries)) return;
    for (const item of entries) {
      const ts = formatMemoryTime(item, lang, timeFormat, regionTheme);
      result.push(`[${ts}] ${item.text}`);
    }
  };
  pushEntries(mems.player);
  pushEntries(mems[`room:${save.player.room_id}`]);
  for (const npc of roomNpcs) {
    pushEntries(mems[`npc:${npc.id}`]);
  }
  return result;
}

export function buildTravelRoutesForRoom(roomId, save, worldData, lang) {
  const routes = worldData.travelRoutesByRoom?.[roomId] || [];
  const hasGuide = hasPartyTrait(save.world, "guide", worldData);
  const applyGuide = (cost) => (hasGuide ? Math.floor(cost * 0.75) : cost);
  return routes.map((r) => {
    const targetReg = worldData.regionsById?.[r.target_region];
    const unlocked = !r.unlock_flag || Boolean(save.world?.flags?.[r.unlock_flag]);
    return {
      direction: r.direction,
      target_region: r.target_region,
      target_name: targetReg ? (targetReg.name[lang] ?? targetReg.name.zh) : r.target_region,
      level_hint: targetReg?.level_hint ?? null,
      unlocked,
      travel_shichen: r.travel_shichen,
      food_cost: applyGuide(r.food_cost),
      jingli_cost: applyGuide(r.jingli_cost),
      carriage_silver: r.carriage_silver,
      carriage_shichen: Math.floor(r.travel_shichen / 2),
      carriage_food_cost: applyGuide(Math.floor(r.food_cost / 2)),
      carriage_jingli_cost: applyGuide(Math.floor(r.jingli_cost / 2)),
    };
  });
}

export function buildContext(save, worldData, { projection = "full" } = {}) {
  const { meta, player, world } = save;
  const lang = meta.lang === "en" ? "en" : "zh";
  const room = worldData.roomsById[player.room_id];
  const regionId = room?.region_id ?? meta.region_id ?? "pingan";
  const region = worldData.regionsById?.[regionId];
  const regionTheme = region?.theme ?? "wuxia";
  const timeFormat = meta.time_format ?? "shichen";
  const isMinimal = projection === "minimal";

  const formatCompactMemories = (npcId) => {
    const rawMems = Array.isArray(save.memories?.[`npc:${npcId}`]) ? save.memories[`npc:${npcId}`] : [];
    const pinned = rawMems.filter((m) => m.pinned);
    const regular = rawMems.filter((m) => !m.pinned);
    return [...pinned, ...(regular.length > 0 ? [regular[regular.length - 1]] : [])].map(
      (item) => `[${formatMemoryTime(item, lang, timeFormat, regionTheme)}] ${item.text}`
    );
  };

  if (world.active_scroll) {
    sanitizeSpotlight(world, worldData, lang);
    const spotlightIds = world.active_scroll.spotlight || [];
    const spotlightSet = new Set(spotlightIds);

    const spotlight = spotlightIds.map((npcId) => {
      const npcState = world.npcs[npcId];
      const tpl = getNpcTemplate(world, npcId, worldData);
      const card = {
        id: npcId,
        name: getNpcName(npcState, tpl, lang),
        gender: tpl?.gender ?? "male",
        zone: npcState.membership,
        affinity: npcState.affinity ?? 0,
        obedience: npcState.membership === "scroll_prison" ? (npcState.obedience ?? 30) : null,
      };
      if (!isMinimal) {
        card.voice = tpl?.voice?.[lang] ?? tpl?.voice?.zh ?? "";
        card.memories = formatCompactMemories(npcId);
      }
      return card;
    });

    const otherRoster = [];
    for (const zone of ["party", "scroll_prison", "scroll_guest"]) {
      for (const [npcId, npcState] of getMembersByZone(world, zone)) {
        if (spotlightSet.has(npcId)) continue;
        const tpl = getNpcTemplate(world, npcId, worldData);
        otherRoster.push({
          id: npcId,
          name: getNpcName(npcState, tpl, lang),
          gender: tpl?.gender ?? "male",
          zone,
          affinity: npcState.affinity ?? 0,
          obedience: zone === "scroll_prison" ? (npcState.obedience ?? 30) : null,
        });
      }
    }

    const playerMems = (save.memories?.player || []).map(
      (item) => `[${formatMemoryTime(item, lang, timeFormat, regionTheme)}] ${item.text}`
    );

    return {
      region_id: regionId,
      region_theme: regionTheme,
      room_id: player.room_id,
      exits: [],
      travel_routes: [],
      npcs: [],
      party: getPartyMembers(world).map(([id]) => id),
      items: [],
      ambient_hints: [],
      active_combat: world.active_combat ?? null,
      scroll_scene: {
        spotlight,
        other_roster: otherRoster,
        scene_hook: world.active_scroll.scene_hook ?? "",
      },
      memories: isMinimal ? [] : playerMems,
      image_ref: "./image/map.svg",
      ascii_map: renderAsciiMap(worldData, player.explored_rooms, player.room_id, lang),
    };
  }

  const roomNpcs = [];
  for (const [npcId, npcState] of Object.entries(world.npcs || {})) {
    if (isNpcInWorldRoom(npcState, player.room_id)) {
      const tpl = getNpcTemplate(world, npcId, worldData);
      if (tpl) {
        const aff = npcState.affinity ?? 0;
        const card = {
          id: npcId,
          name: getNpcName(npcState, tpl, lang),
          gender: tpl.gender ?? "male",
          affinity: aff,
          affinity_tier: getAffinityTier(aff),
        };
        if (!isMinimal) {
          card.voice = tpl?.voice?.[lang] ?? tpl?.voice?.zh ?? "";
          const qHints = getNpcQuestHints(save, npcId, worldData, lang, { includeDesc: false });
          if (qHints.available_quests.length > 0) {
            card.available_quests = qHints.available_quests;
          }
          if (qHints.completable_quests.length > 0) {
            card.completable_quests = qHints.completable_quests;
          }
        }
        roomNpcs.push(card);
      }
    }
  }

  const groundIds = world.ground_items?.[player.room_id] || [];
  const roomItems = groundIds.map((itemId) => {
    const tpl = worldData.itemsById[itemId];
    return {
      id: itemId,
      name: tpl ? getItemName(tpl, lang, regionTheme) : itemId,
    };
  });
  for (const q of world.quests?.active || []) {
    const qt = worldData.questsById[q.id];
    if (
      qt?.type === "fetch_action" &&
      qt.action_room === player.room_id &&
      !hasInvItem(player, qt.item_id) &&
      !roomItems.some((item) => item.id === qt.item_id)
    ) {
      const tpl = worldData.itemsById[qt.item_id];
      roomItems.push({
        id: qt.item_id,
        name: tpl ? getItemName(tpl, lang, regionTheme) : qt.item_id,
        action_hint: `take ${qt.item_id}`,
      });
    }
  }

  const partyCards = getPartyMembers(world).map(([npcId, npcState]) => {
    const tpl = getNpcTemplate(world, npcId, worldData);
    const card = {
      id: npcId,
      name: getNpcName(npcState, tpl, lang),
      gender: tpl?.gender ?? "male",
      hp: npcState.hp,
      hp_max: npcState.hp_max,
      neili: npcState.neili,
      neili_max: npcState.neili_max,
      trait: tpl?.trait ?? null,
      is_combat_ally: world.party?.combat_ally_id === npcId,
    };
    if (!isMinimal) {
      card.voice = tpl?.voice?.[lang] ?? tpl?.voice?.zh ?? "";
      card.memories = formatCompactMemories(npcId);
    }
    return card;
  });

  return {
    region_id: regionId,
    region_theme: regionTheme,
    room_id: player.room_id,
    exits: room ? Object.keys(room.exits) : [],
    travel_routes: buildTravelRoutesForRoom(player.room_id, save, worldData, lang),
    npcs: roomNpcs,
    party: partyCards,
    items: roomItems,
    ambient_hints: room?.ambient_hints?.[lang] ?? room?.ambient_hints?.zh ?? [],
    active_combat: world.active_combat ?? null,
    scroll_scene: null,
    memories: isMinimal ? [] : collectRelevantMemories(save, roomNpcs, lang, timeFormat, regionTheme),
    image_ref: "./image/map.svg",
    ascii_map: renderAsciiMap(worldData, player.explored_rooms, player.room_id, lang),
  };
}
