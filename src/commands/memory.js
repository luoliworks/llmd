import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, SoftError } from "../errors.js";
import { addMemoryEntry } from "../memories.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { persistSave } from "../storage.js";

function resolveTargetEntityKey(rawTarget, worldData, save) {
  if (!rawTarget) return null;
  if (rawTarget === "player") return "player";
  if (rawTarget.startsWith("npc:")) {
    const id = rawTarget.slice(4);
    return (worldData.npcsById[id] || save?.world?.npcs?.[id]) ? rawTarget : null;
  }
  if (rawTarget.startsWith("room:")) {
    const id = rawTarget.slice(5);
    return worldData.roomsById[id] ? rawTarget : null;
  }
  if (worldData.npcsById[rawTarget] || save?.world?.npcs?.[rawTarget]) return `npc:${rawTarget}`;
  if (worldData.roomsById[rawTarget]) return `room:${rawTarget}`;
  return null;
}

export function handleMemory({ args, flags, save, worldData, config, activeSlot }) {
  const sub = args[0];
  if (sub !== "add") {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid memory subcommand: ${sub ?? "(none)"}`,
      "Use: memory add --target <player|npc:<id>|room:<id>> [--pin] [--stdin] \"<text>\""
    );
  }

  const entityKey = resolveTargetEntityKey(flags.target, worldData, save);
  if (!entityKey) {
    throw new SoftError(
      ERROR_CODES.ENTITY_NOT_FOUND,
      `Unknown memory target '${flags.target ?? "(none)"}'.`,
      "Use: player, npc:<npc_id>, or room:<room_id>."
    );
  }

  const rawText = flags.stdin ? flags._stdinText : args.slice(1).join(" ");
  const text = typeof rawText === "string" ? rawText.trim() : "";
  if (!text) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Memory text cannot be empty.",
      "Provide text as an argument or via --stdin."
    );
  }

  const lang = save.meta.lang === "en" ? "en" : "zh";
  const entry = addMemoryEntry(save, entityKey, text, {
    pin: Boolean(flags.pin),
    config,
    lang,
  });

  save.player.turn_count = (save.player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "memories"]);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    data: {
      target: entityKey,
      entry,
    },
    gmHint: maybeGmHint(save.player, config, { lang }),
  });
}
