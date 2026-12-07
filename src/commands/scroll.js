import {
  adjustNpcAffinity,
  adjustPlayerAlignment,
  getAlignmentTier,
  getBaseRecruitThreshold,
} from "../affinity.js";
import { getNpcName, getNpcTemplate, isNpcInWorldRoom } from "../data.js";
import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { calcMaxSkillLevel } from "../formulas.js";
import { addMemoryEntry } from "../memories.js";
import {
  clearCombatAllyIfInvalid,
  getPartyMembers,
  MAX_PARTY_SIZE,
  returnNpcToWorldOrGone,
} from "../party.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import {
  calcOutCaptureRate,
  calcPrisonCapacity,
  captureIntoPrison,
  getPrisonCount,
  isEligibleInScroll,
  pickInitialSpotlight,
  sanitizeSpotlight,
  touchSpotlight,
} from "../scroll.js";
import { persistSave } from "../storage.js";
import { advanceTime } from "../time.js";
import { handleFight } from "./fight.js";

const VALID_SUBS = new Set(["open", "close", "focus", "capture", "spar", "release"]);

export function handleScroll({ args, flags, save, worldData, config, rng, activeSlot }) {
  const sub = args[0];
  const world = save.world;
  const player = save.player;
  const lang = save.meta.lang === "en" ? "en" : "zh";

  if (!sub || !VALID_SUBS.has(sub)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid scroll subcommand: ${sub ?? "(none)"}`,
      "Use: scroll <open|close|focus|capture|spar|release>"
    );
  }

  if (world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      `Cannot run 'scroll ${sub}' while in combat.`,
      "Finish or flee combat first."
    );
  }

  const events = [];
  let data;

  if (sub === "open") {
    if (world.active_scroll) {
      throw new SoftError(ERROR_CODES.IN_SCROLL, "You are already inside the scroll.", "Use: scroll close");
    }
    const focusId = flags.focus ?? null;
    if (focusId && !isEligibleInScroll(world.npcs?.[focusId])) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `NPC '${focusId}' is not in your party or scroll.`
      );
    }
    world.active_scroll = pickInitialSpotlight(world, worldData, { focusId, lang });
    events.push({
      type: EVENT_TYPES.SCROLL_OPENED,
      spotlight: [...world.active_scroll.spotlight],
    });
    data = {
      action: "open",
      spotlight: [...world.active_scroll.spotlight],
      scene_hook: world.active_scroll.scene_hook,
    };
  } else if (sub === "close") {
    if (!world.active_scroll) {
      throw new SoftError(ERROR_CODES.NOT_IN_SCROLL, "You are not currently inside the scroll.", "Use: scroll open");
    }
    world.active_scroll = null;
    events.push({ type: EVENT_TYPES.SCROLL_CLOSED });
    data = { action: "close" };
  } else if (sub === "focus") {
    if (!world.active_scroll) {
      throw new SoftError(ERROR_CODES.NOT_IN_SCROLL, "You must open the scroll first.", "Use: scroll open");
    }
    const npcId = args[1];
    if (!npcId) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Missing npc_id for 'scroll focus'.", "Use: scroll focus <npc_id>");
    }
    if (!isEligibleInScroll(world.npcs?.[npcId])) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `NPC '${npcId}' is not in your party or scroll.`);
    }
    const shift = touchSpotlight(world, npcId, worldData, lang);
    if (shift.shifted) {
      events.push({
        type: EVENT_TYPES.SPOTLIGHT_SHIFTED,
        focused_id: shift.focused_id,
        evicted_id: shift.evicted_id,
      });
    }
    data = {
      action: "focus",
      focused_id: npcId,
      shifted: shift.shifted,
      spotlight: [...world.active_scroll.spotlight],
    };
  } else if (sub === "capture") {
    if (world.active_scroll) {
      throw new SoftError(ERROR_CODES.IN_SCROLL, "Cannot capture world NPCs while inside the scroll.", "Use: scroll close");
    }
    const npcId = args[1];
    if (!npcId) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Missing npc_id for 'scroll capture'.", "Use: scroll capture <npc_id>");
    }
    const npcState = world.npcs?.[npcId];
    const npcTpl = getNpcTemplate(world, npcId, worldData);
    if (!isNpcInWorldRoom(npcState, player.room_id) || !npcTpl) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `NPC '${npcId}' is not present here.`, "Run: look");
    }
    if (!npcTpl.capturable) {
      throw new SoftError(
        ERROR_CODES.NPC_NON_CAPTURABLE,
        `${getNpcName(npcState, npcTpl, lang)} cannot be captured into the scroll.`
      );
    }
    if (Array.isArray(npcTpl.allowed_modes) && npcTpl.allowed_modes.includes("kill")) {
      throw new SoftError(
        ERROR_CODES.TARGET_NOT_WEAKENED,
        `${getNpcName(npcState, npcTpl, lang)} is a hostile combatant and cannot be captured out of combat.`,
        "Engage in kill combat, weaken below 30% HP, and use: fight <npc_id> --action capture"
      );
    }
    if (npcState.daily_capture_locked) {
      throw new SoftError(
        ERROR_CODES.TARGET_ALREADY_ALERTED,
        `${getNpcName(npcState, npcTpl, lang)} is on high guard today after your earlier attempt.`,
        "Try again after Zi Q1 tomorrow."
      );
    }
    const prisonCap = calcPrisonCapacity(player);
    if (getPrisonCount(world) >= prisonCap) {
      throw new SoftError(
        ERROR_CODES.SCROLL_PRISON_FULL,
        `Scroll Containment Zone is full (${prisonCap}/${prisonCap}).`,
        "Release a prisoner or raise your martial cap first."
      );
    }
    const playerMaxLvl = calcMaxSkillLevel(player.exp ?? 0);
    if ((npcTpl.effective_level ?? 0) > playerMaxLvl + 12) {
      throw new SoftError(
        ERROR_CODES.TARGET_TOO_STRONG,
        `${getNpcName(npcState, npcTpl, lang)}'s aura is far beyond yours (effective level ${npcTpl.effective_level} > ${playerMaxLvl + 12}); you dare not strike.`
      );
    }

    // Passes all zero-side-effect pre-checks -> commit 1 Ke & consequences
    const npcName = getNpcName(npcState, npcTpl, lang);
    const baseThreshold = getBaseRecruitThreshold(npcTpl.effective_level ?? 0);
    const isBetrayal = (npcState.affinity ?? 0) >= baseThreshold;

    if (isBetrayal) {
      npcState.affinity = -80;
      npcState.personal_bond = false;
      adjustPlayerAlignment(player, -30);
      events.push({
        type: EVENT_TYPES.BETRAYAL_TRIGGERED,
        npc_id: npcId,
        npc_name: npcName,
        affinity: npcState.affinity,
      });
      const bNote =
        lang === "en"
          ? `Betrayed ${npcName}'s trust by attempting forceful scroll capture.`
          : `背刺信赖自己的${npcName}，强行出手将其捉入画卷。`;
      addMemoryEntry(save, `npc:${npcId}`, bNote, { pin: true, config, lang, onPinFull: "demote_oldest" });
    } else {
      adjustPlayerAlignment(player, -15);
    }

    // Room witnesses
    for (const [otherId, otherState] of Object.entries(world.npcs || {})) {
      if (otherId === npcId) continue;
      if (isNpcInWorldRoom(otherState, player.room_id)) {
        adjustNpcAffinity(otherState, -15);
      }
    }

    // Party reaction
    const playerTierAfter = getAlignmentTier(player.alignment ?? 0);
    for (const [pId, pState] of Object.entries(world.npcs || {})) {
      if (pState.membership !== "party") continue;
      const pTpl = getNpcTemplate(world, pId, worldData);
      if (!pTpl) continue;
      if (pTpl.alignment_tag === "righteous") {
        adjustNpcAffinity(pState, -20);
        const pBase = getBaseRecruitThreshold(pTpl.effective_level ?? 0);
        const fellBelow = (pState.affinity ?? 0) < pBase;
        const highEvilBreak =
          !pState.personal_bond && (pTpl.effective_level ?? 0) >= 30 && playerTierAfter === "evil";
        if (fellBelow || highEvilBreak) {
          pState.personal_bond = false;
          returnNpcToWorldOrGone(pId, pState, pTpl);
          clearCombatAllyIfInvalid(world, pId);
          const pName = getNpcName(pState, pTpl, lang);
          const lNote =
            lang === "en"
              ? `${pName} left the party in fury over your abduction of ${npcName}.`
              : `因主角强捉良民${npcName}，${pName}震怒离队。`;
          addMemoryEntry(save, `npc:${pId}`, lNote, { pin: true, config, lang, onPinFull: "demote_oldest" });
          events.push({
            type: EVENT_TYPES.COMPANION_FURIOUS_LEAVE,
            npc_id: pId,
            npc_name: pName,
          });
        }
      } else if (pTpl.alignment_tag === "evil") {
        adjustNpcAffinity(pState, 3);
      }
    }

    const rate = calcOutCaptureRate(player, npcTpl);
    const success = rng.next("out_capture") < rate;
    if (success) {
      const capRes = captureIntoPrison({ save, npcId, npcState, npcTpl, worldData, config, lang });
      events.push({
        type: EVENT_TYPES.CAPTURE_SUCCESS,
        npc_id: capRes.capturedId,
        npc_name: npcName,
        obedience: capRes.capturedState.obedience,
      });
      data = { action: "capture", success: true, npc_id: capRes.capturedId, obedience: capRes.capturedState.obedience };
    } else {
      npcState.daily_capture_locked = true;
      events.push({
        type: EVENT_TYPES.CAPTURE_FAILED,
        npc_id: npcId,
        npc_name: npcName,
      });
      data = { action: "capture", success: false, npc_id: npcId };
    }

    const timeRes = advanceTime(world, player, 1, { inCombat: false, worldData });
    events.push(...timeRes.events);
  } else if (sub === "spar") {
    if (!world.active_scroll) {
      throw new SoftError(ERROR_CODES.NOT_IN_SCROLL, "You must open the scroll first.", "Use: scroll open");
    }
    const npcId = args[1];
    if (!npcId) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Missing npc_id for 'scroll spar'.", "Use: scroll spar <npc_id>");
    }
    const npcState = world.npcs?.[npcId];
    const npcTpl = getNpcTemplate(world, npcId, worldData);
    if (!npcState || !npcTpl || npcState.membership !== "scroll_prison") {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `NPC '${npcId}' is not in the scroll's Containment Zone.`
      );
    }

    world.active_combat = {
      npc_id: npcId,
      mode: "spar",
      combat_scene: "scroll_spar",
      ally_id: null,
      round: 0,
      player_busy: 0,
      npc_busy: 0,
      enemy_initiative: false,
      boss_cleave_used: false,
      boss_recover_used: false,
      capture_window_shown: false,
      retreated_ally_ids: [],
      debuff: null,
      pre_spar_player_hp: player.stats.hp,
      pre_spar_player_neili: player.stats.neili,
      pre_spar_npc_hp: npcState.hp,
      pre_spar_npc_neili: npcState.neili,
    };
    player.stats.hp = player.stats.hp_max;
    player.stats.neili = player.stats.neili_max;
    npcState.hp = npcState.hp_max;
    npcState.neili = npcState.neili_max;

    return handleFight({
      args: [npcId],
      flags: { mode: "spar", action: flags.action ?? "attack", stance: flags.stance ?? "normal" },
      save,
      worldData,
      config,
      rng,
      activeSlot,
    });
  } else if (sub === "release") {
    if (!world.active_scroll) {
      throw new SoftError(ERROR_CODES.NOT_IN_SCROLL, "You must open the scroll first.", "Use: scroll open");
    }
    const npcId = args[1];
    if (!npcId) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        "Missing npc_id for 'scroll release'.",
        "Use: scroll release <npc_id> [--to <guest|party|world>]"
      );
    }
    const npcState = world.npcs?.[npcId];
    const npcTpl = getNpcTemplate(world, npcId, worldData);
    if (!npcState || !npcTpl || npcState.membership !== "scroll_prison") {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `NPC '${npcId}' is not in the scroll's Containment Zone.`);
    }

    const to = flags.to ?? "guest";
    if (!["guest", "party", "world"].includes(to)) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Invalid --to destination '${to}'.`,
        "Use: guest, party, or world."
      );
    }

    const npcName = getNpcName(npcState, npcTpl, lang);
    let destination;

    if (to === "world") {
      destination = returnNpcToWorldOrGone(npcId, npcState, npcTpl);
      clearCombatAllyIfInvalid(world, npcId);
      sanitizeSpotlight(world, worldData, lang);
      events.push({
        type: EVENT_TYPES.PRISONER_RELEASED,
        npc_id: npcId,
        npc_name: npcName,
        destination,
      });
      data = { action: "release", npc_id: npcId, destination };
    } else {
      const reqAff = getBaseRecruitThreshold(npcTpl.effective_level ?? 0);
      if ((npcState.affinity ?? 0) < reqAff) {
        throw new SoftError(
          ERROR_CODES.PRISONER_NOT_REFORMED,
          `${npcName}'s affinity (${npcState.affinity ?? 0}) has not reached ${reqAff} for personal-bond release.`,
          "Build affinity first, or use '--to world' to banish/release without reform."
        );
      }
      npcState.personal_bond = true;
      if (to === "party" && getPartyMembers(world).length < MAX_PARTY_SIZE) {
        npcState.membership = "party";
        destination = "party";
      } else {
        npcState.membership = "scroll_guest";
        destination = "scroll_guest";
      }
      clearCombatAllyIfInvalid(world, npcId);
      sanitizeSpotlight(world, worldData, lang);
      const rNote =
        lang === "en"
          ? `${npcName} was released from containment with a personal bond (${destination}).`
          : `${npcName}感念私交解禁，解除禁制转入${destination === "party" ? "随行小队" : "画卷客居区"}。`;
      addMemoryEntry(save, `npc:${npcId}`, rNote, { pin: true, config, lang, onPinFull: "demote_oldest" });
      events.push({
        type: EVENT_TYPES.PRISONER_RELEASED,
        npc_id: npcId,
        npc_name: npcName,
        destination,
        personal_bond: true,
      });
      data = { action: "release", npc_id: npcId, destination, personal_bond: true };
    }
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world", "memories"], worldData);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data,
    gmHint: maybeGmHint(player, config, { lang }),
  });
}
