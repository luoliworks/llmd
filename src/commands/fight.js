import { adjustNpcAffinity, adjustPlayerAlignment } from "../affinity.js";
import {
  calcEnemySplashDamage,
  calcFleeRate,
  clamp,
  getActiveAttackProfile,
  grantMasterLinDailySpar,
  handlePlayerDefeatedRescued,
  resolveAllyStrike,
  resolveNpcStrike,
  resolvePlayerStrike,
  restoreNpcFull,
  STANCE_MODS,
} from "../combat.js";
import { getNpcName, getNpcTemplate, isNpcInWorldRoom } from "../data.js";
import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { calcEffectiveLevel } from "../formulas.js";
import { addMemoryEntry } from "../memories.js";
import { applyFieldCareHeal, calcPrisonerNeiliCost } from "../party.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import {
  calcCombatCaptureRate,
  calcPrisonCapacity,
  captureIntoPrison,
  getPrisonCount,
} from "../scroll.js";
import { persistSave } from "../storage.js";
import { advanceTime, KE_PER_SHICHEN } from "../time.js";

const VALID_ACTIONS = new Set(["attack", "perform", "exert", "flee", "summon", "capture"]);
const VALID_MODES = new Set(["spar", "kill"]);

function settleEnemyDefeatOrCapture({
  save,
  npcId,
  npcState,
  npcTpl,
  combat,
  captured = false,
  worldData,
  config,
  lang,
}) {
  const events = [];
  save.world.active_combat = null;

  if (!captured) {
    npcState.alive = false;
    if (npcTpl.respawn_shichen !== null && npcTpl.respawn_shichen !== undefined) {
      npcState.respawn_at_ke = save.world.time.total_ke + npcTpl.respawn_shichen * KE_PER_SHICHEN;
    }
  }

  const rewards = npcTpl.rewards ? { ...npcTpl.rewards } : { exp: 0, potential: 0, silver: 0 };
  save.player.exp += rewards.exp;
  save.player.potential += rewards.potential;
  save.player.silver += rewards.silver;

  if (!captured && npcTpl.beg_mercy_hp_ratio) {
    events.push({
      type: EVENT_TYPES.NPC_BEG_MERCY,
      npc_id: npcTpl.id,
      rewards,
      detail: `${npcTpl.name[lang] ?? npcTpl.name.zh} threw down their weapon, begged for mercy, and fled.`,
    });
  }

  if (npcTpl.defeat_flag) {
    save.world.flags[npcTpl.defeat_flag] = true;
    adjustPlayerAlignment(save.player, 15);

    const bossRegionId = worldData.roomsById?.[npcTpl.room_id]?.region_id ?? "pingan";
    for (const [otherId, otherState] of Object.entries(save.world.npcs || {})) {
      if (otherState.membership === "gone" || otherState.membership === "scroll_prison") continue;
      if (otherState.origin_region_id !== bossRegionId) continue;
      const otherTpl = getNpcTemplate(save.world, otherId, worldData);
      if (!otherTpl?.recruitable) continue;
      if (otherTpl.alignment_tag === "righteous" || otherTpl.alignment_tag === "neutral") {
        adjustNpcAffinity(otherState, 12);
      }
    }

    const daysElapsed = Math.floor(save.world.time.total_ke / 96) + 1;
    const method = combat.debuff ? "tactical" : "direct";
    const npcName = npcTpl.name[lang] ?? npcTpl.name.zh;

    if (npcTpl.id === "bandit_boss") {
      const effSword = calcEffectiveLevel(save.player, "sword");
      const note =
        lang === "en"
          ? `${captured ? "Captured" : "Defeated"} One-Eyed Saber Bandit at Ruined Temple (${method}) on Day ${daysElapsed}.`
          : `于城郊破庙${captured ? "生擒" : "击败"}独眼刀客（${method === "tactical" ? "智取" : "硬刚"}），历经 ${daysElapsed} 日。`;
      addMemoryEntry(save, "player", note, { pin: true, config, lang, onPinFull: "demote_oldest" });
      events.push({
        type: EVENT_TYPES.DEMO_CLEARED,
        npc_id: npcTpl.id,
        days_elapsed: daysElapsed,
        method,
        captured,
        effective_sword_level: effSword,
        rewards,
        detail: note,
      });
      events.push({
        type: EVENT_TYPES.REGION_UNLOCKED,
        region_id: "changan",
        from_room: "road",
        detail: "With the bandit neutralized, the western post road to Chang'an is now open.",
      });
    } else {
      const note =
        lang === "en"
          ? `${captured ? "Captured" : "Defeated"} ${npcName} (${method}) on Day ${daysElapsed}.`
          : `${captured ? "生擒" : "击败"}${npcName}（${method === "tactical" ? "智取" : "硬刚"}），历经 ${daysElapsed} 日。`;
      addMemoryEntry(save, "player", note, { pin: true, config, lang, onPinFull: "demote_oldest" });
      events.push({
        type: EVENT_TYPES.BOSS_DEFEATED,
        npc_id: npcTpl.id,
        defeat_flag: npcTpl.defeat_flag,
        days_elapsed: daysElapsed,
        method,
        captured,
        rewards,
        detail: note,
      });
    }
  } else {
    if (!save.world.scroll) {
      save.world.scroll = { daily_spar_reward_done: false, daily_alignment_templates: [], clone_seq: {} };
    }
    if (!Array.isArray(save.world.scroll.daily_alignment_templates)) {
      save.world.scroll.daily_alignment_templates = [];
    }
    const tplId = npcTpl.id;
    if (!save.world.scroll.daily_alignment_templates.includes(tplId)) {
      save.world.scroll.daily_alignment_templates.push(tplId);
      adjustPlayerAlignment(save.player, 5);
    }
  }

  applyFieldCareHeal(save, worldData, events, lang);
  return { ended: true, outcome: captured ? "captured" : "kill_win", rewards, events };
}

function finishScrollSpar({ save, npcId, npcState, npcTpl, combat, playerWon, events }) {
  const player = save.player;
  player.stats.hp = combat.pre_spar_player_hp ?? player.stats.hp;
  player.stats.neili = combat.pre_spar_player_neili ?? player.stats.neili;
  npcState.hp = combat.pre_spar_npc_hp ?? npcState.hp_max;
  npcState.neili = combat.pre_spar_npc_neili ?? npcState.neili_max;
  save.world.active_combat = null;

  let rewards = null;
  let obedienceDelta = 0;
  const beforeOb = npcState.obedience ?? 30;

  if (playerWon) {
    npcState.obedience = clamp(beforeOb + 15, 0, 100);
    obedienceDelta = npcState.obedience - beforeOb;
    adjustNpcAffinity(npcState, -2);
    const isHostile = Array.isArray(npcTpl.allowed_modes) && npcTpl.allowed_modes.includes("kill");
    if (!isHostile) {
      adjustPlayerAlignment(player, -5);
    }
    if (!save.world.scroll) {
      save.world.scroll = { daily_spar_reward_done: false, daily_alignment_templates: [], clone_seq: {} };
    }
    if (!save.world.scroll.daily_spar_reward_done) {
      save.world.scroll.daily_spar_reward_done = true;
      const eff = npcTpl.effective_level ?? 0;
      rewards = {
        exp: clamp(eff, 10, 60),
        potential: clamp(Math.floor(eff * 1.3), 15, 80),
      };
      player.exp += rewards.exp;
      player.potential += rewards.potential;
    }
  } else {
    npcState.obedience = clamp(beforeOb - 5, 0, 100);
    obedienceDelta = npcState.obedience - beforeOb;
  }

  events.push({
    type: EVENT_TYPES.SCROLL_SPAR_COMPLETE,
    npc_id: npcId,
    winner: playerWon ? "player" : npcId,
    obedience: npcState.obedience,
    obedience_delta: obedienceDelta,
    rewards,
  });
  return { rewards, outcome: playerWon ? "spar_win" : "spar_loss" };
}

function handleVictory({ save, npcId, npcState, npcTpl, combat, worldData, config, lang }) {
  if (combat.mode === "spar") {
    const events = [];
    save.world.active_combat = null;
    restoreNpcFull(npcState, npcTpl);
    const rewards = grantMasterLinDailySpar(save, npcState, npcTpl);
    events.push({
      type: EVENT_TYPES.COMBAT_SPAR_END,
      winner: "player",
      npc_id: npcTpl.id,
      rewards,
      detail: rewards
        ? `Instructor Lin nodded in approval (+${rewards.exp} exp, +${rewards.potential} potential).`
        : `${npcTpl.name[lang] ?? npcTpl.name.zh} stepped back and cupped hands in concession.`,
    });
    return { ended: true, outcome: "spar_win", rewards, events };
  }

  return settleEnemyDefeatOrCapture({
    save,
    npcId,
    npcState,
    npcTpl,
    combat,
    captured: false,
    worldData,
    config,
    lang,
  });
}

export function handleFight({ args, flags, save, worldData, config, rng, activeSlot }) {
  const player = save.player;
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const existingCombat = save.world.active_combat;

  const npcId = args[0] ?? existingCombat?.npc_id;
  if (!npcId) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Missing npc_id for 'fight'.",
      "Use: fight <npc_id> [--mode <spar|kill>] [--stance <aggro|defend|evade>] [--action <attack|perform|exert|flee>]"
    );
  }

  const isScrollSpar = existingCombat?.combat_scene === "scroll_spar";
  const npcState = save.world.npcs?.[npcId];
  const npcTpl = getNpcTemplate(save.world, npcId, worldData);

  if (isScrollSpar) {
    if (existingCombat.npc_id !== npcId) {
      throw new SoftError(
        ERROR_CODES.IN_COMBAT,
        `You are already in a scroll spar with '${existingCombat.npc_id}'.`,
        `Continue fighting '${existingCombat.npc_id}' or flee first.`
      );
    }
    if (!npcState || !npcTpl || npcState.membership !== "scroll_prison") {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Prisoner '${npcId}' is not in containment.`);
    }
  } else {
    if (!isNpcInWorldRoom(npcState, player.room_id) || !npcTpl) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `NPC '${npcId}' is not present here.`,
        "Run: look"
      );
    }
    if (!npcTpl.allowed_modes || npcTpl.allowed_modes.length === 0) {
      throw new SoftError(
        ERROR_CODES.NON_COMBAT_NPC,
        `${npcTpl.name[lang] ?? npcTpl.name.zh} is not a combatant.`,
        "You cannot fight peaceful townsfolk."
      );
    }
  }

  let mode = flags.mode;
  if (existingCombat) {
    if (existingCombat.npc_id !== npcId) {
      throw new SoftError(
        ERROR_CODES.IN_COMBAT,
        `You are already in combat with '${existingCombat.npc_id}'.`,
        `Continue fighting '${existingCombat.npc_id}' or flee first.`
      );
    }
    if (mode && mode !== existingCombat.mode) {
      throw new SoftError(
        ERROR_CODES.COMBAT_MODE_FORBIDDEN,
        `Cannot switch combat mode from '${existingCombat.mode}' to '${mode}' mid-fight.`,
        "Omit --mode to continue the current fight."
      );
    }
    mode = existingCombat.mode;
  } else {
    if (!mode) {
      mode = npcTpl.allowed_modes[0];
    }
    if (!VALID_MODES.has(mode) || !npcTpl.allowed_modes.includes(mode)) {
      throw new SoftError(
        ERROR_CODES.COMBAT_MODE_FORBIDDEN,
        `Mode '${mode}' is forbidden against '${npcId}'.`,
        `Allowed modes: ${npcTpl.allowed_modes.join(", ")}`
      );
    }
  }

  const stance = flags.stance ?? "normal";
  if (!STANCE_MODS[stance]) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid stance '${stance}'.`,
      "Use: aggro, defend, or evade."
    );
  }

  const action = flags.action ?? "attack";
  if (!VALID_ACTIONS.has(action)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid action '${action}'.`,
      "Use: attack, perform, exert, flee, summon, or capture."
    );
  }

  if (action === "capture") {
    if (!existingCombat) {
      throw new SoftError(ERROR_CODES.NOT_IN_COMBAT, "Cannot use 'fight --action capture' outside of combat.");
    }
    if (mode !== "kill" || isScrollSpar) {
      throw new SoftError(ERROR_CODES.COMBAT_MODE_FORBIDDEN, "Capture is only allowed in world kill-mode combat.");
    }
    if (!npcTpl.capturable) {
      throw new SoftError(
        ERROR_CODES.NPC_NON_CAPTURABLE,
        `${getNpcName(npcState, npcTpl, lang)} cannot be captured into the scroll.`
      );
    }
    const prisonCap = calcPrisonCapacity(player);
    if (getPrisonCount(save.world) >= prisonCap) {
      throw new SoftError(
        ERROR_CODES.SCROLL_PRISON_FULL,
        `Scroll Containment Zone is full (${prisonCap}/${prisonCap}).`,
        "Release a prisoner or raise your martial cap first."
      );
    }
    if (npcState.hp >= npcState.hp_max * 0.3) {
      throw new SoftError(
        ERROR_CODES.TARGET_NOT_WEAKENED,
        `${getNpcName(npcState, npcTpl, lang)} is not weakened below 30% HP (${npcState.hp}/${npcState.hp_max}).`,
        "Weaken the enemy below 30% HP before attempting capture."
      );
    }
  }

  let summonTargetId = null;
  let summonTargetState = null;
  let summonTargetTpl = null;
  if (action === "summon") {
    if (!existingCombat) {
      throw new SoftError(ERROR_CODES.NOT_IN_COMBAT, "Cannot summon an ally outside of combat.");
    }
    if (mode !== "kill" || isScrollSpar) {
      throw new SoftError(ERROR_CODES.COMBAT_MODE_FORBIDDEN, "Cannot summon allies during a 1v1 spar.");
    }
    summonTargetId = flags.target;
    if (!summonTargetId) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Missing --target <npc_id> for 'fight --action summon'.",
        "Use: fight <enemy_id> --action summon --target <npc_id>"
      );
    }
    if (summonTargetId === existingCombat.ally_id) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `'${summonTargetId}' is already your active combat ally.`,
        "Choose a different party member or prisoner."
      );
    }
    summonTargetState = save.world.npcs?.[summonTargetId];
    summonTargetTpl = getNpcTemplate(save.world, summonTargetId, worldData);
    const m = summonTargetState?.membership ?? "world_room";
    if (!summonTargetState || !summonTargetTpl || (m !== "party" && m !== "scroll_prison")) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `NPC '${summonTargetId}' is not an eligible party member or scroll prisoner.`
      );
    }
    if (Array.isArray(existingCombat.retreated_ally_ids) && existingCombat.retreated_ally_ids.includes(summonTargetId)) {
      throw new SoftError(
        ERROR_CODES.ALLY_ALREADY_RETREATED,
        `${getNpcName(summonTargetState, summonTargetTpl, lang)} has already retreated in this battle.`
      );
    }
    if (summonTargetState.hp <= Math.floor(summonTargetState.hp_max * 0.2)) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `${getNpcName(summonTargetState, summonTargetTpl, lang)} is too injured (HP <= 20%) to enter combat.`
      );
    }
    if (m === "scroll_prison") {
      const needNeili = calcPrisonerNeiliCost(summonTargetTpl.effective_level);
      if (player.stats.neili < needNeili) {
        throw new SoftError(
          ERROR_CODES.INSUFFICIENT_RESOURCE,
          `Summoning prisoner ${getNpcName(summonTargetState, summonTargetTpl, lang)} requires ${needNeili} Neili (you have ${player.stats.neili}).`
        );
      }
    }
  }

  // Action pre-checks before mutating combat state
  const activeForceTpl = player.enabled?.force ? worldData.skillsById[player.enabled.force] : null;
  const activeExertCfg = activeForceTpl?.exert?.recover ?? null;
  const { atkSkillTpl } = getActiveAttackProfile(player, worldData);
  const activePerformCfg = atkSkillTpl?.perform ?? null;

  if (action === "perform") {
    const atkLvl = atkSkillTpl ? (player.skills?.[atkSkillTpl.id]?.level ?? 0) : 0;
    const weaponTpl = player.equipped_weapon ? worldData.itemsById[player.equipped_weapon] : null;
    const reqWeaponType = atkSkillTpl?.requires_weapon_type;
    const weaponOk = !reqWeaponType || weaponTpl?.weapon_type === reqWeaponType;
    if (!activePerformCfg || !weaponOk || atkLvl < activePerformCfg.unlock_level) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        activePerformCfg
          ? `${activePerformCfg.name.en} (perform) requires ${atkSkillTpl.id} enabled (level >= ${activePerformCfg.unlock_level})${reqWeaponType ? ` and a ${reqWeaponType} equipped` : ""}.`
          : "No special attack (perform) available for your currently equipped weapon and enabled skill.",
        "Equip the matching weapon (sword or staff), enable a martial art/spell, and reach its unlock level."
      );
    }
    if (player.stats.neili < activePerformCfg.neili_cost) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `perform requires ${activePerformCfg.neili_cost} Neili (you have ${player.stats.neili}).`,
        "Use attack, exert, or flee."
      );
    }
  } else if (action === "exert") {
    if (!activeExertCfg) {
      throw new SoftError(
        ERROR_CODES.SKILL_REQUIREMENT_UNMET,
        "exert requires an inner cultivation art that supports recover enabled.",
        "Use attack or flee."
      );
    }
    if (player.stats.neili < activeExertCfg.neili_cost) {
      throw new SoftError(
        ERROR_CODES.INSUFFICIENT_RESOURCE,
        `exert requires ${activeExertCfg.neili_cost} Neili (you have ${player.stats.neili}).`,
        "Use attack or flee."
      );
    }
  }

  const events = [];
  const isNewCombat = !existingCombat;
  let combat = existingCombat;

  if (isNewCombat) {
    let initialAllyId = null;
    if (mode === "kill" && save.world.party?.combat_ally_id) {
      const presetId = save.world.party.combat_ally_id;
      const presetState = save.world.npcs?.[presetId];
      const presetTpl = getNpcTemplate(save.world, presetId, worldData);
      const pm = presetState?.membership ?? "world_room";
      if (presetState && presetTpl && (pm === "party" || pm === "scroll_prison")) {
        const hpOk = presetState.hp > Math.floor(presetState.hp_max * 0.2);
        const neiliOk =
          pm !== "scroll_prison" || player.stats.neili >= calcPrisonerNeiliCost(presetTpl.effective_level);
        if (hpOk && neiliOk) {
          initialAllyId = presetId;
        }
      }
    }

    combat = {
      npc_id: npcId,
      mode,
      combat_scene: "world",
      ally_id: initialAllyId,
      round: 0,
      player_busy: 0,
      npc_busy: 0,
      enemy_initiative: false,
      boss_cleave_used: false,
      boss_recover_used: false,
      capture_window_shown: false,
      retreated_ally_ids: [],
      debuff: null,
    };

    // Hand off pre-combat tactical debuff into active_combat.debuff and stop 2-ke timer
    if (npcState.tactical_debuff) {
      const td = npcState.tactical_debuff;
      npcState.tactical_debuff = null;

      if (td.type === "ambush") {
        const pct = td.critical ? 0.3 : 0.2;
        const dmg = Math.max(1, Math.floor(npcState.hp_max * pct));
        npcState.hp = Math.max(1, npcState.hp - dmg);
        combat.npc_busy = 1;
        combat.debuff = { type: "ambush", upfront_damage: dmg };
      } else if (td.type === "impaired") {
        combat.debuff = { type: "impaired", penalty: td.critical ? 6 : 4, segments_left: 2 };
      } else if (td.type === "unbalanced") {
        combat.npc_busy = 1;
        combat.debuff = { type: "unbalanced", dmg_mult: 0.75 };
      }
      events.push({
        type: EVENT_TYPES.AMBUSH_TRIGGERED,
        npc_id: npcId,
        tactic: td.type,
        voice: npcTpl.voice[lang] ?? npcTpl.voice.zh,
      });
    } else if (npcState.alerted) {
      if (npcState.fumble_initiative) {
        combat.enemy_initiative = true;
        npcState.fumble_initiative = false;
      }
      events.push({
        type: EVENT_TYPES.AMBUSH_SPOTTED,
        npc_id: npcId,
        enemy_initiative: combat.enemy_initiative,
        voice: npcTpl.voice[lang] ?? npcTpl.voice.zh,
      });
    }

    save.world.active_combat = combat;
  }

  // Deduct per-segment stamina/food
  player.stats.food = Math.max(0, player.stats.food - 2);
  player.stats.jingli = Math.max(0, player.stats.jingli - 4);
  advanceTime(save.world, player, 1, { inCombat: true, worldData });

  const exchanges = [];
  let segmentOutcome = "ongoing";
  let rewards = null;

  if (action === "capture") {
    const capRate = calcCombatCaptureRate(player, npcState, npcTpl, combat);
    const success = rng.next("combat_capture") < capRate;
    if (success) {
      const capRes = captureIntoPrison({ save, npcId, npcState, npcTpl, worldData, config, lang });
      const settle = settleEnemyDefeatOrCapture({
        save,
        npcId,
        npcState,
        npcTpl,
        combat,
        captured: true,
        worldData,
        config,
        lang,
      });
      events.push({
        type: EVENT_TYPES.CAPTURE_SUCCESS,
        npc_id: capRes.capturedId,
        template_id: npcTpl.id,
        npc_name: getNpcName(capRes.capturedState, npcTpl, lang),
        obedience: capRes.capturedState.obedience,
        rewards: settle.rewards,
      });
      events.push(...settle.events);
      segmentOutcome = "captured";
      rewards = settle.rewards;
    } else {
      events.push({
        type: EVENT_TYPES.CAPTURE_FAILED,
        npc_id: npcId,
        npc_name: getNpcName(npcState, npcTpl, lang),
      });
      if (combat.npc_busy > 0) {
        combat.npc_busy -= 1;
        exchanges.push({ actor: "npc", skipped: "busy", npc_busy_left: combat.npc_busy });
      } else {
        const counter = resolveNpcStrike({
          player,
          npcState,
          npcTpl,
          activeCombat: combat,
          stance: "normal",
          rng,
        });
        exchanges.push(counter);
        if (player.stats.hp <= 0) {
          events.push(...handlePlayerDefeatedRescued({ save, npcState, npcTpl, worldData, config }));
          segmentOutcome = "player_defeated";
        }
      }
    }
  } else if (action === "summon") {
    combat.ally_id = summonTargetId;
    events.push({
      type: EVENT_TYPES.COMPANION_ACTION,
      action: "summon",
      npc_id: summonTargetId,
      npc_name: getNpcName(summonTargetState, summonTargetTpl, lang),
    });
    if (combat.npc_busy > 0) {
      combat.npc_busy -= 1;
      exchanges.push({ actor: "npc", skipped: "busy", npc_busy_left: combat.npc_busy });
    } else {
      const counter = resolveNpcStrike({
        player,
        npcState,
        npcTpl,
        activeCombat: combat,
        stance: "normal",
        rng,
      });
      exchanges.push(counter);
      if (player.stats.hp <= 0) {
        events.push(...handlePlayerDefeatedRescued({ save, npcState, npcTpl, worldData, config }));
        segmentOutcome = "player_defeated";
      }
    }
  } else if (action === "flee") {
    const rate = calcFleeRate({ player, npcTpl, activeCombat: combat, stance });
    const fled = rng.next("flee") < rate;
    if (fled) {
      if (isScrollSpar) {
        const res = finishScrollSpar({ save, npcId, npcState, npcTpl, combat, playerWon: false, events });
        rewards = res.rewards;
      } else {
        save.world.active_combat = null;
        restoreNpcFull(npcState, npcTpl);
      }
      events.push({
        type: EVENT_TYPES.COMBAT_FLEE,
        success: true,
        npc_id: npcId,
      });
      segmentOutcome = "fled";
    } else {
      const strike = resolveNpcStrike({
        player,
        npcState,
        npcTpl,
        activeCombat: combat,
        stance,
        rng,
      });
      exchanges.push(strike);
      events.push({
        type: EVENT_TYPES.COMBAT_FLEE,
        success: false,
        npc_id: npcId,
        strike,
      });
      if (mode === "kill" && player.stats.hp <= 0) {
        events.push(...handlePlayerDefeatedRescued({ save, npcState, npcTpl, worldData, config }));
        segmentOutcome = "player_defeated";
      } else if (mode === "spar" && player.stats.hp <= Math.floor(player.stats.hp_max * 0.1)) {
        if (isScrollSpar) {
          const res = finishScrollSpar({ save, npcId, npcState, npcTpl, combat, playerWon: false, events });
          rewards = res.rewards;
        } else {
          save.world.active_combat = null;
          restoreNpcFull(npcState, npcTpl);
          events.push({ type: EVENT_TYPES.COMBAT_SPAR_END, winner: npcId });
        }
        segmentOutcome = "spar_loss";
      }
    }
  } else {
    const maxExchanges = action === "perform" ? 1 : rng.int(3, 5, "segment_len");
    let enemyFirstPending = combat.enemy_initiative;
    combat.enemy_initiative = false;
    let firstCapturePauseTriggered = false;
    let enemyAttackedInSegment = false;

    const allyStance = save.world.party?.stance ?? "assist";
    const isSynergyTurn = mode === "kill" && (action === "attack" || action === "exert");

    // Pre-segment prisoner obedience & backlash check
    let prisonerAllyParticipated = false;
    let prisonerAllyIdForDrain = null;
    let prisonerAllyTplForDrain = null;
    let prisonerDisobeyed = false;
    let prisonerBacklashed = false;

    if (isSynergyTurn && combat.ally_id) {
      const aId = combat.ally_id;
      const aState = save.world.npcs?.[aId];
      const aTpl = getNpcTemplate(save.world, aId, worldData);
      if (aState && aTpl && aState.membership === "scroll_prison") {
        prisonerAllyParticipated = true;
        prisonerAllyIdForDrain = aId;
        prisonerAllyTplForDrain = aTpl;
        const ob = aState.obedience ?? 30;
        if (ob >= 30 && ob <= 59) {
          if (rng.next("prisoner_obey") < 0.2) {
            prisonerDisobeyed = true;
            events.push({
              type: EVENT_TYPES.PRISONER_DISOBEY,
              npc_id: aId,
              npc_name: getNpcName(aState, aTpl, lang),
              voice: aTpl.voice?.[lang] ?? aTpl.voice?.zh ?? "",
            });
          }
        } else if (ob < 30) {
          const rOb = rng.next("prisoner_obey");
          if (rOb < 0.1) {
            prisonerBacklashed = true;
            const dmg = Math.max(5, Math.floor(player.stats.hp_max * 0.08));
            player.stats.hp = Math.max(1, player.stats.hp - dmg);
            if (!Array.isArray(combat.retreated_ally_ids)) combat.retreated_ally_ids = [];
            if (!combat.retreated_ally_ids.includes(aId)) combat.retreated_ally_ids.push(aId);
            combat.ally_id = null;
            events.push({
              type: EVENT_TYPES.PRISONER_BACKLASH,
              npc_id: aId,
              npc_name: getNpcName(aState, aTpl, lang),
              damage: dmg,
              voice: aTpl.voice?.[lang] ?? aTpl.voice?.zh ?? "",
            });
          } else if (rOb < 0.3) {
            prisonerDisobeyed = true;
            events.push({
              type: EVENT_TYPES.PRISONER_DISOBEY,
              npc_id: aId,
              npc_name: getNpcName(aState, aTpl, lang),
              voice: aTpl.voice?.[lang] ?? aTpl.voice?.zh ?? "",
            });
          }
        }
      }
    }

    const stanceCancelled = prisonerDisobeyed || prisonerBacklashed;

    const damageAllyAndCheckRetreat = (dmg) => {
      if (!combat.ally_id || dmg <= 0) return;
      const aId = combat.ally_id;
      const aState = save.world.npcs?.[aId];
      const aTpl = getNpcTemplate(save.world, aId, worldData);
      if (!aState || !aTpl) return;
      aState.hp = Math.max(1, aState.hp - dmg);
      if (aState.hp <= Math.floor(aState.hp_max * 0.2)) {
        if (!Array.isArray(combat.retreated_ally_ids)) combat.retreated_ally_ids = [];
        if (!combat.retreated_ally_ids.includes(aId)) {
          combat.retreated_ally_ids.push(aId);
        }
        combat.ally_id = null;
        events.push({
          type: EVENT_TYPES.COMPANION_RETREAT,
          npc_id: aId,
          npc_name: getNpcName(aState, aTpl, lang),
          hp: aState.hp,
          hp_max: aState.hp_max,
        });
      }
    };

    for (let i = 0; i < maxExchanges; i += 1) {
      combat.round += 1;

      const runEnemyTurn = () => {
        if (combat.npc_busy > 0) {
          combat.npc_busy -= 1;
          exchanges.push({ actor: "npc", skipped: "busy", npc_busy_left: combat.npc_busy });
          return false;
        }
        const activeAllyNow = isSynergyTurn && !stanceCancelled && Boolean(combat.ally_id);
        const nStrike = resolveNpcStrike({
          player,
          npcState,
          npcTpl,
          activeCombat: combat,
          stance,
          rng,
          extraHitMod: activeAllyNow && allyStance === "support" ? -0.1 : 0,
          guardMitigation: activeAllyNow && allyStance === "guard",
        });
        if (nStrike.boss_skill !== "recover") {
          enemyAttackedInSegment = true;
        }
        if (nStrike.guard_shared > 0) {
          damageAllyAndCheckRetreat(nStrike.guard_shared);
        }
        exchanges.push(nStrike);
        if (nStrike.boss_skill) {
          events.push({
            type: EVENT_TYPES.COMBAT_BOSS_SKILL,
            skill: nStrike.boss_skill,
            npc_id: npcId,
            strike: nStrike,
          });
        }
        if (mode === "kill" && player.stats.hp <= 0) {
          events.push(...handlePlayerDefeatedRescued({ save, npcState, npcTpl, worldData, config }));
          segmentOutcome = "player_defeated";
          return true;
        }
        if (mode === "spar" && player.stats.hp <= Math.floor(player.stats.hp_max * 0.1)) {
          if (isScrollSpar) {
            const res = finishScrollSpar({ save, npcId, npcState, npcTpl, combat, playerWon: false, events });
            rewards = res.rewards;
          } else {
            save.world.active_combat = null;
            restoreNpcFull(npcState, npcTpl);
            const sparRewards = grantMasterLinDailySpar(save, npcState, npcTpl);
            if (sparRewards) rewards = sparRewards;
            events.push({ type: EVENT_TYPES.COMBAT_SPAR_END, winner: npcId, rewards: sparRewards });
          }
          segmentOutcome = "spar_loss";
          return true;
        }
        return false;
      };

      if (enemyFirstPending && i === 0) {
        enemyFirstPending = false;
        if (runEnemyTurn()) break;
      }

      // Player turn
      if (i === 0 && action === "exert") {
        player.stats.neili -= activeExertCfg.neili_cost;
        const before = player.stats.hp;
        player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + activeExertCfg.heal_hp);
        exchanges.push({
          actor: "player",
          action: "exert",
          heal: player.stats.hp - before,
          player_hp: player.stats.hp,
        });
      } else {
        const pStrike = resolvePlayerStrike({
          player,
          npcState,
          npcTpl,
          activeCombat: combat,
          stance,
          rng,
          isPerform: i === 0 && action === "perform",
          worldData,
        });
        exchanges.push(pStrike);

        const npcDefeated =
          (mode === "kill" && npcTpl.beg_mercy_hp_ratio && npcState.hp <= Math.floor(npcState.hp_max * npcTpl.beg_mercy_hp_ratio)) ||
          (mode === "kill" && npcState.hp <= 0) ||
          (mode === "spar" && npcState.hp <= Math.floor(npcState.hp_max * 0.1));

        if (npcDefeated) {
          if (isScrollSpar) {
            const res = finishScrollSpar({ save, npcId, npcState, npcTpl, combat, playerWon: true, events });
            rewards = res.rewards;
            segmentOutcome = res.outcome;
          } else {
            const vRes = handleVictory({ save, npcId, npcState, npcTpl, combat, worldData, config, lang });
            events.push(...vRes.events);
            segmentOutcome = vRes.outcome;
            rewards = vRes.rewards;
          }
          break;
        }
      }

      // Perform ends segment immediately after player's 1st exchange, leaving npc_busy=1 intact
      if (i === 0 && action === "perform") {
        break;
      }

      // Enemy turn
      if (runEnemyTurn()) break;

      // Pause early if either side < 30% HP
      if (
        i >= 0 &&
        (player.stats.hp < player.stats.hp_max * 0.3 || npcState.hp < npcState.hp_max * 0.3)
      ) {
        if (mode === "kill" && npcTpl.capturable && npcState.hp < npcState.hp_max * 0.3 && !combat.capture_window_shown) {
          combat.capture_window_shown = true;
          firstCapturePauseTriggered = true;
          events.push({
            type: EVENT_TYPES.CAPTURE_WINDOW_OPENED,
            npc_id: npcId,
            npc_name: getNpcName(npcState, npcTpl, lang),
            hp: npcState.hp,
            hp_max: npcState.hp_max,
          });
        }
        break;
      }
    }

    // Companion synergy at end of attack/exert segment
    if (isSynergyTurn && !stanceCancelled && combat.ally_id && segmentOutcome === "ongoing") {
      const aId = combat.ally_id;
      const aState = save.world.npcs?.[aId];
      const aTpl = getNpcTemplate(save.world, aId, worldData);

      if (aState && aTpl) {
        if (allyStance === "assist") {
          if (!firstCapturePauseTriggered) {
            const aStrike = resolveAllyStrike({
              allyState: aState,
              allyTpl: aTpl,
              npcState,
              npcTpl,
              activeCombat: combat,
              rng,
            });
            events.push({
              type: EVENT_TYPES.COMPANION_ACTION,
              action: "assist",
              npc_id: aId,
              npc_name: getNpcName(aState, aTpl, lang),
              strike: aStrike,
            });

            const npcDefeatedByAlly =
              (npcTpl.beg_mercy_hp_ratio && npcState.hp <= Math.floor(npcState.hp_max * npcTpl.beg_mercy_hp_ratio)) ||
              npcState.hp <= 0;
            if (npcDefeatedByAlly) {
              const vRes = handleVictory({ save, npcId, npcState, npcTpl, combat, worldData, config, lang });
              events.push(...vRes.events);
              segmentOutcome = vRes.outcome;
              rewards = vRes.rewards;
            } else if (npcTpl.capturable && npcState.hp < npcState.hp_max * 0.3 && !combat.capture_window_shown) {
              combat.capture_window_shown = true;
              events.push({
                type: EVENT_TYPES.CAPTURE_WINDOW_OPENED,
                npc_id: npcId,
                npc_name: getNpcName(npcState, npcTpl, lang),
                hp: npcState.hp,
                hp_max: npcState.hp_max,
              });
            }
          }
          if (segmentOutcome === "ongoing" && enemyAttackedInSegment && combat.ally_id && rng.next("ally_splash") < 0.3) {
            const splash = calcEnemySplashDamage({ allyTpl: aTpl, npcTpl, activeCombat: combat, rng });
            damageAllyAndCheckRetreat(splash);
          }
        } else if (allyStance === "support") {
          if (rng.next("ally_support_busy") < 0.25) {
            combat.npc_busy = Math.max(combat.npc_busy ?? 0, 1);
            events.push({
              type: EVENT_TYPES.COMPANION_ACTION,
              action: "support",
              npc_id: aId,
              npc_name: getNpcName(aState, aTpl, lang),
              npc_busy: combat.npc_busy,
            });
          }
          if (enemyAttackedInSegment && combat.ally_id && rng.next("ally_splash") < 0.1) {
            const splash = calcEnemySplashDamage({ allyTpl: aTpl, npcTpl, activeCombat: combat, rng });
            damageAllyAndCheckRetreat(splash);
          }
        }
      }
    }

    // Segment-end prisoner Neili drain (skipped only if backlashed)
    if (isSynergyTurn && prisonerAllyParticipated && !prisonerBacklashed && prisonerAllyTplForDrain) {
      const drainCost = calcPrisonerNeiliCost(prisonerAllyTplForDrain.effective_level);
      if (player.stats.neili < drainCost) {
        player.stats.neili = 0;
        if (save.world.active_combat && save.world.active_combat.ally_id === prisonerAllyIdForDrain) {
          save.world.active_combat.ally_id = null;
        }
        const aState = save.world.npcs?.[prisonerAllyIdForDrain];
        events.push({
          type: EVENT_TYPES.SCROLL_ALLY_RECALLED,
          npc_id: prisonerAllyIdForDrain,
          npc_name: getNpcName(aState, prisonerAllyTplForDrain, lang),
          reason: "insufficient_neili",
        });
      } else {
        player.stats.neili -= drainCost;
      }
    }

    if (save.world.active_combat?.debuff?.type === "impaired") {
      save.world.active_combat.debuff.segments_left -= 1;
      if (save.world.active_combat.debuff.segments_left <= 0) {
        save.world.active_combat.debuff = null;
      }
    }
  }

  if (exchanges.length > 0) {
    events.unshift({
      type: EVENT_TYPES.COMBAT_SEGMENT,
      npc_id: npcId,
      mode,
      stance,
      exchanges,
    });
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world", "memories"]);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data: {
      npc_id: npcId,
      mode,
      stance,
      action,
      outcome: segmentOutcome,
      npc_hp: npcState.alive ? `${npcState.hp}/${npcState.hp_max}` : "0/0",
      rewards,
    },
    gmHint: maybeGmHint(player, config, { force: isNewCombat, lang }),
  });
}
