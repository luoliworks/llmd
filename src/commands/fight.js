import { adjustNpcAffinity, adjustPlayerAlignment } from "../affinity.js";
import {
  calcFleeRate,
  getActiveAttackProfile,
  grantMasterLinDailySpar,
  handlePlayerDefeatedRescued,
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
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { persistSave } from "../storage.js";
import { advanceTime, KE_PER_SHICHEN } from "../time.js";

const VALID_ACTIONS = new Set(["attack", "perform", "exert", "flee"]);
const VALID_MODES = new Set(["spar", "kill"]);

function handleVictory({ save, npcState, npcTpl, combat, worldData, config, lang }) {
  const events = [];
  save.world.active_combat = null;

  if (combat.mode === "spar") {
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

  // kill mode victory
  npcState.alive = false;
  if (npcTpl.respawn_shichen !== null && npcTpl.respawn_shichen !== undefined) {
    npcState.respawn_at_ke = save.world.time.total_ke + npcTpl.respawn_shichen * KE_PER_SHICHEN;
  }

  const rewards = npcTpl.rewards ? { ...npcTpl.rewards } : { exp: 0, potential: 0, silver: 0 };
  save.player.exp += rewards.exp;
  save.player.potential += rewards.potential;
  save.player.silver += rewards.silver;

  if (npcTpl.beg_mercy_hp_ratio) {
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
          ? `Defeated One-Eyed Saber Bandit at Ruined Temple (${method}) on Day ${daysElapsed}.`
          : `于城郊破庙击败独眼刀客（${method === "tactical" ? "智取" : "硬刚"}），历经 ${daysElapsed} 日。`;
      addMemoryEntry(save, "player", note, { pin: true, config, lang, onPinFull: "demote_oldest" });
      events.push({
        type: EVENT_TYPES.DEMO_CLEARED,
        npc_id: npcTpl.id,
        days_elapsed: daysElapsed,
        method,
        effective_sword_level: effSword,
        rewards,
        detail: note,
      });
      events.push({
        type: EVENT_TYPES.REGION_UNLOCKED,
        region_id: "changan",
        from_room: "road",
        detail: "With the bandit defeated, the western post road to Chang'an is now open.",
      });
    } else {
      const note =
        lang === "en"
          ? `Defeated ${npcName} (${method}) on Day ${daysElapsed}.`
          : `击败${npcName}（${method === "tactical" ? "智取" : "硬刚"}），历经 ${daysElapsed} 日。`;
      addMemoryEntry(save, "player", note, { pin: true, config, lang, onPinFull: "demote_oldest" });
      events.push({
        type: EVENT_TYPES.BOSS_DEFEATED,
        npc_id: npcTpl.id,
        defeat_flag: npcTpl.defeat_flag,
        days_elapsed: daysElapsed,
        method,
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

  return { ended: true, outcome: "kill_win", rewards, events };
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

  const npcState = save.world.npcs?.[npcId];
  const npcTpl = getNpcTemplate(save.world, npcId, worldData);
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
      "Use: attack, perform, exert, or flee."
    );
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
    combat = {
      npc_id: npcId,
      mode,
      round: 0,
      player_busy: 0,
      npc_busy: 0,
      enemy_initiative: false,
      boss_cleave_used: false,
      boss_recover_used: false,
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

  if (action === "flee") {
    const rate = calcFleeRate({ player, npcTpl, activeCombat: combat, stance });
    const fled = rng.next("flee") < rate;
    if (fled) {
      save.world.active_combat = null;
      restoreNpcFull(npcState, npcTpl);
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
        save.world.active_combat = null;
        restoreNpcFull(npcState, npcTpl);
        events.push({ type: EVENT_TYPES.COMBAT_SPAR_END, winner: npcId });
        segmentOutcome = "spar_loss";
      }
    }
  } else {
    const maxExchanges = action === "perform" ? 1 : rng.int(3, 5, "segment_len");
    let enemyFirstPending = combat.enemy_initiative;
    combat.enemy_initiative = false;

    for (let i = 0; i < maxExchanges; i += 1) {
      combat.round += 1;

      const runEnemyTurn = () => {
        if (combat.npc_busy > 0) {
          combat.npc_busy -= 1;
          exchanges.push({ actor: "npc", skipped: "busy", npc_busy_left: combat.npc_busy });
          return false;
        }
        const nStrike = resolveNpcStrike({
          player,
          npcState,
          npcTpl,
          activeCombat: combat,
          stance,
          rng,
        });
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
          save.world.active_combat = null;
          restoreNpcFull(npcState, npcTpl);
          const sparRewards = grantMasterLinDailySpar(save, npcState, npcTpl);
          if (sparRewards) rewards = sparRewards;
          events.push({ type: EVENT_TYPES.COMBAT_SPAR_END, winner: npcId, rewards: sparRewards });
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
          const vRes = handleVictory({ save, npcState, npcTpl, combat, worldData, config, lang });
          events.push(...vRes.events);
          segmentOutcome = vRes.outcome;
          rewards = vRes.rewards;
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
        break;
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
