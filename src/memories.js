import { ERROR_CODES, SoftError } from "./errors.js";
import { KE_PER_DAY, resolveTimeFormat, timeFromTotalKe } from "./time.js";

const ZH_MONTHS = ["正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "腊月"];
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ZH_SHICHEN = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
const EN_SHICHEN = ["Zi", "Chou", "Yin", "Mao", "Chen", "Si", "Wu", "Wei", "Shen", "You", "Xu", "Hai"];
const ZH_NUMS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];

function toZhDay(day) {
  if (day <= 10) return `初${day === 10 ? "十" : ZH_NUMS[day]}`;
  if (day < 20) return `十${ZH_NUMS[day - 10]}`;
  if (day === 20) return "二十";
  if (day < 30) return `廿${ZH_NUMS[day - 20]}`;
  return "三十";
}

export function formatShortTime(timeObj, lang = "zh", timeFormat = "shichen", regionTheme = "wuxia") {
  const t = timeObj?.total_ke !== undefined ? timeObj : timeFromTotalKe(33);
  const resolved = resolveTimeFormat(timeFormat, regionTheme);
  if (resolved === "clock") {
    const keOfDay = t.total_ke % KE_PER_DAY;
    const hour = String(Math.floor(keOfDay / 4)).padStart(2, "0");
    const minute = String((keOfDay % 4) * 15).padStart(2, "0");
    if (lang === "en") {
      return `${EN_MONTHS[(t.month - 1) % 12] ?? "Mar"} ${t.day} ${hour}:${minute}`;
    }
    return `${t.month}月${t.day}日 ${hour}:${minute}`;
  }
  if (lang === "en") {
    return `M${t.month} D${t.day} ${EN_SHICHEN[t.shichen] ?? "Zi"}`;
  }
  const monthStr = ZH_MONTHS[(t.month - 1) % 12] ?? "三月";
  const dayStr = toZhDay(t.day);
  const shichenStr = ZH_SHICHEN[t.shichen] ?? "子";
  return `${monthStr}${dayStr} ${shichenStr}时`;
}

export function formatMemoryTime(entry, lang = "zh", timeFormat = "shichen", regionTheme = "wuxia") {
  if (entry?.total_ke !== undefined && entry.total_ke !== null) {
    return formatShortTime(timeFromTotalKe(entry.total_ke), lang, timeFormat, regionTheme);
  }
  return entry?.time ?? "";
}

export function normalizeEntityKey(target) {
  if (!target) return null;
  if (target === "player") return "player";
  if (target.startsWith("npc:") || target.startsWith("room:")) return target;
  return target;
}

/**
 * Add a chronicle entry to memories.json with pin limit and FIFO eviction for unpinned items.
 */
export function addMemoryEntry(
  save,
  entityKey,
  text,
  { pin = false, config, lang = "zh", onPinFull = "error" } = {}
) {
  if (!save.memories) save.memories = { player: [] };
  const key = normalizeEntityKey(entityKey);
  if (!Array.isArray(save.memories[key])) {
    save.memories[key] = [];
  }

  const list = save.memories[key];
  const maxPinned = config?.max_pinned_memories_per_entity ?? 2;
  const maxRegular = config?.memory_limit_per_entity ?? 6;

  if (pin) {
    let pinnedCount = list.filter((m) => m.pinned).length;
    if (pinnedCount >= maxPinned) {
      if (onPinFull === "demote_oldest") {
        while (pinnedCount >= maxPinned) {
          const oldestPinned = list.find((m) => m.pinned);
          if (!oldestPinned) break;
          oldestPinned.pinned = false;
          pinnedCount -= 1;
        }
      } else {
        throw new SoftError(
          ERROR_CODES.PIN_LIMIT_EXCEEDED,
          `Entity '${key}' already has ${pinnedCount}/${maxPinned} pinned memories.`,
          "Remove --pin or use a different entity."
        );
      }
    }
  }

  const totalKe = save.world?.time?.total_ke ?? 33;
  const entry = {
    total_ke: totalKe,
    time: formatShortTime(save.world?.time, lang),
    text: String(text).trim(),
    pinned: Boolean(pin),
  };
  list.push(entry);

  // Evict oldest unpinned entries if regular count exceeds maxRegular
  let regularCount = list.filter((m) => !m.pinned).length;
  while (regularCount > maxRegular) {
    const oldestIdx = list.findIndex((m) => !m.pinned);
    if (oldestIdx === -1) break;
    list.splice(oldestIdx, 1);
    regularCount -= 1;
  }

  return entry;
}
