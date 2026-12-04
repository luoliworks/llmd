import { getNpcTemplate } from "./data.js";
import { EVENT_TYPES } from "./errors.js";

export const KE_PER_SHICHEN = 8;
export const SHICHEN_PER_DAY = 12;
export const KE_PER_DAY = 96;
export const START_TOTAL_KE = 33;

const ZH_NUMS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
const ZH_MONTHS = ["正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "腊月"];
const ZH_SHICHEN = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
const EN_SHICHEN = ["Zi", "Chou", "Yin", "Mao", "Chen", "Si", "Wu", "Wei", "Shen", "You", "Xu", "Hai"];
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ZH_KE = ["一刻", "二刻", "三刻", "四刻", "五刻", "六刻", "七刻", "八刻"];

export const VALID_TIME_FORMATS = new Set(["shichen", "clock", "auto"]);

export function resolveTimeFormat(timeFormat = "shichen", regionTheme = "wuxia") {
  if (timeFormat === "auto") {
    return regionTheme === "western_fantasy" ? "clock" : "shichen";
  }
  return timeFormat === "clock" ? "clock" : "shichen";
}

function toZhYear(year) {
  if (year === 1) return "元年";
  if (year <= 10) return `${ZH_NUMS[year]}年`;
  return `${year}年`;
}

function toZhDay(day) {
  if (day <= 10) return `初${day === 10 ? "十" : ZH_NUMS[day]}`;
  if (day < 20) return `十${ZH_NUMS[day - 10]}`;
  if (day === 20) return "二十";
  if (day < 30) return `廿${ZH_NUMS[day - 20]}`;
  return "三十";
}

/**
 * Convert monotonic total_ke cursor to structured virtual time.
 * total_ke = 0 -> Year 1, Month 3, Day 1, Zi Q1 (shichen=0, ke=1)
 * total_ke = 33 -> Year 1, Month 3, Day 1, Chen Q2 (shichen=4, ke=2)
 */
export function timeFromTotalKe(totalKe) {
  const safeKe = Math.max(0, Math.floor(totalKe));
  const dayOffset = Math.floor(safeKe / KE_PER_DAY);
  const keOfDay = safeKe % KE_PER_DAY;
  const shichen = Math.floor(keOfDay / KE_PER_SHICHEN);
  const ke = (keOfDay % KE_PER_SHICHEN) + 1;

  const monthIndex = 2 + Math.floor(dayOffset / 30);
  const year = 1 + Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  const day = (dayOffset % 30) + 1;

  return {
    year,
    month,
    day,
    shichen,
    ke,
    total_ke: safeKe,
  };
}

export function createInitialTime() {
  return timeFromTotalKe(START_TOTAL_KE);
}

export function formatVirtualTime(timeObj, lang = "zh", timeFormat = "shichen", regionTheme = "wuxia") {
  const t = timeObj?.total_ke !== undefined ? timeObj : timeFromTotalKe(START_TOTAL_KE);
  const resolved = resolveTimeFormat(timeFormat, regionTheme);
  if (resolved === "clock") {
    const keOfDay = t.total_ke % KE_PER_DAY;
    const hour = String(Math.floor(keOfDay / 4)).padStart(2, "0");
    const minute = String((keOfDay % 4) * 15).padStart(2, "0");
    if (lang === "en") {
      const monthName = EN_MONTHS[(t.month - 1) % 12] ?? "Mar";
      return `Year ${t.year}, ${monthName} ${t.day} · ${hour}:${minute}`;
    }
    const yearStr = toZhYear(t.year);
    return `新历${yearStr} ${t.month}月${t.day}日 ${hour}:${minute}`;
  }
  if (lang === "en") {
    const shichenName = EN_SHICHEN[t.shichen] ?? "Zi";
    return `Year ${t.year}, M${t.month} D${t.day} · ${shichenName} Q${t.ke}`;
  }
  const yearStr = toZhYear(t.year);
  const monthStr = ZH_MONTHS[(t.month - 1) % 12] ?? "三月";
  const dayStr = toZhDay(t.day);
  const shichenStr = ZH_SHICHEN[t.shichen] ?? "子";
  const keStr = ZH_KE[t.ke - 1] ?? "一刻";
  return `庆历${yearStr} ${monthStr}${dayStr} ${shichenStr}时${keStr}`;
}

export function createEmptyTalkAffinityDaily(dayIndex) {
  return {
    day_index: dayIndex,
    by_npc: {},
  };
}

export function createEmptySandboxUsage(dayIndex) {
  return {
    day_index: dayIndex,
    silver_gain: 0,
    silver_loss: 0,
    hp_change: 0,
    neili_change: 0,
    affinity_by_npc: {},
  };
}

/**
 * Advance virtual clock by deltaKe, handling day rollover (Zi Q1),
 * NPC timed respawn, pre-combat debuff expiry, and non-combat natural recovery.
 */
export function advanceTime(world, player, deltaKe, { inCombat = false, worldData = null, recoverJingli = true } = {}) {
  const events = [];
  const oldTotalKe = world.time?.total_ke ?? START_TOTAL_KE;
  const newTotalKe = oldTotalKe + Math.max(0, Math.floor(deltaKe));

  world.time = timeFromTotalKe(newTotalKe);

  const oldDayIndex = Math.floor(oldTotalKe / KE_PER_DAY);
  const newDayIndex = Math.floor(newTotalKe / KE_PER_DAY);
  const crossedDay = newDayIndex > oldDayIndex;

  if (crossedDay) {
    if (!world.quests) world.quests = { active: [], quests_daily_usage: {} };
    world.quests.quests_daily_usage = {};
    world.sandbox_daily_usage = createEmptySandboxUsage(newDayIndex);
    world.talk_affinity_daily = createEmptyTalkAffinityDaily(newDayIndex);
    if (!world.scroll) {
      world.scroll = { daily_spar_reward_done: false, daily_alignment_templates: [], clone_seq: {} };
    } else {
      world.scroll.daily_spar_reward_done = false;
      world.scroll.daily_alignment_templates = [];
    }

    for (const [npcId, npcState] of Object.entries(world.npcs || {})) {
      npcState.daily_spar_done = false;
      npcState.daily_gift_done = false;
      npcState.daily_player_gift_done = false;
      npcState.daily_capture_locked = false;
      npcState.alerted = false;

      if (npcState.membership === "scroll_prison") {
        npcState.neili = npcState.neili_max;
      }

      const tpl = getNpcTemplate(world, npcId, worldData);
      if (!npcState.alive && (npcState.membership ?? "world_room") === "world_room" && tpl && tpl.respawn_shichen !== null) {
        npcState.alive = true;
        npcState.hp = tpl.hp_max;
        npcState.neili = tpl.neili_max;
        npcState.affinity = tpl.initial_affinity ?? 0;
        npcState.tactical_debuff = null;
        npcState.respawn_at_ke = null;
      }
    }
  }

  for (const [npcId, npcState] of Object.entries(world.npcs || {})) {
    if (!npcState.alive && (npcState.membership ?? "world_room") === "world_room" && npcState.respawn_at_ke !== null && newTotalKe >= npcState.respawn_at_ke) {
      const tpl = getNpcTemplate(world, npcId, worldData);
      npcState.alive = true;
      npcState.hp = tpl ? tpl.hp_max : npcState.hp_max;
      npcState.neili = tpl ? tpl.neili_max : npcState.neili_max;
      npcState.affinity = tpl?.initial_affinity ?? 0;
      npcState.alerted = false;
      npcState.daily_capture_locked = false;
      npcState.daily_player_gift_done = false;
      npcState.tactical_debuff = null;
      npcState.respawn_at_ke = null;
    }

    if (!world.active_combat && npcState.tactical_debuff && newTotalKe > npcState.tactical_debuff.expires_at_ke) {
      npcState.tactical_debuff = null;
      events.push({
        type: EVENT_TYPES.DEBUFF_EXPIRED,
        detail: `Pre-combat tactical advantage against ${npcId} has expired.`,
        npc_id: npcId,
      });
    }
  }

  const shichenCrossed = Math.floor(newTotalKe / KE_PER_SHICHEN) - Math.floor(oldTotalKe / KE_PER_SHICHEN);
  if (!inCombat && shichenCrossed > 0 && player?.stats) {
    if (recoverJingli) {
      player.stats.jingli = Math.min(player.stats.jingli_max, player.stats.jingli + 5 * shichenCrossed);
    }
    player.stats.neili = Math.min(player.stats.neili_max, player.stats.neili + 3 * shichenCrossed);
  }

  return {
    crossedDay,
    shichenCrossed,
    events,
  };
}
