import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { addInvItem, hasInvItem, removeInvItem } from "../inventory.js";
import { addMemoryEntry } from "../memories.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { persistSave } from "../storage.js";
import { advanceTime } from "../time.js";

function findCompletableQuestsAtNpc(save, npcId, worldData) {
  const active = save.world.quests?.active || [];
  const matches = [];
  for (const q of active) {
    const tpl = worldData.questsById[q.id];
    if (!tpl) continue;
    if (q.id === "find_sewing_kit" && npcId === "granny_zhang" && hasInvItem(save.player, "sewing_kit")) {
      matches.push({ active: q, tpl });
    } else if (q.id === "deliver_herbs" && npcId === q.recipient && hasInvItem(save.player, "herb_parcel")) {
      matches.push({ active: q, tpl });
    } else if (q.id === "fetch_water" && npcId === "xiaoer" && hasInvItem(save.player, "water_bucket")) {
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

    if (save.world.npcs[tpl.giver]) {
      save.world.npcs[tpl.giver].affinity += 2;
    }
    if (active.recipient && active.recipient !== tpl.giver && save.world.npcs[active.recipient]) {
      save.world.npcs[active.recipient].affinity += 1;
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
  if (targetTpl.id === "find_sewing_kit") {
    const rooms = targetTpl.spawn_rooms;
    const spawnRoom = rooms[rng.int(0, rooms.length - 1, "sewing_kit_room")];
    if (!Array.isArray(save.world.ground_items[spawnRoom])) {
      save.world.ground_items[spawnRoom] = [];
    }
    save.world.ground_items[spawnRoom].push(targetTpl.item_id);
    activeEntry.spawn_room = spawnRoom;
  } else if (targetTpl.id === "deliver_herbs") {
    const recips = targetTpl.possible_recipients;
    const recipient = recips[rng.int(0, recips.length - 1, "herb_recipient")];
    activeEntry.recipient = recipient;
    addInvItem(save.player, targetTpl.item_id, 1, { undroppable: true });
  } else if (targetTpl.id === "fetch_water") {
    activeEntry.action_room = targetTpl.action_room;
  }

  save.world.quests.active.push(activeEntry);
  const questDetail = {
    ...activeEntry,
    name: targetTpl.name[lang] ?? targetTpl.name.zh,
    item_id: targetTpl.item_id ?? null,
    desc: targetTpl.desc?.[lang] ?? targetTpl.desc?.zh ?? "",
  };
  if (targetTpl.id === "fetch_water") {
    questDetail.action_hint = "take water_bucket";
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

export function handleTalk({ args, save, worldData, config, rng, activeSlot }) {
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
      "Use: talk <npc_id> [quest [quest_id]]"
    );
  }

  const npcState = save.world.npcs?.[npcId];
  const tpl = worldData.npcsById[npcId];
  if (!npcState || !tpl || !npcState.alive || npcState.room_id !== save.player.room_id) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `NPC '${npcId}' is not present here.`,
      "Run: look"
    );
  }

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const events = [];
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
    data = qRes.data;
  } else {
    const learnedSkills = [];
    if (npcId === "master_lin" && Array.isArray(tpl.teaches_skills)) {
      for (const skillId of tpl.teaches_skills) {
        if (!save.player.skills[skillId]) {
          save.player.skills[skillId] = { level: 1, progress: 0 };
          learnedSkills.push(skillId);
        }
      }
      if (learnedSkills.length > 0) {
        const note =
          lang === "en"
            ? "Apprenticed under Instructor Lin and learned 3 special martial arts."
            : "拜师林教头，免费习得基础吐纳诀、青云剑法与草上飞。";
        addMemoryEntry(save, "player", note, { pin: false, config, lang });
        addMemoryEntry(save, "npc:master_lin", note, { pin: false, config, lang });
      }
    }

    if (npcId === "granny_zhang" && npcState.affinity >= 10 && !npcState.daily_gift_done) {
      npcState.daily_gift_done = true;
      addInvItem(save.player, "ration", 1);
      events.push({
        type: EVENT_TYPES.AFFINITY_PERK,
        perk: "daily_gift",
        npc_id: npcId,
        item_id: "ration",
        qty: 1,
        detail: "Granny Zhang slipped a warm pack of travel rations into your hands.",
      });
    }

    if (npcId === "xiaoer" && npcState.affinity >= 10 && !save.world.flags.temple_intel_known) {
      save.world.flags.temple_intel_known = true;
      events.push({
        type: EVENT_TYPES.AFFINITY_PERK,
        perk: "temple_intel",
        npc_id: npcId,
        flag: "temple_intel_known",
        detail: "Xiao'er whispered the Ruined Temple bandit's weakness (one-time DC -2 on tactical check).",
      });
    }

    data = {
      npc_id: npcId,
      npc_name: tpl.name[lang] ?? tpl.name.zh,
      voice: tpl.voice[lang] ?? tpl.voice.zh,
      affinity: npcState.affinity,
      learned_skills: learnedSkills,
      boss_defeated_celebration: Boolean(save.world.flags?.boss_defeated),
    };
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
