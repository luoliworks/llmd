import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import {
  calcEffectiveLevel,
  calcHpMax,
  calcMaxNeiliCap,
  calcMaxSkillLevel,
  calcPracticeCost,
} from "../formulas.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { hasPartyTrait } from "../party.js";
import { persistSave } from "../storage.js";
import { advanceTime } from "../time.js";

const VALID_SLOTS = new Set(["force", "sword", "dodge", "magic"]);

export function handleEnable({ args, save, worldData, config, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot change enabled martial arts while in combat.",
      "Finish or flee combat first."
    );
  }

  const slot = args[0];
  const skillArg = args[1];
  if (!slot || !VALID_SLOTS.has(slot) || !skillArg) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Invalid arguments for 'enable'.",
      "Use: enable <force|sword|dodge|magic> <skill_id|none>"
    );
  }

  const player = save.player;
  if (skillArg === "none") {
    player.enabled[slot] = null;
  } else {
    const tpl = worldData.skillsById[skillArg];
    if (!tpl || tpl.category !== "special" || tpl.slot !== slot) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Skill '${skillArg}' is not a valid special skill for slot '${slot}'.`,
        "Use: enable <force|sword|dodge|magic> <skill_id|none>"
      );
    }
    const owned = player.skills?.[skillArg];
    if (!owned || owned.level < 1) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        `You have not learned '${skillArg}' yet.`,
        "Visit Instructor Lin at Zhenyuan Martial Hall (dojo) and talk to him."
      );
    }
    player.enabled[slot] = skillArg;
  }

  const effLevel = calcEffectiveLevel(player, slot);
  if (slot === "force") {
    player.jiali = Math.min(player.jiali ?? 0, effLevel);
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player"]);

  const lang = save.meta.lang === "en" ? "en" : "zh";
  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData, { projection: "minimal" }),
    data: {
      slot,
      enabled: player.enabled[slot],
      effective_level: effLevel,
      jiali: player.jiali,
    },
    gmHint: maybeGmHint(player, config, { lang }),
  });
}

export function handleJiali({ args, save, worldData, config, activeSlot }) {
  const raw = args[0];
  const val = raw !== undefined ? Number(raw) : NaN;
  if (!Number.isInteger(val) || val < 0) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid jiali value: ${raw ?? "(none)"}`,
      "Use: jiali <non-negative integer>"
    );
  }

  const player = save.player;
  const effForce = calcEffectiveLevel(player, "force");
  if (val > effForce) {
    throw new SoftError(
      ERROR_CODES.SKILL_REQUIREMENT_UNMET,
      `Jiali (${val}) cannot exceed your effective Neigong level (${effForce}).`,
      `Set jiali between 0 and ${effForce}.`
    );
  }

  player.jiali = val;
  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player"]);

  const lang = save.meta.lang === "en" ? "en" : "zh";
  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData, { projection: "minimal" }),
    data: {
      jiali: val,
      max_jiali: effForce,
    },
    gmHint: maybeGmHint(player, config, { lang }),
  });
}

export function handleRest({ save, worldData, config, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot rest while in combat.",
      "Finish or flee combat first."
    );
  }
  if (save.world.active_scroll) {
    throw new SoftError(
      ERROR_CODES.IN_SCROLL,
      "Cannot rest in world inns/spots while inside the scroll.",
      "Use 'scroll close' first."
    );
  }

  const player = save.player;
  const room = worldData.roomsById[player.room_id];
  if (!room.can_rest) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      "You cannot rest in this location.",
      "Rest at Humble Cottage (home), Bluestone Square (square), Zhenyuan Martial Hall (dojo), East Village Well (well), or Yuelai Inn (inn)."
    );
  }

  const events = [];
  let data;

  if (room.rest_cost && room.rest_cost > 0) {
    if (player.silver < room.rest_cost) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `Resting at ${room.name.en} costs ${room.rest_cost} silver (you have ${player.silver}).`,
        "Nap for free at a zero-cost rest spot."
      );
    }
    player.silver -= room.rest_cost;
    const timeRes = advanceTime(save.world, player, 16, { inCombat: false, worldData });
    events.push(...timeRes.events);

    player.stats.hp = player.stats.hp_max;
    player.stats.neili = player.stats.neili_max;
    player.stats.jingli = player.stats.jingli_max;
    player.stats.food = 100;
    for (const npcState of Object.values(save.world.npcs || {})) {
      if (npcState.membership === "party" || npcState.membership === "scroll_guest") {
        npcState.hp = npcState.hp_max;
        npcState.neili = npcState.neili_max;
      }
    }
    data = { rest_type: "inn", cost: room.rest_cost, shichen: 2 };
  } else {
    if (player.stats.food < 10) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        "You are too hungry to nap (requires food >= 10).",
        "Drink from your water_flask or eat rations first."
      );
    }
    player.stats.food -= 10;
    const beforeHp = player.stats.hp;
    const healAmt = Math.floor(player.stats.hp_max * 0.3);
    player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + healAmt);
    const timeRes = advanceTime(save.world, player, 16, { inCombat: false, worldData });
    events.push(...timeRes.events);
    for (const npcState of Object.values(save.world.npcs || {})) {
      if (npcState.membership === "party" || npcState.membership === "scroll_guest") {
        npcState.hp = Math.min(npcState.hp_max, npcState.hp + Math.floor(npcState.hp_max * 0.3));
        npcState.neili = Math.min(npcState.neili_max, npcState.neili + Math.floor(npcState.neili_max * 0.3));
      }
    }

    data = {
      rest_type: "free_nap",
      cost: 0,
      shichen: 2,
      hp_gained: player.stats.hp - beforeHp,
    };
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world"]);

  const lang = save.meta.lang === "en" ? "en" : "zh";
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

export function handleExert({ args, save, worldData, config, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Use 'fight <npc_id> --action exert' to circulate Qi during combat.",
      "Run: fight <npc_id> --action exert"
    );
  }
  if (save.world.active_scroll) {
    throw new SoftError(
      ERROR_CODES.IN_SCROLL,
      "Cannot use outside 'exert' while inside the scroll.",
      "Use 'scroll close' first."
    );
  }

  const sub = args[0];
  if (sub !== "recover") {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Unknown exert subcommand: ${sub ?? "(none)"}`,
      "Use: exert recover"
    );
  }

  const player = save.player;
  const forceId = player.enabled?.force;
  const forceTpl = forceId ? worldData.skillsById[forceId] : null;
  const recoverCfg = forceTpl?.exert?.recover ?? null;
  if (!recoverCfg) {
    throw new SoftError(
      ERROR_CODES.SKILL_REQUIREMENT_UNMET,
      "You must enable an inner cultivation art that supports exert recover (e.g. tuna_force or zhongnan_force).",
      "Run: enable force <skill_id>"
    );
  }
  if (player.stats.neili < recoverCfg.neili_cost) {
    throw new SoftError(
      ERROR_CODES.INSUFFICIENT_RESOURCE,
      `exert recover requires ${recoverCfg.neili_cost} Neili (you have ${player.stats.neili}).`,
      "Meditate or rest to restore Neili."
    );
  }

  player.stats.neili -= recoverCfg.neili_cost;
  const beforeHp = player.stats.hp;
  player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + recoverCfg.heal_hp);

  const timeRes = advanceTime(save.world, player, 1, { inCombat: false, worldData });
  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world"]);

  const lang = save.meta.lang === "en" ? "en" : "zh";
  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events: timeRes.events,
    data: {
      action: "recover",
      neili_cost: recoverCfg.neili_cost,
      hp_gained: player.stats.hp - beforeHp,
    },
    gmHint: maybeGmHint(player, config, { lang }),
  });
}

export function handleTrain({ args, flags, save, worldData, config, rng, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot cultivate or practice while in combat.",
      "Finish or flee combat first."
    );
  }
  if (save.world.active_scroll) {
    throw new SoftError(
      ERROR_CODES.IN_SCROLL,
      "Cannot cultivate or practice while inside the scroll.",
      "Use 'scroll close' first."
    );
  }

  const player = save.player;
  const room = worldData.roomsById[player.room_id];
  if (!room.can_train) {
    throw new SoftError(
      ERROR_CODES.ACTION_FORBIDDEN_IN_ROOM,
      "This location is too noisy or unsafe for cultivation.",
      "Train at Humble Cottage (home), Yuelai Inn (inn), or Zhenyuan Martial Hall (dojo)."
    );
  }

  const mode = args[0];
  if (mode !== "meditate" && mode !== "practice") {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid train mode: ${mode ?? "(none)"}`,
      "Use: train <meditate|practice> [--skill <id>] [--shichen <1-6>]"
    );
  }

  const shichen = flags.shichen !== undefined ? Number(flags.shichen) : 1;
  if (!Number.isInteger(shichen) || shichen < 1 || shichen > 6) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid --shichen value: ${flags.shichen}`,
      "Specify an integer between 1 and 6."
    );
  }

  if (player.stats.food <= 0 || player.stats.jingli <= 0) {
    throw new SoftError(
      ERROR_CODES.INSUFFICIENT_RESOURCE,
      "You are exhausted or starving (food == 0 or jingli == 0) and cannot train.",
      "Eat rations, drink water, or rest first."
    );
  }

  const events = [];
  let completedShichen = 0;
  let interrupted = false;
  let data;

  if (mode === "meditate") {
    const maxNeiliCap = calcMaxNeiliCap(player);
    if (player.stats.neili >= player.stats.neili_max && player.stats.neili_max >= maxNeiliCap) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        `Your Neili and Neili cap are already full (${player.stats.neili}/${player.stats.neili_max}, cap ${maxNeiliCap}).`,
        "Practice basic_force or tuna_force to raise your Neili cap."
      );
    }

    let neiliCapGain = 0;
    let hpMaxGain = 0;

    for (let i = 1; i <= shichen; i += 1) {
      if (player.stats.food < 15 || player.stats.jingli < 10) {
        if (i === 1) {
          throw new SoftError(
            ERROR_CODES.INSUFFICIENT_RESOURCE,
            "Insufficient Food (need 15) or Jingli (need 10) to meditate.",
            "Eat rations, drink water, or rest first."
          );
        }
        interrupted = true;
        events.push({
          type: EVENT_TYPES.TRAIN_INTERRUPT,
          reason: "insufficient_resource",
          detail: `Meditation interrupted after ${completedShichen} shichen due to hunger or fatigue.`,
          delta: { neili_max: neiliCapGain, hp_max: hpMaxGain },
        });
        break;
      }

      if (player.stats.neili >= player.stats.neili_max && player.stats.neili_max >= maxNeiliCap) {
        interrupted = true;
        events.push({
          type: EVENT_TYPES.TRAIN_INTERRUPT,
          reason: "cap_reached",
          detail: `Meditation stopped after ${completedShichen} shichen as Neili reached its current limit.`,
          delta: { neili_max: neiliCapGain, hp_max: hpMaxGain },
        });
        break;
      }

      player.stats.food -= 15;
      player.stats.jingli -= 10;
      const timeRes = advanceTime(save.world, player, 8, { inCombat: false, worldData });
      events.push(...timeRes.events);

      if (rng.next("qi_deviation") < 0.02) {
        interrupted = true;
        player.stats.hp = Math.max(1, player.stats.hp - 15);
        player.stats.neili = Math.floor(player.stats.neili / 2);
        events.push({
          type: EVENT_TYPES.QI_DEVIATION,
          detail: "Qi deviated during meditation (-15 HP, Neili halved)!",
          delta: { hp: -15 },
        });
        break;
      }

      if (player.stats.neili_max < maxNeiliCap) {
        const forceTpl = player.enabled?.force ? worldData.skillsById[player.enabled.force] : null;
        const mg = forceTpl?.meditate_gain;
        const gain = mg ? mg.base + Math.floor(player.attrs.con / mg.con_div) : 4;
        const oldNeiliMax = player.stats.neili_max;
        const newNeiliMax = Math.min(maxNeiliCap, oldNeiliMax + gain);
        const actualGain = newNeiliMax - oldNeiliMax;
        player.stats.neili_max = newNeiliMax;
        neiliCapGain += actualGain;

        const oldHpMax = player.stats.hp_max;
        const newHpMax = calcHpMax(player.attrs.con, newNeiliMax);
        const hpDelta = newHpMax - oldHpMax;
        if (hpDelta > 0) {
          player.stats.hp_max = newHpMax;
          player.stats.hp = Math.min(newHpMax, player.stats.hp + hpDelta);
          hpMaxGain += hpDelta;
        }
      }

      // Every completed shichen refills current neili to neili_max
      player.stats.neili = player.stats.neili_max;
      completedShichen += 1;
    }

    if (!interrupted) {
      events.push({
        type: EVENT_TYPES.TRAIN_COMPLETE,
        mode: "meditate",
        shichen: completedShichen,
        delta: { neili_max: neiliCapGain, hp_max: hpMaxGain },
      });
    }

    data = {
      mode: "meditate",
      completed_shichen: completedShichen,
      neili_max_gain: neiliCapGain,
      hp_max_gain: hpMaxGain,
      neili_max: player.stats.neili_max,
      max_neili_cap: maxNeiliCap,
    };
  } else {
    const skillId = flags.skill;
    if (!skillId) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Missing --skill <skill_id> for 'train practice'.",
        "Use: train practice --skill <skill_id> [--shichen <1-6>]"
      );
    }

    const skillTpl = worldData.skillsById[skillId];
    const skillState = player.skills?.[skillId];
    if (!skillTpl || !skillState) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        `You do not know skill '${skillId}'.`,
        "Check your known skills with: status"
      );
    }

    const maxLevel = calcMaxSkillLevel(player.exp);
    const skillCap = skillTpl.max_level ?? 60;
    const baseLevel = skillTpl.base_skill ? (player.skills[skillTpl.base_skill]?.level ?? 0) : skillCap;
    const effectiveCap = Math.min(maxLevel, skillCap, baseLevel);

    if (skillState.level >= effectiveCap) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        `Skill '${skillId}' (${skillState.level}) has reached its current cap (${effectiveCap}).`,
        skillTpl.base_skill && baseLevel < maxLevel
          ? `Raise ${skillTpl.base_skill} first.`
          : "Gain more combat/quest experience to raise your skill cap."
      );
    }

    if (player.potential <= 0) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        "You have 0 potential remaining.",
        "Earn potential from daily micro-quests or sparring with Instructor Lin."
      );
    }

    const baseRatePerShichen = 15 + Math.floor(player.attrs.int / 2);
    const ratePerShichen = hasPartyTrait(save.world, "spar_partner", worldData)
      ? Math.floor(baseRatePerShichen * 1.15)
      : baseRatePerShichen;
    let totalPotentialSpent = 0;
    let levelsGained = 0;

    for (let i = 1; i <= shichen; i += 1) {
      if (player.stats.food < 15 || player.stats.jingli < 12) {
        if (i === 1) {
          throw new SoftError(
            ERROR_CODES.INSUFFICIENT_RESOURCE,
            "Insufficient Food (need 15) or Jingli (need 12) to practice.",
            "Eat rations, drink water, or rest first."
          );
        }
        interrupted = true;
        events.push({
          type: EVENT_TYPES.TRAIN_INTERRUPT,
          reason: "insufficient_resource",
          detail: `Practice interrupted after ${completedShichen} shichen due to hunger or fatigue.`,
          delta: { potential_spent: totalPotentialSpent, levels_gained: levelsGained },
        });
        break;
      }

      if (player.potential <= 0 || skillState.level >= effectiveCap) {
        interrupted = true;
        events.push({
          type: EVENT_TYPES.TRAIN_INTERRUPT,
          reason: player.potential <= 0 ? "out_of_potential" : "cap_reached",
          detail: `Practice stopped after ${completedShichen} shichen.`,
          delta: { potential_spent: totalPotentialSpent, levels_gained: levelsGained },
        });
        break;
      }

      player.stats.food -= 15;
      player.stats.jingli -= 12;
      const timeRes = advanceTime(save.world, player, 8, { inCombat: false, worldData });
      events.push(...timeRes.events);

      if (rng.next("qi_deviation") < 0.02) {
        interrupted = true;
        player.stats.hp = Math.max(1, player.stats.hp - 15);
        player.stats.neili = Math.floor(player.stats.neili / 2);
        events.push({
          type: EVENT_TYPES.QI_DEVIATION,
          detail: "Qi deviated during practice (-15 HP, Neili halved)!",
          delta: { hp: -15 },
        });
        break;
      }

      const potToSpend = Math.min(ratePerShichen, player.potential);
      player.potential -= potToSpend;
      totalPotentialSpent += potToSpend;
      skillState.progress = (skillState.progress ?? 0) + potToSpend;

      while (skillState.level < effectiveCap) {
        const nextCost = calcPracticeCost(skillState.level + 1, player.attrs.int);
        if (skillState.progress < nextCost) break;
        skillState.progress -= nextCost;
        skillState.level += 1;
        levelsGained += 1;
      }

      completedShichen += 1;

      if ((player.potential <= 0 || skillState.level >= effectiveCap) && i < shichen) {
        interrupted = true;
        events.push({
          type: EVENT_TYPES.TRAIN_INTERRUPT,
          reason: player.potential <= 0 ? "out_of_potential" : "cap_reached",
          detail: `Practice stopped after ${completedShichen} shichen.`,
          delta: { potential_spent: totalPotentialSpent, levels_gained: levelsGained },
        });
        break;
      }
    }

    if (!interrupted) {
      events.push({
        type: EVENT_TYPES.TRAIN_COMPLETE,
        mode: "practice",
        skill_id: skillId,
        shichen: completedShichen,
        delta: { potential_spent: totalPotentialSpent, levels_gained: levelsGained },
      });
    }

    data = {
      mode: "practice",
      skill_id: skillId,
      completed_shichen: completedShichen,
      potential_spent: totalPotentialSpent,
      levels_gained: levelsGained,
      level: skillState.level,
      progress: skillState.progress,
      effective_cap: effectiveCap,
    };
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world"]);

  const lang = save.meta.lang === "en" ? "en" : "zh";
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
