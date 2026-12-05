import {
  adjustNpcAffinity,
  adjustPlayerAlignment,
  AFFINITY_RESENTFUL_THRESHOLD,
  getAffinityDeltaHint,
  getAffinityTier,
  getAffinityTierLabel,
  TALK_AFFINITY_MAX_DELTA,
  TALK_AFFINITY_MIN_DELTA,
  TALK_DAILY_AFFINITY_CAP,
} from "../affinity.js";
import { getNpcName, getNpcTemplate, isNpcInWorldRoom } from "../data.js";
import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { addInvItem, hasInvItem, removeInvItem } from "../inventory.js";
import { addMemoryEntry } from "../memories.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { touchSpotlight } from "../scroll.js";
import { persistSave } from "../storage.js";
import { advanceTime, createEmptyTalkAffinityDaily, KE_PER_DAY } from "../time.js";

function findCompletableQuestsAtNpc(save, npcId, worldData) {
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

function handleQuestTalk({ save, npcId, questFilter, worldData, rng, lang }) {
  const events = [];
  const completable = findCompletableQuestsAtNpc(save, npcId, worldData);
  const filteredCompletable = questFilter
    ? completable.filter((c) => c.tpl.id === questFilter)
    : completable;

  // Priority: complete a ready quest first
  if (filteredCompletable.length > 0) {
    const { active, tpl } = filteredCompletable[0];
    const usedToday = save.world.quests.quests_daily_usage?.[tpl.id] ?? 0;
    if (usedToday >= tpl.daily_limit) {
      throw new SoftError(
        ERROR_CODES.QUEST_LIMIT_REACHED,
        `Daily limit (${tpl.daily_limit}) reached for quest '${tpl.id}'.`,
        "Wait until Zi Q1 tomorrow to turn in more."
      );
    }

    removeInvItem(save.player, tpl.item_id, 1);
    const idx = save.world.quests.active.indexOf(active);
    if (idx !== -1) save.world.quests.active.splice(idx, 1);

    save.world.quests.quests_daily_usage[tpl.id] = usedToday + 1;
    save.player.exp += tpl.rewards.exp;
    save.player.potential += tpl.rewards.potential;
    save.player.silver += tpl.rewards.silver;
    adjustPlayerAlignment(save.player, 2);

    if (save.world.npcs[tpl.giver]) {
      adjustNpcAffinity(save.world.npcs[tpl.giver], 2);
    }
    if (active.recipient && active.recipient !== tpl.giver && save.world.npcs[active.recipient]) {
      adjustNpcAffinity(save.world.npcs[active.recipient], 1);
    }

    events.push({
      type: EVENT_TYPES.QUEST_COMPLETED,
      quest_id: tpl.id,
      quest_name: tpl.name[lang] ?? tpl.name.zh,
      rewards: { ...tpl.rewards },
    });

    const remaining = findCompletableQuestsAtNpc(save, npcId, worldData).map((c) => c.tpl.id);
    return {
      events,
      data: {
        npc_id: npcId,
        quest_action: "completed",
        quest_id: tpl.id,
        rewards: { ...tpl.rewards },
        remaining_completable: remaining,
      },
    };
  }

  // Otherwise try to accept a quest offered by this NPC
  const offered = worldData.quests.filter((q) => q.giver === npcId);
  const targetTpl = questFilter ? offered.find((q) => q.id === questFilter) : offered[0];

  if (!targetTpl) {
    throw new SoftError(
      ERROR_CODES.QUEST_NOT_ACTIVE,
      `NPC '${npcId}' has no matching quest to accept or turn in.`,
      "Check your active quests with: status"
    );
  }

  const alreadyActive = (save.world.quests?.active || []).some((q) => q.id === targetTpl.id);
  if (alreadyActive) {
    throw new SoftError(
      ERROR_CODES.QUEST_LIMIT_REACHED,
      `Quest '${targetTpl.id}' is already active.`,
      "Complete your current task before accepting it again."
    );
  }

  const usedToday = save.world.quests?.quests_daily_usage?.[targetTpl.id] ?? 0;
  if (usedToday >= targetTpl.daily_limit) {
    throw new SoftError(
      ERROR_CODES.QUEST_LIMIT_REACHED,
      `Daily limit (${targetTpl.daily_limit}) reached for quest '${targetTpl.id}'.`,
      "Try again after Zi Q1 tomorrow."
    );
  }

  const activeEntry = { id: targetTpl.id };
  if (targetTpl.type === "find_item") {
    const rooms = targetTpl.spawn_rooms;
    const spawnRoom = rooms[rng.int(0, rooms.length - 1, `${targetTpl.id}_room`)];
    if (!Array.isArray(save.world.ground_items[spawnRoom])) {
      save.world.ground_items[spawnRoom] = [];
    }
    save.world.ground_items[spawnRoom].push(targetTpl.item_id);
    activeEntry.spawn_room = spawnRoom;
  } else if (targetTpl.type === "deliver_item") {
    const recips = targetTpl.possible_recipients;
    const recipient = recips[rng.int(0, recips.length - 1, `${targetTpl.id}_recipient`)];
    activeEntry.recipient = recipient;
    addInvItem(save.player, targetTpl.item_id, 1, { undroppable: true });
  } else if (targetTpl.type === "fetch_action") {
    activeEntry.action_room = targetTpl.action_room;
  }

  save.world.quests.active.push(activeEntry);
  const questDetail = {
    ...activeEntry,
    name: targetTpl.name[lang] ?? targetTpl.name.zh,
    item_id: targetTpl.item_id ?? null,
    desc: targetTpl.desc?.[lang] ?? targetTpl.desc?.zh ?? "",
  };
  if (targetTpl.type === "fetch_action") {
    questDetail.action_hint = `take ${targetTpl.item_id}`;
  }

  events.push({
    type: EVENT_TYPES.QUEST_ACCEPTED,
    quest_id: targetTpl.id,
    quest_name: targetTpl.name[lang] ?? targetTpl.name.zh,
    item_id: targetTpl.item_id ?? null,
    desc: targetTpl.desc?.[lang] ?? targetTpl.desc?.zh ?? "",
    ...activeEntry,
  });

  return {
    events,
    data: {
      npc_id: npcId,
      quest_action: "accepted",
      quest: questDetail,
    },
  };
}

function parseTalkAffinityDelta(raw) {
  const str = String(raw).trim();
  if (!/^[+-]?\d+$/.test(str)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid --affinity value: '${raw}'.`,
      `Use an integer between ${TALK_AFFINITY_MIN_DELTA} and ${TALK_AFFINITY_MAX_DELTA} (e.g. --affinity 2 or --affinity -1).`
    );
  }
  const n = Number(str);
  if (!Number.isInteger(n) || n < TALK_AFFINITY_MIN_DELTA || n > TALK_AFFINITY_MAX_DELTA) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `--affinity delta (${n}) must be between ${TALK_AFFINITY_MIN_DELTA} and ${TALK_AFFINITY_MAX_DELTA}.`,
      `Use: talk <npc_id> --affinity <-3..+3>`
    );
  }
  return n;
}

export function handleTalk({ args, flags, save, worldData, config, rng, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot converse normally while in combat.",
      "Finish or flee combat first."
    );
  }

  const npcId = args[0];
  if (!npcId) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Missing npc_id for 'talk'.",
      "Use: talk <npc_id> [quest [quest_id]] [--affinity <-3..+3>]"
    );
  }

  const npcState = save.world.npcs?.[npcId];
  const tpl = getNpcTemplate(save.world, npcId, worldData);
  const membership = npcState?.membership ?? "world_room";
  const inScroll = Boolean(save.world.active_scroll);
  const validOutside = isNpcInWorldRoom(npcState, save.player.room_id) || membership === "party";
  const validInScroll =
    Boolean(npcState) &&
    (membership === "party" || membership === "scroll_prison" || membership === "scroll_guest");
  if (!npcState || !tpl || !(inScroll ? validInScroll : validOutside)) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `NPC '${npcId}' is not present here.`,
      "Run: look"
    );
  }

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const npcName = getNpcName(npcState, tpl, lang);
  const events = [];
  let affinityDeltaApplied = 0;
  let affinityCapped = false;
  let affinityHint = null;

  if (flags?.affinity !== undefined) {
    if (membership === "world_room" && Array.isArray(tpl.allowed_modes) && tpl.allowed_modes.includes("kill")) {
      throw new SoftError(
        ERROR_CODES.COMBAT_MODE_FORBIDDEN,
        `Cannot adjust affinity via talk for hostile NPC '${npcName}' in the world.`,
        "Capture them into the scroll first if you wish to talk."
      );
    }
    const requestedDelta = parseTalkAffinityDelta(flags.affinity);
    const dayIndex = Math.floor((save.world.time?.total_ke ?? 0) / KE_PER_DAY);
    if (!save.world.talk_affinity_daily || save.world.talk_affinity_daily.day_index !== dayIndex) {
      save.world.talk_affinity_daily = createEmptyTalkAffinityDaily(dayIndex);
    }
    const byNpc = save.world.talk_affinity_daily.by_npc;
    const usedToday = byNpc[npcId] ?? 0;
    const remaining = Math.max(0, TALK_DAILY_AFFINITY_CAP - usedToday);

    let effectiveDelta = requestedDelta;
    if (Math.abs(requestedDelta) > remaining) {
      effectiveDelta = requestedDelta > 0 ? remaining : -remaining;
      affinityCapped = true;
    }

    if (effectiveDelta !== 0) {
      const res = adjustNpcAffinity(npcState, effectiveDelta);
      affinityDeltaApplied = res.appliedDelta;
      if (affinityDeltaApplied !== 0) {
        byNpc[npcId] = usedToday + Math.abs(affinityDeltaApplied);
        const tier = getAffinityTier(res.after);
        const tierLabel = getAffinityTierLabel(tier, lang);
        affinityHint = getAffinityDeltaHint(affinityDeltaApplied, npcName, lang);
        events.push({
          type: EVENT_TYPES.AFFINITY_CHANGED,
          npc_id: npcId,
          npc_name: npcName,
          delta: affinityDeltaApplied,
          affinity: res.after,
          tier,
          tier_label: tierLabel,
          hint: affinityHint,
        });
      }
    }
  }

  let data;

  if (args[1] === "quest") {
    const qRes = handleQuestTalk({
      save,
      npcId,
      questFilter: args[2],
      worldData,
      rng,
      lang,
    });
    events.push(...qRes.events);
    const tier = getAffinityTier(npcState.affinity);
    data = {
      ...qRes.data,
      affinity: npcState.affinity,
      affinity_tier: tier,
      affinity_tier_label: getAffinityTierLabel(tier, lang),
      affinity_delta: affinityDeltaApplied,
      affinity_capped: affinityCapped,
      affinity_hint: affinityHint,
    };
  } else {
    const learnedSkills = [];
    let teachRefused = false;
    const teachAllowed = !tpl.teach_requires_flag || Boolean(save.world.flags?.[tpl.teach_requires_flag]);
    if (Array.isArray(tpl.teaches_skills) && tpl.teaches_skills.length > 0 && teachAllowed) {
      const hasUnlearned = tpl.teaches_skills.some((skillId) => !save.player.skills[skillId]);
      if (hasUnlearned && (npcState.affinity ?? 0) <= AFFINITY_RESENTFUL_THRESHOLD) {
        teachRefused = true;
      } else {
        for (const skillId of tpl.teaches_skills) {
          if (!save.player.skills[skillId]) {
            save.player.skills[skillId] = { level: 1, progress: 0 };
            learnedSkills.push(skillId);
          }
        }
        if (learnedSkills.length > 0) {
          const masterName = tpl.name[lang] ?? tpl.name.zh;
          const skillNames = learnedSkills
            .map((id) => worldData.skillsById[id]?.name?.[lang] ?? id)
            .join(lang === "en" ? ", " : "、");
          const note =
            lang === "en"
              ? `Apprenticed under ${masterName} and learned ${learnedSkills.length} martial arts (${skillNames}).`
              : `拜师${masterName}，免费习得${skillNames}。`;
          addMemoryEntry(save, "player", note, { pin: false, config, lang });
          addMemoryEntry(save, `npc:${npcId}`, note, { pin: false, config, lang });
        }
      }
    }

    const perk = tpl.affinity_perk;
    if (perk && npcState.affinity >= perk.threshold) {
      if (perk.type === "daily_gift" && !npcState.daily_gift_done) {
        npcState.daily_gift_done = true;
        addInvItem(save.player, perk.item_id, perk.qty ?? 1);
        events.push({
          type: EVENT_TYPES.AFFINITY_PERK,
          perk: "daily_gift",
          npc_id: npcId,
          item_id: perk.item_id,
          qty: perk.qty ?? 1,
          detail: `${tpl.name[lang] ?? tpl.name.zh} slipped a gift (${perk.item_id}) into your hands.`,
        });
      } else if ((perk.type === "temple_intel" || perk.type === "intel") && perk.flag && !save.world.flags[perk.flag]) {
        save.world.flags[perk.flag] = true;
        events.push({
          type: EVENT_TYPES.AFFINITY_PERK,
          perk: perk.perk_name ?? perk.type,
          npc_id: npcId,
          flag: perk.flag,
          detail: `${tpl.name[lang] ?? tpl.name.zh} shared confidential tactical intel (one-time DC -2 on tactical check).`,
        });
      }
    }

    const tier = getAffinityTier(npcState.affinity);
    data = {
      npc_id: npcId,
      npc_name: npcName,
      voice: tpl.voice[lang] ?? tpl.voice.zh,
      affinity: npcState.affinity,
      affinity_tier: tier,
      affinity_tier_label: getAffinityTierLabel(tier, lang),
      affinity_delta: affinityDeltaApplied,
      affinity_capped: affinityCapped,
      affinity_hint: affinityHint,
      learned_skills: learnedSkills,
      ...(teachRefused ? { teach_refused: true } : {}),
      boss_defeated_celebration: Boolean(save.world.flags?.boss_defeated),
    };
  }

  if (inScroll) {
    const shift = touchSpotlight(save.world, npcId, worldData, lang);
    if (shift.shifted) {
      events.push({
        type: EVENT_TYPES.SPOTLIGHT_SHIFTED,
        focused_id: shift.focused_id,
        evicted_id: shift.evicted_id,
      });
    }
  }

  const timeRes = advanceTime(save.world, save.player, 1, { inCombat: false, worldData });
  events.push(...timeRes.events);
  save.player.turn_count = (save.player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world", "memories"]);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data,
    gmHint: maybeGmHint(save.player, config, { lang }),
  });
}
