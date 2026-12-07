import { handlePlayerDefeatedRescued, resolveNpcStrike } from "../combat.js";
import { getNpcTemplate, isNpcInWorldRoom } from "../data.js";
import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { calcEffectiveLevel } from "../formulas.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { hasCheckAssistBonus } from "../party.js";
import { persistSave } from "../storage.js";
import { advanceTime } from "../time.js";

const DIFF_DC = Object.freeze({ easy: 10, normal: 14, hard: 18 });
const VALID_TACTICS = new Set(["ambush", "impaired", "unbalanced"]);
const SLOT_ATTR = Object.freeze({ force: "con", sword: "str", dodge: "dex", magic: "int" });
const PURE_ATTRS = new Set(["str", "int", "con", "dex"]);

function resolveSkillCheck(player, skillArg, worldData) {
  if (!skillArg) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Missing --skill for 'check'.",
      "Use: check --skill <str|int|con|dex|force|sword|dodge|magic|skill_id> --diff <easy|normal|hard>"
    );
  }
  if (PURE_ATTRS.has(skillArg)) {
    const val = player.attrs[skillArg] ?? 20;
    return {
      mod: Math.floor((val - 10) / 2),
      physical: skillArg !== "int",
      attr: skillArg,
    };
  }
  if (SLOT_ATTR[skillArg]) {
    const attr = SLOT_ATTR[skillArg];
    const mod = Math.floor((player.attrs[attr] - 10) / 2) + Math.floor(calcEffectiveLevel(player, skillArg) / 5);
    return { mod, physical: true, attr };
  }
  const tpl = worldData.skillsById[skillArg];
  if (tpl) {
    const attr = tpl.scaling_attr ?? tpl.attr ?? SLOT_ATTR[tpl.slot] ?? "dex";
    const mod = Math.floor((player.attrs[attr] - 10) / 2) + Math.floor(calcEffectiveLevel(player, tpl.slot) / 5);
    return { mod, physical: true, attr };
  }
  throw new SoftError(
    ERROR_CODES.INVALID_ARGS,
    `Unknown --skill '${skillArg}'.`,
    "Use an attribute (str/int/con/dex) or skill (force/sword/dodge/skill_id)."
  );
}

function parseCost(costStr) {
  if (!costStr) return null;
  const parts = String(costStr).split(":");
  if (parts.length !== 2) {
    throw new SoftError(ERROR_CODES.INVALID_ARGS, `Invalid --cost '${costStr}'.`, "Use: --cost neili:10 or jingli:10");
  }
  const [res, rawAmt] = parts;
  const amt = Number(rawAmt);
  if ((res !== "neili" && res !== "jingli") || !Number.isInteger(amt) || amt <= 0) {
    throw new SoftError(ERROR_CODES.INVALID_ARGS, `Invalid --cost '${costStr}'.`, "Use: --cost neili:10 or jingli:10");
  }
  return { resource: res, amount: amt };
}

export function handleCheck({ flags, save, worldData, config, rng, activeSlot }) {
  if (!config.enable_improvise_check) {
    throw new SoftError(
      ERROR_CODES.FEATURE_DISABLED,
      "Improvised checks and tactical outsmarting are disabled in config.json."
    );
  }

  const player = save.player;
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const inCombat = Boolean(save.world.active_combat);
  const hasTarget = flags.target !== undefined;
  const hasTactic = flags.tactic !== undefined;

  if (save.world.active_scroll && (hasTarget || hasTactic)) {
    throw new SoftError(
      ERROR_CODES.IN_SCROLL,
      "Tactical checks (--target --tactic) are forbidden while inside the scroll.",
      "Use 'scroll close' first, or run a narrative check without --target/--tactic."
    );
  }

  if (inCombat) {
    if (!hasTarget || !hasTactic) {
      throw new SoftError(
        ERROR_CODES.IN_COMBAT,
        "During combat, 'check' requires --target <npc_id> and --tactic <impaired|unbalanced>.",
        "Use: check --skill <skill> --diff normal --target <npc_id> --tactic <impaired|unbalanced>"
      );
    }
    if (flags.target !== save.world.active_combat.npc_id) {
      throw new SoftError(
        ERROR_CODES.IN_COMBAT,
        `You are currently fighting '${save.world.active_combat.npc_id}', not '${flags.target}'.`
      );
    }
    if (flags.tactic === "ambush") {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Tactic 'ambush' is forbidden once combat has started.",
        "Use 'impaired' or 'unbalanced' during combat."
      );
    }
  }

  if (hasTarget !== hasTactic) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Both --target and --tactic must be provided together.",
      "Use: --target <npc_id> --tactic <ambush|impaired|unbalanced>"
    );
  }

  const { mod: baseMod, physical, attr } = resolveSkillCheck(player, flags.skill, worldData);
  const assistBonus = hasCheckAssistBonus(save.world, flags.skill, attr, worldData) ? 2 : 0;
  const mod = baseMod + assistBonus;
  if (physical && player.stats.jingli <= 0) {
    throw new SoftError(
      ERROR_CODES.INSUFFICIENT_RESOURCE,
      "You have 0 Jingli and cannot attempt a physical check.",
      "Drink water, eat rations, or rest first."
    );
  }

  const diff = flags.diff;
  if (!diff || DIFF_DC[diff] === undefined) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid or missing --diff '${diff ?? "(none)"}'.`,
      "Use: --diff <easy|normal|hard>"
    );
  }
  let dc = DIFF_DC[diff];

  const cost = parseCost(flags.cost);
  if (cost && player.stats[cost.resource] < cost.amount) {
    throw new SoftError(
      ERROR_CODES.INSUFFICIENT_RESOURCE,
      `Insufficient ${cost.resource}: need ${cost.amount}, have ${player.stats[cost.resource]}.`
    );
  }

  let targetNpc = null;
  let targetTpl = null;
  let tactic = null;
  let intelApplied = false;

  if (hasTarget) {
    tactic = flags.tactic;
    if (!VALID_TACTICS.has(tactic)) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Invalid --tactic '${tactic}'.`,
        "Use: ambush, impaired, or unbalanced."
      );
    }
    targetNpc = save.world.npcs?.[flags.target];
    targetTpl = getNpcTemplate(save.world, flags.target, worldData);
    if (!isNpcInWorldRoom(targetNpc, player.room_id) || !targetTpl) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `Target '${flags.target}' is not present here.`,
        "Run: look"
      );
    }
    if (!targetTpl.allowed_modes.includes("kill")) {
      throw new SoftError(
        ERROR_CODES.COMBAT_MODE_FORBIDDEN,
        `Tactical maneuvers are forbidden against '${flags.target}'.`,
        "Only kill-eligible hostile NPCs can be targeted."
      );
    }
    if (targetNpc.alerted) {
      throw new SoftError(
        ERROR_CODES.TARGET_ALREADY_ALERTED,
        `${targetTpl.name[lang] ?? targetTpl.name.zh} is already alerted today and will not fall for another trick.`,
        "Engage directly or try again after Zi Q1 tomorrow."
      );
    }

    dc = Math.max(14, dc);
    const intelFlag = targetTpl.intel_flag;
    const intelUsedFlag = targetTpl.intel_used_flag;
    if (
      intelFlag &&
      intelUsedFlag &&
      save.world.flags?.[intelFlag] &&
      !save.world.flags?.[intelUsedFlag]
    ) {
      dc -= 2;
      save.world.flags[intelUsedFlag] = true;
      intelApplied = true;
    }
  }

  if (cost) {
    player.stats[cost.resource] -= cost.amount;
  }

  const roll = rng.d20("check_d20");
  const total = roll + mod;
  let outcome;
  if (roll === 20) {
    outcome = "CRITICAL_SUCCESS";
  } else if (roll === 1) {
    outcome = "FUMBLE";
  } else if (total >= dc) {
    outcome = "SUCCESS";
  } else {
    outcome = "FAILURE";
  }

  const isSuccess = outcome === "SUCCESS" || outcome === "CRITICAL_SUCCESS";
  const isCrit = outcome === "CRITICAL_SUCCESS";

  const events = [
    {
      type: EVENT_TYPES.CHECK_RESULT,
      skill: flags.skill,
      diff,
      outcome,
      intel_bonus_applied: intelApplied,
    },
  ];

  if (hasTarget && targetNpc) {
    targetNpc.alerted = true;
    if (isSuccess) {
      if (inCombat) {
        const combat = save.world.active_combat;
        if (tactic === "impaired") {
          combat.debuff = { type: "impaired", penalty: isCrit ? 6 : 4, segments_left: 2 };
        } else if (tactic === "unbalanced") {
          combat.debuff = { type: "unbalanced", dmg_mult: 0.75 };
          combat.npc_busy = 1;
        }
      } else {
        targetNpc.tactical_debuff = {
          type: tactic,
          critical: isCrit,
          room_id: player.room_id,
          expires_at_ke: save.world.time.total_ke + 2,
        };
      }
      events.push({
        type: EVENT_TYPES.DEBUFF_APPLIED,
        npc_id: flags.target,
        tactic,
        critical: isCrit,
        in_combat: inCombat,
      });
    } else if (inCombat) {
      const combat = save.world.active_combat;
      if (outcome === "FUMBLE") {
        combat.enemy_initiative = true;
      }
      const counter = resolveNpcStrike({
        player,
        npcState: targetNpc,
        npcTpl: targetTpl,
        activeCombat: combat,
        stance: "normal",
        rng,
      });
      events.push({
        type: EVENT_TYPES.COMBAT_HEAL_COUNTER,
        countered: true,
        strike: counter,
        detail: "Your tactical maneuver failed and the enemy countered!",
      });
      if (combat.mode === "kill" && player.stats.hp <= 0) {
        events.push(
          ...handlePlayerDefeatedRescued({
            save,
            npcState: targetNpc,
            npcTpl: targetTpl,
            worldData,
            config,
          })
        );
      }
    } else if (outcome === "FUMBLE") {
      targetNpc.fumble_initiative = true;
    }
  }

  const timeRes = advanceTime(save.world, player, 1, { inCombat, worldData });
  events.push(...timeRes.events);

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world", "memories"]);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data: {
      skill: flags.skill,
      diff,
      outcome,
      target: flags.target ?? null,
      tactic,
      intel_bonus_applied: intelApplied,
      assist_bonus: assistBonus,
    },
    gmHint: maybeGmHint(player, config, { lang }),
    debug: config.debug_mode ? { check: { roll, mod, total, dc, assist_bonus: assistBonus } } : null,
  });
}
