import { getAlignmentTier, getBaseRecruitThreshold } from "./affinity.js";
import { getNpcName, getNpcTemplate } from "./data.js";
import { EVENT_TYPES } from "./errors.js";

export const MAX_PARTY_SIZE = 3;

export function getMembersByZone(world, zone) {
  const result = [];
  for (const [id, state] of Object.entries(world?.npcs || {})) {
    if ((state.membership ?? "world_room") === zone) {
      result.push([id, state]);
    }
  }
  return result;
}

export function getPartyMembers(world) {
  return getMembersByZone(world, "party");
}

export function findPartyMemberWithTrait(world, traitName, worldData) {
  for (const [id, state] of getPartyMembers(world)) {
    const tpl = getNpcTemplate(world, id, worldData);
    if (tpl?.trait === traitName) {
      return { id, state, tpl };
    }
  }
  return null;
}

export function hasPartyTrait(world, traitName, worldData) {
  return Boolean(findPartyMemberWithTrait(world, traitName, worldData));
}

export function hasCheckAssistBonus(world, skillArg, resolvedAttr, worldData) {
  for (const [id] of getPartyMembers(world)) {
    const tpl = getNpcTemplate(world, id, worldData);
    if (tpl?.trait === "check_assist" && Array.isArray(tpl.assist_skills)) {
      if (tpl.assist_skills.includes(skillArg) || (resolvedAttr && tpl.assist_skills.includes(resolvedAttr))) {
        return true;
      }
    }
  }
  return false;
}

export function calcPrisonerNeiliCost(npcEff) {
  return Math.max(6, Math.floor((Number(npcEff) || 0) / 3));
}

export function calcRecruitRequirement(player, npcState, npcTpl) {
  const base = getBaseRecruitThreshold(npcTpl?.effective_level ?? 0);
  if (npcState?.personal_bond === true) {
    return { allowed: true, threshold: base };
  }
  const playerTier = getAlignmentTier(player?.alignment ?? 0);
  const npcTier = npcTpl?.alignment_tag ?? "neutral";
  if (playerTier === "neutral" || npcTier === "neutral") {
    return { allowed: true, threshold: base };
  }
  if (playerTier === npcTier) {
    return { allowed: true, threshold: base - 10 };
  }
  if ((npcTpl?.effective_level ?? 0) >= 30) {
    return { allowed: false, threshold: base };
  }
  return { allowed: true, threshold: base + 15 };
}

export function clearCombatAllyIfInvalid(world, npcId) {
  if (!world?.party) return;
  if (world.party.combat_ally_id !== npcId) return;
  const m = world.npcs?.[npcId]?.membership ?? "world_room";
  if (m !== "party" && m !== "scroll_prison") {
    world.party.combat_ally_id = null;
  }
}

export function returnNpcToWorldOrGone(npcId, npcState, npcTpl) {
  const isClone = Boolean(npcState.template_id && npcState.template_id !== npcId);
  const isHostile = Array.isArray(npcTpl?.allowed_modes) && npcTpl.allowed_modes.includes("kill");
  if (isClone || isHostile) {
    npcState.membership = "gone";
    npcState.alive = false;
    npcState.personal_bond = false;
    return "gone";
  }
  npcState.membership = "world_room";
  npcState.room_id = npcState.origin_room_id;
  npcState.hp = npcState.hp_max;
  npcState.neili = npcState.neili_max;
  npcState.alive = true;
  return "world_room";
}

export function applyFieldCareHeal(save, worldData, events, lang = "zh") {
  const helper = findPartyMemberWithTrait(save.world, "field_care", worldData);
  if (!helper) return 0;
  const stats = save.player?.stats;
  if (!stats) return 0;
  const before = stats.hp;
  const amt = Math.floor(stats.hp_max * 0.2);
  stats.hp = Math.min(stats.hp_max, stats.hp + amt);
  const gained = stats.hp - before;
  events.push({
    type: EVENT_TYPES.COMPANION_ACTION,
    action: "field_care",
    npc_id: helper.id,
    npc_name: getNpcName(helper.state, helper.tpl, lang),
    delta: { hp: gained },
  });
  return gained;
}
