import { adjustNpcAffinity } from "../affinity.js";
import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, SoftError } from "../errors.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { persistSave } from "../storage.js";
import { createEmptySandboxUsage, KE_PER_DAY } from "../time.js";

const RESERVED_FLAGS = new Set([
  "boss_defeated",
  "temple_intel_known",
  "temple_intel_used",
  "changan_intel_known",
  "changan_intel_used",
  "changan_crisis_cleared",
  "tianyuan_intel_known",
  "tianyuan_intel_used",
  "tianyuan_crisis_cleared",
]);

function parseIntArg(raw, name) {
  const n = Number(raw);
  if (!Number.isInteger(n)) {
    throw new SoftError(ERROR_CODES.INVALID_ARGS, `Invalid integer for --${name}: '${raw}'.`);
  }
  return n;
}

export function handleEventEffect({ flags, save, worldData, config, activeSlot }) {
  if (save.world.active_combat) {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      "Cannot apply sandbox event-effect during combat.",
      "Finish or flee combat first."
    );
  }
  if (!config.enable_sandbox_effects) {
    throw new SoftError(
      ERROR_CODES.FEATURE_DISABLED,
      "Sandbox effects (event-effect) are disabled in config.json."
    );
  }

  const hasAny =
    flags.silver !== undefined ||
    flags.hp !== undefined ||
    flags.neili !== undefined ||
    flags.affinity !== undefined ||
    flags.flag !== undefined;

  if (!hasAny) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "At least one effect option (--silver, --hp, --neili, --affinity, --flag) is required.",
      "Use: event-effect [--silver <n>] [--hp <n>] [--neili <n>] [--affinity <npc:n>] [--flag <k=v>]"
    );
  }

  const dayIndex = Math.floor((save.world.time?.total_ke ?? 0) / KE_PER_DAY);
  if (!save.world.sandbox_daily_usage || save.world.sandbox_daily_usage.day_index !== dayIndex) {
    save.world.sandbox_daily_usage = createEmptySandboxUsage(dayIndex);
  }
  const usage = save.world.sandbox_daily_usage;
  const caps = config.sandbox_daily_caps;

  const silverDelta = flags.silver !== undefined ? parseIntArg(flags.silver, "silver") : 0;
  const hpDelta = flags.hp !== undefined ? parseIntArg(flags.hp, "hp") : 0;
  const neiliDelta = flags.neili !== undefined ? parseIntArg(flags.neili, "neili") : 0;

  if (silverDelta > 0 && usage.silver_gain + silverDelta > caps.max_silver_gain) {
    throw new SoftError(
      ERROR_CODES.SANDBOX_CAP_EXCEEDED,
      `Daily sandbox silver gain cap (${caps.max_silver_gain}) exceeded.`
    );
  }
  if (silverDelta < 0 && usage.silver_loss + Math.abs(silverDelta) > caps.max_silver_loss) {
    throw new SoftError(
      ERROR_CODES.SANDBOX_CAP_EXCEEDED,
      `Daily sandbox silver loss cap (${caps.max_silver_loss}) exceeded.`
    );
  }
  if (hpDelta !== 0 && usage.hp_change + Math.abs(hpDelta) > caps.max_hp_change) {
    throw new SoftError(
      ERROR_CODES.SANDBOX_CAP_EXCEEDED,
      `Daily sandbox cumulative HP change cap (${caps.max_hp_change}) exceeded.`
    );
  }
  if (neiliDelta !== 0 && usage.neili_change + Math.abs(neiliDelta) > caps.max_neili_change) {
    throw new SoftError(
      ERROR_CODES.SANDBOX_CAP_EXCEEDED,
      `Daily sandbox cumulative Neili change cap (${caps.max_neili_change}) exceeded.`
    );
  }

  let affNpc = null;
  let affDelta = 0;
  let affEntry = null;
  if (flags.affinity !== undefined) {
    const parts = String(flags.affinity).split(":");
    if (parts.length !== 2) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Invalid --affinity format.", "Use: --affinity <npc_id:n>");
    }
    affNpc = parts[0];
    affDelta = parseIntArg(parts[1], "affinity");
    if (!save.world.npcs?.[affNpc]) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `Unknown NPC '${affNpc}'.`);
    }
    const rawEntry = usage.affinity_by_npc?.[affNpc];
    affEntry =
      rawEntry && typeof rawEntry === "object"
        ? { gain: rawEntry.gain ?? 0, loss: rawEntry.loss ?? 0 }
        : { gain: 0, loss: 0 };
    const maxGain = caps.max_affinity_gain ?? 8;
    const maxLoss = caps.max_affinity_loss ?? 15;
    if (affDelta > 0 && affEntry.gain + affDelta > maxGain) {
      throw new SoftError(
        ERROR_CODES.SANDBOX_CAP_EXCEEDED,
        `Daily affinity gain cap (${maxGain}) exceeded for '${affNpc}'.`
      );
    }
    if (affDelta < 0 && affEntry.loss + Math.abs(affDelta) > maxLoss) {
      throw new SoftError(
        ERROR_CODES.SANDBOX_CAP_EXCEEDED,
        `Daily affinity loss cap (${maxLoss}) exceeded for '${affNpc}'.`
      );
    }
  }

  let flagKey = null;
  let flagVal = null;
  if (flags.flag !== undefined) {
    const eqIdx = String(flags.flag).indexOf("=");
    if (eqIdx <= 0) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Invalid --flag format.", "Use: --flag key=value");
    }
    const rawKey = String(flags.flag).slice(0, eqIdx).trim();
    const rawVal = String(flags.flag).slice(eqIdx + 1).trim();
    if (RESERVED_FLAGS.has(rawKey) || rawKey.startsWith("quest_")) {
      throw new SoftError(
        ERROR_CODES.RESERVED_FLAG_FORBIDDEN,
        `Flag '${rawKey}' is system-reserved and cannot be overwritten via event-effect.`
      );
    }
    flagKey = rawKey.startsWith("sb_") ? rawKey : `sb_${rawKey}`;
    flagVal = rawVal === "true" ? true : rawVal === "false" ? false : rawVal;
  }

  // Apply all validated mutations
  const player = save.player;
  if (silverDelta !== 0) {
    player.silver = Math.max(0, player.silver + silverDelta);
    if (silverDelta > 0) usage.silver_gain += silverDelta;
    else usage.silver_loss += Math.abs(silverDelta);
  }
  if (hpDelta !== 0) {
    player.stats.hp = Math.max(1, Math.min(player.stats.hp_max, player.stats.hp + hpDelta));
    usage.hp_change += Math.abs(hpDelta);
  }
  if (neiliDelta !== 0) {
    player.stats.neili = Math.max(0, Math.min(player.stats.neili_max, player.stats.neili + neiliDelta));
    usage.neili_change += Math.abs(neiliDelta);
  }
  if (affNpc && affDelta !== 0) {
    const res = adjustNpcAffinity(save.world.npcs[affNpc], affDelta);
    if (!usage.affinity_by_npc) usage.affinity_by_npc = {};
    if (res.appliedDelta > 0) {
      affEntry.gain += res.appliedDelta;
    } else if (res.appliedDelta < 0) {
      affEntry.loss += Math.abs(res.appliedDelta);
    }
    usage.affinity_by_npc[affNpc] = affEntry;
  }
  if (flagKey) {
    save.world.flags[flagKey] = flagVal;
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world"]);

  const lang = save.meta.lang === "en" ? "en" : "zh";
  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    data: {
      applied: {
        silver: silverDelta || undefined,
        hp: hpDelta || undefined,
        neili: neiliDelta || undefined,
        affinity: affNpc ? { [affNpc]: affDelta } : undefined,
        flag: flagKey ? { [flagKey]: flagVal } : undefined,
      },
    },
    gmHint: maybeGmHint(player, config, { lang }),
  });
}
