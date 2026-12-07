export const AFFINITY_MIN = -100;
export const AFFINITY_MAX = 100;
export const TALK_AFFINITY_MIN_DELTA = -3;
export const TALK_AFFINITY_MAX_DELTA = 3;
export const TALK_DAILY_AFFINITY_CAP = 6;
export const AFFINITY_RESENTFUL_THRESHOLD = -20;
export const AFFINITY_HOSTILE_THRESHOLD = -40;

const TIER_LABELS = Object.freeze({
  zh: {
    blood_feud: "不共戴天",
    nemesis: "仇敌",
    hostile: "敌视",
    resentful: "厌恶",
    wary: "戒备",
    neutral: "陌路",
    cordial: "融洽",
    friendly: "友善",
    trusted: "信赖",
    confidant: "知己",
    sworn: "生死之交",
  },
  en: {
    blood_feud: "Sworn Enemy",
    nemesis: "Nemesis",
    hostile: "Hostile",
    resentful: "Resentful",
    wary: "Wary",
    neutral: "Neutral",
    cordial: "Cordial",
    friendly: "Friendly",
    trusted: "Trusted",
    confidant: "Confidant",
    sworn: "Sworn",
  },
});

/**
 * Clamp an affinity value to the [-100, 100] integer range.
 */
export function clampAffinity(val) {
  const n = Math.round(Number(val) || 0);
  return Math.max(AFFINITY_MIN, Math.min(AFFINITY_MAX, n));
}

/**
 * Map a numeric affinity value to one of the 11 symmetrical attitude tiers.
 */
export function getAffinityTier(affinity = 0) {
  const val = Number(affinity) || 0;
  if (val <= -90) return "blood_feud";
  if (val <= -70) return "nemesis";
  if (val <= -40) return "hostile";
  if (val <= -20) return "resentful";
  if (val <= -5) return "wary";
  if (val <= 4) return "neutral";
  if (val <= 19) return "cordial";
  if (val <= 39) return "friendly";
  if (val <= 69) return "trusted";
  if (val <= 89) return "confidant";
  return "sworn";
}

/**
 * Localized human-readable label for an affinity tier.
 */
export function getAffinityTierLabel(tier, lang = "zh") {
  const table = lang === "en" ? TIER_LABELS.en : TIER_LABELS.zh;
  return table[tier] ?? table.neutral;
}

/**
 * Subtle narrative cue for an applied affinity delta without revealing raw numbers.
 */
export function getAffinityDeltaHint(delta, npcName, lang = "zh") {
  if (!delta) return null;
  if (lang === "en") {
    if (delta >= 2) return `${npcName} looks noticeably warmer toward you.`;
    if (delta > 0) return `${npcName}'s demeanor softens slightly.`;
    if (delta <= -2) return `${npcName}'s expression turns visibly cold.`;
    return `${npcName} frowns slightly at your words.`;
  }
  if (delta >= 2) return `${npcName}对你的态度明显热络了几分。`;
  if (delta > 0) return `${npcName}的神色微微缓和了些。`;
  if (delta <= -2) return `${npcName}的脸色明显沉了下来。`;
  return `${npcName}闻言微微皱了皱眉。`;
}

/**
 * Adjust an NPC state's affinity within [-100, 100] and return before/after/appliedDelta.
 */
export function adjustNpcAffinity(npcState, delta) {
  const before = clampAffinity(npcState?.affinity ?? 0);
  const after = clampAffinity(before + (Number(delta) || 0));
  if (npcState) {
    npcState.affinity = after;
  }
  return {
    before,
    after,
    appliedDelta: after - before,
  };
}

export const ALIGNMENT_MIN = -100;
export const ALIGNMENT_MAX = 100;

export function clampAlignment(val) {
  const n = Math.round(Number(val) || 0);
  return Math.max(ALIGNMENT_MIN, Math.min(ALIGNMENT_MAX, n));
}

export function getAlignmentTier(val = 0) {
  const n = Number(val) || 0;
  if (n >= 25) return "righteous";
  if (n <= -25) return "evil";
  return "neutral";
}

const ALIGNMENT_LABELS = Object.freeze({
  zh: { righteous: "正道", neutral: "中立", evil: "邪派" },
  en: { righteous: "Righteous", neutral: "Neutral", evil: "Evil" },
});

export function getAlignmentLabel(val = 0, lang = "zh") {
  const tier = getAlignmentTier(val);
  const table = lang === "en" ? ALIGNMENT_LABELS.en : ALIGNMENT_LABELS.zh;
  return table[tier] ?? table.neutral;
}

export function adjustPlayerAlignment(player, delta) {
  const before = clampAlignment(player?.alignment ?? 0);
  const after = clampAlignment(before + (Number(delta) || 0));
  if (player) {
    player.alignment = after;
  }
  return {
    before,
    after,
    appliedDelta: after - before,
  };
}

export function getBaseRecruitThreshold(effectiveLevel = 0) {
  const lvl = Number(effectiveLevel) || 0;
  if (lvl <= 15) return 50;
  if (lvl <= 35) return 65;
  return 80;
}
