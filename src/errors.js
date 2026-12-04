export const ERROR_CODES = Object.freeze({
  NO_ACTIVE_SAVE: "NO_ACTIVE_SAVE",
  SAVE_NOT_FOUND: "SAVE_NOT_FOUND",
  SAVE_ALREADY_EXISTS: "SAVE_ALREADY_EXISTS",
  INVALID_ARGS: "INVALID_ARGS",
  INVALID_LANG: "INVALID_LANG",
  INVALID_ATTRS: "INVALID_ATTRS",
  IN_COMBAT: "IN_COMBAT",
  NOT_IN_COMBAT: "NOT_IN_COMBAT",
  NON_COMBAT_NPC: "NON_COMBAT_NPC",
  COMBAT_MODE_FORBIDDEN: "COMBAT_MODE_FORBIDDEN",
  NO_EXIT: "NO_EXIT",
  ENTITY_NOT_FOUND: "ENTITY_NOT_FOUND",
  ACTION_FORBIDDEN_IN_ROOM: "ACTION_FORBIDDEN_IN_ROOM",
  SKILL_REQUIREMENT_UNMET: "SKILL_REQUIREMENT_UNMET",
  INSUFFICIENT_RESOURCE: "INSUFFICIENT_RESOURCE",
  ITEM_UNDROPPABLE: "ITEM_UNDROPPABLE",
  TARGET_ALREADY_ALERTED: "TARGET_ALREADY_ALERTED",
  FEATURE_DISABLED: "FEATURE_DISABLED",
  SANDBOX_CAP_EXCEEDED: "SANDBOX_CAP_EXCEEDED",
  RESERVED_FLAG_FORBIDDEN: "RESERVED_FLAG_FORBIDDEN",
  QUEST_LIMIT_REACHED: "QUEST_LIMIT_REACHED",
  QUEST_NOT_ACTIVE: "QUEST_NOT_ACTIVE",
  PIN_LIMIT_EXCEEDED: "PIN_LIMIT_EXCEEDED",
  AFFINITY_TOO_LOW: "AFFINITY_TOO_LOW",
  REGION_LOCKED: "REGION_LOCKED",
  NO_TRAVEL_ROUTE: "NO_TRAVEL_ROUTE",
  ALREADY_IN_REGION: "ALREADY_IN_REGION",
  INVALID_TIME_FORMAT: "INVALID_TIME_FORMAT",
});

export const EVENT_TYPES = Object.freeze({
  TRAIN_COMPLETE: "train_complete",
  TRAIN_INTERRUPT: "train_interrupt",
  QI_DEVIATION: "qi_deviation",
  COMBAT_SEGMENT: "combat_segment",
  COMBAT_FLEE: "combat_flee",
  COMBAT_SPAR_END: "combat_spar_end",
  COMBAT_HEAL_COUNTER: "combat_heal_counter",
  COMBAT_BOSS_SKILL: "combat_boss_skill",
  AMBUSH_TRIGGERED: "ambush_triggered",
  AMBUSH_SPOTTED: "ambush_spotted",
  NPC_BEG_MERCY: "npc_beg_mercy",
  PLAYER_DEFEATED_RESCUED: "player_defeated_rescued",
  DEMO_CLEARED: "demo_cleared",
  CHECK_RESULT: "check_result",
  DEBUFF_APPLIED: "debuff_applied",
  DEBUFF_EXPIRED: "debuff_expired",
  QUEST_ACCEPTED: "quest_accepted",
  QUEST_COMPLETED: "quest_completed",
  AFFINITY_PERK: "affinity_perk",
  AFFINITY_CHANGED: "affinity_changed",
  SAVE_RESET_COMPLETE: "save_reset_complete",
  REGION_TRAVELED: "region_traveled",
  REGION_DISCOVERED: "region_discovered",
  REGION_UNLOCKED: "region_unlocked",
  TRAVEL_EXHAUSTED: "travel_exhausted",
  TIMEFMT_CHANGED: "timefmt_changed",
  BOSS_DEFEATED: "boss_defeated",
});

/**
 * Deterministic game-rule rejection or invalid CLI argument error.
 * Always serialized into the JSON envelope with process exit code 0.
 */
export class SoftError extends Error {
  constructor(code, reason, usageHint = null) {
    super(reason);
    this.name = "SoftError";
    this.code = code;
    this.reason = reason;
    this.usageHint = usageHint;
  }
}
