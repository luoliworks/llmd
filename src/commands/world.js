import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import {
  getVisibleRegionIds,
  renderWorldAsciiMap,
  writeMapSvg,
  writeWorldMapSvg,
} from "../map.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { hasPartyTrait } from "../party.js";
import { persistSave } from "../storage.js";
import { advanceTime, KE_PER_SHICHEN, VALID_TIME_FORMATS } from "../time.js";

export function handleWorld({ save, worldData, activeSlot }) {
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const currentRegionId =
    worldData.roomsById[save.player.room_id]?.region_id ?? save.meta.region_id ?? "pingan";
  const explored = new Set(save.player.explored_regions || [currentRegionId]);
  const visible = getVisibleRegionIds(worldData, save.player.explored_regions);

  const sorted = [...worldData.regions].sort((a, b) => a.world_coord.x - b.world_coord.x);
  const regions = sorted.map((reg) => {
    if (!visible.has(reg.id)) {
      return {
        world_coord: { ...reg.world_coord },
        revealed: false,
        explored: false,
        is_current: false,
      };
    }
    return {
      id: reg.id,
      name: reg.name[lang] ?? reg.name.zh,
      theme: reg.theme,
      level_hint: reg.level_hint,
      world_coord: { ...reg.world_coord },
      revealed: true,
      explored: explored.has(reg.id),
      is_current: reg.id === currentRegionId,
    };
  });

  writeWorldMapSvg(worldData, save.player.explored_regions, currentRegionId, lang);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    data: {
      current_region_id: currentRegionId,
      regions,
      world_ascii_map: renderWorldAsciiMap(
        worldData,
        save.player.explored_regions,
        currentRegionId,
        lang
      ),
      world_image_ref: "./image/world_map.svg",
    },
  });
}

export function handleTravel({ args, flags, save, worldData, config, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot travel between cities while in combat.",
      "Finish combat or use: fight <npc_id> --action flee"
    );
  }
  if (save.world.active_scroll) {
    throw new SoftError(
      ERROR_CODES.IN_SCROLL,
      "Cannot travel between cities while inside the scroll.",
      "Use 'scroll close' first."
    );
  }

  const targetRegionId = args[0];
  if (!targetRegionId || !worldData.regionsById?.[targetRegionId]) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid or missing destination region: ${targetRegionId ?? "(none)"}`,
      "Use: travel <region_id> [--carriage] (run 'world' to inspect reachable destinations)."
    );
  }

  const oldRoomId = save.player.room_id;
  const oldRoom = worldData.roomsById[oldRoomId];
  const currentRegionId = oldRoom?.region_id ?? save.meta.region_id ?? "pingan";

  if (targetRegionId === currentRegionId) {
    throw new SoftError(
      ERROR_CODES.ALREADY_IN_REGION,
      `You are already in '${targetRegionId}'.`,
      "Use 'world' to view adjacent regions."
    );
  }

  const routesFromHere = worldData.travelRoutesByRoom?.[oldRoomId] || [];
  const route = routesFromHere.find((r) => r.target_region === targetRegionId);
  if (!route) {
    throw new SoftError(
      ERROR_CODES.NO_TRAVEL_ROUTE,
      `There is no direct overland route to '${targetRegionId}' from here.`,
      "Move to the corresponding city gate or post road first."
    );
  }

  if (route.unlock_flag && !save.world.flags?.[route.unlock_flag]) {
    throw new SoftError(
      ERROR_CODES.REGION_LOCKED,
      `The road to '${targetRegionId}' is currently blocked (requires '${route.unlock_flag}').`,
      "Clear the local crisis before heading out."
    );
  }

  const useCarriage = Boolean(flags.carriage);
  if (useCarriage && save.player.silver < route.carriage_silver) {
    throw new SoftError(
      ERROR_CODES.INSUFFICIENT_RESOURCE,
      `Hiring a carriage requires ${route.carriage_silver} silver (you have ${save.player.silver}).`,
      "Travel on foot or earn more silver first."
    );
  }

  const shichenCost = useCarriage
    ? Math.floor(route.travel_shichen / 2)
    : route.travel_shichen;
  const hasGuide = hasPartyTrait(save.world, "guide", worldData);
  const rawFood = useCarriage ? Math.floor(route.food_cost / 2) : route.food_cost;
  const rawJingli = useCarriage ? Math.floor(route.jingli_cost / 2) : route.jingli_cost;
  const foodCost = hasGuide ? Math.floor(rawFood * 0.75) : rawFood;
  const jingliCost = hasGuide ? Math.floor(rawJingli * 0.75) : rawJingli;
  const silverCost = useCarriage ? route.carriage_silver : 0;

  if (silverCost > 0) {
    save.player.silver -= silverCost;
  }

  const foodBefore = save.player.stats.food;
  const jingliBefore = save.player.stats.jingli;
  const foodDeficit = Math.max(0, foodCost - foodBefore);
  const jingliDeficit = Math.max(0, jingliCost - jingliBefore);
  save.player.stats.food = Math.max(0, foodBefore - foodCost);
  save.player.stats.jingli = Math.max(0, jingliBefore - jingliCost);

  const events = [];
  const totalDeficit = foodDeficit + jingliDeficit;
  if (totalDeficit > 0) {
    const rawDamage = Math.floor(totalDeficit / 2);
    const hpBefore = save.player.stats.hp;
    const hpAfter = Math.max(1, hpBefore - rawDamage);
    const actualDamage = hpBefore - hpAfter;
    save.player.stats.hp = hpAfter;
    events.push({
      type: EVENT_TYPES.TRAVEL_EXHAUSTED,
      detail: `Forced march despite low rations/stamina; suffered ${actualDamage} exhaustion HP loss.`,
      food_deficit: foodDeficit,
      jingli_deficit: jingliDeficit,
      hp_loss: actualDamage,
    });
  }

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

  const timeRes = advanceTime(save.world, save.player, shichenCost * KE_PER_SHICHEN, {
    inCombat: false,
    worldData,
    recoverJingli: false,
  });
  events.push(...timeRes.events);

  save.player.room_id = route.entry_room;
  save.meta.region_id = targetRegionId;
  if (!save.player.explored_rooms.includes(route.entry_room)) {
    save.player.explored_rooms.push(route.entry_room);
  }
  if (!Array.isArray(save.player.explored_regions)) {
    save.player.explored_regions = [currentRegionId];
  }
  const newlyDiscovered = !save.player.explored_regions.includes(targetRegionId);
  if (newlyDiscovered) {
    save.player.explored_regions.push(targetRegionId);
    events.push({
      type: EVENT_TYPES.REGION_DISCOVERED,
      region_id: targetRegionId,
      detail: `Discovered new region '${targetRegionId}'.`,
    });
  }

  events.push({
    type: EVENT_TYPES.REGION_TRAVELED,
    from_region: currentRegionId,
    to_region: targetRegionId,
    carriage: useCarriage,
    shichen: shichenCost,
    delta: {
      silver: -silverCost,
      food: save.player.stats.food - foodBefore,
      jingli: save.player.stats.jingli - jingliBefore,
    },
  });

  save.player.turn_count = (save.player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world"], worldData);

  const lang = save.meta.lang === "en" ? "en" : "zh";
  writeMapSvg(worldData, save.player.explored_rooms, save.player.room_id, lang);
  writeWorldMapSvg(worldData, save.player.explored_regions, targetRegionId, lang);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    gmHint: maybeGmHint(save.player, config, { lang }),
  });
}

export function handleTimefmt({ args, save, worldData, config, activeSlot }) {
  const fmt = args[0];
  if (!fmt || !VALID_TIME_FORMATS.has(fmt)) {
    throw new SoftError(
      ERROR_CODES.INVALID_TIME_FORMAT,
      `Invalid time format '${fmt ?? "(none)"}'.`,
      "Use: timefmt <shichen|clock|auto>"
    );
  }

  const prev = save.meta.time_format ?? "shichen";
  save.meta.time_format = fmt;
  save.player.turn_count = (save.player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player"], worldData);

  const lang = save.meta.lang === "en" ? "en" : "zh";
  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events: [
      {
        type: EVENT_TYPES.TIMEFMT_CHANGED,
        from: prev,
        to: fmt,
        detail: `Time display format switched to '${fmt}'.`,
      },
    ],
    gmHint: maybeGmHint(save.player, config, { lang }),
  });
}
