import { clamp } from "./combat.js";
import { getNpcName, getNpcTemplate } from "./data.js";
import { calcMaxSkillLevel } from "./formulas.js";
import { addMemoryEntry } from "./memories.js";
import { getMembersByZone } from "./party.js";

export function calcPrisonCapacity(player) {
  return 1 + Math.floor(calcMaxSkillLevel(player?.exp ?? 0) / 10);
}

export function getPrisonCount(world) {
  return getMembersByZone(world, "scroll_prison").length;
}

export function calcInitialObedience(player, npcTpl) {
  const maxLvl = calcMaxSkillLevel(player?.exp ?? 0);
  const npcEff = npcTpl?.effective_level ?? 0;
  return clamp(30 + (maxLvl - npcEff) * 2, 10, 70);
}

export function calcCombatCaptureRate(player, npcState, npcTpl, combat) {
  const maxLvl = calcMaxSkillLevel(player?.exp ?? 0);
  const npcEff = npcTpl?.effective_level ?? 0;
  const hpRatio = npcState.hp_max > 0 ? npcState.hp / npcState.hp_max : 1;
  const busyBonus = (combat?.npc_busy ?? 0) > 0 ? 0.15 : 0;
  const raw = 0.35 + (1 - hpRatio) * 0.45 + (maxLvl - npcEff) * 0.03 + busyBonus;
  return clamp(raw, 0.05, 0.9);
}

export function calcOutCaptureRate(player, npcTpl) {
  const maxLvl = calcMaxSkillLevel(player?.exp ?? 0);
  const npcEff = npcTpl?.effective_level ?? 0;
  return clamp(0.55 + (maxLvl - npcEff) * 0.04, 0.05, 0.95);
}

export function isEligibleInScroll(npcState) {
  const m = npcState?.membership ?? "world_room";
  return m === "party" || m === "scroll_prison" || m === "scroll_guest";
}

export function buildSceneHook(world, spotlightIds, worldData, lang = "zh") {
  if (!spotlightIds || spotlightIds.length === 0) {
    return lang === "en"
      ? "The bluestone courtyard inside the scroll lies quiet and empty."
      : "画卷青石坪上空无一人，唯有灵雾缭绕。";
  }
  const names = spotlightIds.slice(0, 2).map((id) => {
    const st = world.npcs?.[id];
    const tpl = getNpcTemplate(world, id, worldData);
    return getNpcName(st, tpl, lang);
  });
  if (names.length === 1) {
    return lang === "en"
      ? `${names[0]} stands quietly by the stone pillar inside the scroll.`
      : `画卷青石坪上，${names[0]}正静静立于石柱旁。`;
  }
  return lang === "en"
    ? `On the scroll's bluestone terrace, ${names[0]} and ${names[1]} eye each other warily.`
    : `画卷青石坪上，${names[0]}正警惕地打量着石柱旁的${names[1]}。`;
}

function buildRankedScrollLists(world) {
  const partyIds = getMembersByZone(world, "party").map(([id]) => id);
  const prisonPairs = getMembersByZone(world, "scroll_prison").sort(
    (a, b) => (a[1].obedience ?? 50) - (b[1].obedience ?? 50)
  );
  const guestPairs = getMembersByZone(world, "scroll_guest");
  const scrollIds = [...prisonPairs.map(([id]) => id), ...guestPairs.map(([id]) => id)];
  return { partyIds, scrollIds };
}

export function pickInitialSpotlight(world, worldData, { focusId = null, lang = "zh" } = {}) {
  const { partyIds, scrollIds } = buildRankedScrollLists(world);
  const picked = [];
  const addUnique = (id) => {
    if (id && !picked.includes(id) && picked.length < 4 && isEligibleInScroll(world.npcs?.[id])) {
      picked.push(id);
    }
  };

  if (focusId && isEligibleInScroll(world.npcs?.[focusId])) {
    addUnique(focusId);
  }
  for (const id of partyIds.slice(0, 2)) addUnique(id);
  for (const id of scrollIds.slice(0, 2)) addUnique(id);
  for (const id of [...scrollIds, ...partyIds]) {
    if (picked.length >= 4) break;
    addUnique(id);
  }

  return {
    spotlight: picked,
    scene_hook: buildSceneHook(world, picked, worldData, lang),
  };
}

export function sanitizeSpotlight(world, worldData, lang = "zh") {
  if (!world?.active_scroll) return null;
  const current = Array.isArray(world.active_scroll.spotlight) ? world.active_scroll.spotlight : [];
  const valid = [];
  for (const id of current) {
    if (isEligibleInScroll(world.npcs?.[id]) && !valid.includes(id) && valid.length < 4) {
      valid.push(id);
    }
  }
  if (valid.length < 4) {
    const { partyIds, scrollIds } = buildRankedScrollLists(world);
    for (const id of [...partyIds.slice(0, 2), ...scrollIds.slice(0, 2), ...scrollIds, ...partyIds]) {
      if (valid.length >= 4) break;
      if (!valid.includes(id) && isEligibleInScroll(world.npcs?.[id])) {
        valid.push(id);
      }
    }
  }
  world.active_scroll.spotlight = valid;
  world.active_scroll.scene_hook = buildSceneHook(world, valid, worldData, lang);
  return world.active_scroll;
}

export function touchSpotlight(world, npcId, worldData, lang = "zh") {
  if (!world?.active_scroll || !isEligibleInScroll(world.npcs?.[npcId])) {
    return { shifted: false };
  }
  sanitizeSpotlight(world, worldData, lang);
  const list = world.active_scroll.spotlight;
  const existingIdx = list.indexOf(npcId);
  if (existingIdx !== -1) {
    list.splice(existingIdx, 1);
    list.unshift(npcId);
    world.active_scroll.scene_hook = buildSceneHook(world, list, worldData, lang);
    return { shifted: false };
  }
  list.unshift(npcId);
  let evictedId = null;
  if (list.length > 4) {
    evictedId = list.pop();
  }
  world.active_scroll.scene_hook = buildSceneHook(world, list, worldData, lang);
  return { shifted: true, focused_id: npcId, evicted_id: evictedId };
}

export function captureIntoPrison({ save, npcId, npcState, npcTpl, worldData, config, lang = "zh" }) {
  const world = save.world;
  const obedience = calcInitialObedience(save.player, npcTpl);

  if (npcTpl.repeatable === true) {
    if (!world.scroll) {
      world.scroll = { daily_spar_reward_done: false, daily_alignment_templates: [], clone_seq: {} };
    }
    if (!world.scroll.clone_seq) world.scroll.clone_seq = {};
    const seq = (world.scroll.clone_seq[npcTpl.id] ?? 0) + 1;
    world.scroll.clone_seq[npcTpl.id] = seq;
    const cloneId = `${npcTpl.id}_${seq}`;

    const pool = Array.isArray(npcTpl.nickname_pool) && npcTpl.nickname_pool.length > 0
      ? npcTpl.nickname_pool
      : [{ zh: npcTpl.name.zh, en: npcTpl.name.en }];
    const idx = (seq - 1) % pool.length;
    const cycle = Math.floor((seq - 1) / pool.length);
    const baseNick = pool[idx];
    const customName = cycle > 0
      ? { zh: `${baseNick.zh}·${cycle + 1}`, en: `${baseNick.en} #${cycle + 1}` }
      : { zh: baseNick.zh, en: baseNick.en };

    const cloneState = {
      template_id: npcTpl.id,
      custom_name: customName,
      origin_room_id: npcState.origin_room_id ?? npcTpl.room_id,
      origin_region_id: npcState.origin_region_id ?? worldData?.roomsById?.[npcTpl.room_id]?.region_id ?? "pingan",
      membership: "scroll_prison",
      room_id: npcState.room_id ?? npcTpl.room_id,
      hp: Math.max(1, npcState.hp),
      hp_max: npcTpl.hp_max,
      neili: npcState.neili,
      neili_max: npcTpl.neili_max,
      alive: true,
      affinity: npcState.affinity ?? npcTpl.initial_affinity ?? 0,
      obedience,
      personal_bond: false,
      respawn_at_ke: null,
      alerted: false,
      daily_spar_done: false,
      daily_gift_done: false,
      daily_player_gift_done: false,
      daily_capture_locked: false,
      tactical_debuff: null,
    };
    world.npcs[cloneId] = cloneState;

    if (save.memories && Array.isArray(save.memories[`npc:${npcId}`])) {
      save.memories[`npc:${cloneId}`] = save.memories[`npc:${npcId}`];
      delete save.memories[`npc:${npcId}`];
    }

    npcState.alive = false;
    npcState.respawn_at_ke = world.time.total_ke + (npcTpl.respawn_shichen ?? 2) * 8;
    npcState.tactical_debuff = null;

    const note =
      lang === "en"
        ? `${customName.en} was captured into the scroll's Containment Zone.`
        : `被收入画卷禁制区镇压。`;
    addMemoryEntry(save, `npc:${cloneId}`, note, { pin: false, config, lang });
    return { capturedId: cloneId, capturedState: cloneState };
  }

  npcState.membership = "scroll_prison";
  npcState.alive = true;
  npcState.hp = Math.max(1, npcState.hp);
  npcState.obedience = obedience;
  npcState.personal_bond = false;
  npcState.tactical_debuff = null;
  npcState.respawn_at_ke = null;

  const npcName = getNpcName(npcState, npcTpl, lang);
  const note =
    lang === "en"
      ? `${npcName} was captured into the scroll's Containment Zone.`
      : `${npcName}被收入画卷禁制区镇压。`;
  addMemoryEntry(save, `npc:${npcId}`, note, { pin: false, config, lang });
  return { capturedId: npcId, capturedState: npcState };
}
