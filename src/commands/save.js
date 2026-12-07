import fs from "node:fs";
import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { removeMapSvg, removeWorldMapSvg, writeMapSvg, writeWorldMapSvg } from "../map.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import {
  backupSaveSlot,
  createInitialSave,
  CURRENT_SCHEMA_VERSION,
  listSaveSlotIds,
  loadSave,
  persistSave,
  readActiveSlot,
  readSaveMeta,
  saveExists,
  slotDir,
  validateSlotId,
  writeActiveSlot,
} from "../storage.js";
import { formatVirtualTime } from "../time.js";

function parseAttrs(rawAttrs) {
  if (!rawAttrs) {
    return { str: 20, int: 20, con: 20, dex: 20 };
  }
  const parts = String(rawAttrs).split(",").map((s) => s.trim());
  if (parts.length !== 4) {
    throw new SoftError(
      ERROR_CODES.INVALID_ATTRS,
      "Attributes must have exactly 4 comma-separated integers: str,int,con,dex.",
      "Example: --attrs 20,20,20,20"
    );
  }
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 10 || n > 30)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ATTRS,
      "Each attribute (str, int, con, dex) must be an integer between 10 and 30.",
      "Example: --attrs 22,18,20,20"
    );
  }
  const sum = nums.reduce((a, b) => a + b, 0);
  if (sum !== 80) {
    throw new SoftError(
      ERROR_CODES.INVALID_ATTRS,
      `Sum of attributes must be exactly 80 (got ${sum}).`,
      "Adjust str,int,con,dex so their sum equals 80."
    );
  }
  return { str: nums[0], int: nums[1], con: nums[2], dex: nums[3] };
}

function getActiveSaveIfPresent({ worldData = null, config = null } = {}) {
  const activeSlot = readActiveSlot();
  if (!activeSlot || !saveExists(activeSlot)) {
    return { activeSlot: null, save: null, incompatible: false };
  }
  const metaInfo = readSaveMeta(activeSlot);
  if (!metaInfo?.compatible) {
    return {
      activeSlot,
      save: null,
      incompatible: true,
      schemaVersion: metaInfo?.meta?.schema_version ?? "unknown",
    };
  }
  return { activeSlot, save: loadSave(activeSlot, { worldData, config }), incompatible: false };
}

function handleSaveList({ config, worldData }) {
  const { activeSlot, save } = getActiveSaveIfPresent({ worldData, config });
  const ids = listSaveSlotIds();
  const saves = ids.map((id) => {
    const metaInfo = readSaveMeta(id);
    const m = metaInfo?.meta ?? {};
    const slotLang = m.lang === "en" ? "en" : "zh";
    const room = worldData.roomsById[m.room_id];
    const regionId = room?.region_id ?? m.region_id ?? "pingan";
    const region = worldData.regionsById?.[regionId];
    const timeFormat = m.time_format ?? config.default_time_format ?? "shichen";
    const regionTheme = region?.theme ?? "wuxia";
    return {
      slot_id: m.slot_id ?? id,
      player_name: m.player_name ?? "",
      player_gender: m.player_gender ?? "male",
      schema_version: m.schema_version ?? "unknown",
      compatible: Boolean(metaInfo?.compatible),
      lang: slotLang,
      region_id: regionId,
      region_name: region ? (region.name[slotLang] ?? region.name.zh) : regionId,
      room_id: m.room_id ?? "home",
      room_name: room ? (room.name[slotLang] ?? room.name.zh) : (m.room_id ?? "home"),
      time: formatVirtualTime(m.virtual_time, slotLang, timeFormat, regionTheme),
      exp: m.exp ?? 0,
      updated_at: m.updated_at ?? null,
      is_active: id === activeSlot,
    };
  });

  const lang = save ? save.meta.lang : (config.default_language === "en" ? "en" : "zh");
  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: save ? buildHud(save, worldData) : null,
    context: save ? buildContext(save, worldData) : null,
    data: {
      active_slot: activeSlot,
      saves,
    },
  });
}

function parseGender(raw) {
  if (raw === undefined || raw === null || raw === "") {
    return "male";
  }
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === "male" || normalized === "female") {
    return normalized;
  }
  throw new SoftError(
    ERROR_CODES.INVALID_ARGS,
    `Invalid --gender value '${raw}'.`,
    "Use --gender male or --gender female."
  );
}

function handleSaveNew({ args, flags, config, worldData }) {
  const rawName = flags.stdin ? flags._stdinText : flags.name;
  const playerName = typeof rawName === "string" ? rawName.trim() : "";
  if (!playerName) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Player name is required (--name \"<name>\" or --stdin).",
      "Run: save new [slot_id] --name \"<name>\" [--gender male|female] [--attrs 20,20,20,20] [--lang zh|en]"
    );
  }

  const slotId = validateSlotId(args[1], { allowAutoGenerate: true });
  if (saveExists(slotId)) {
    throw new SoftError(
      ERROR_CODES.SAVE_ALREADY_EXISTS,
      `Save slot '${slotId}' already exists.`,
      "Choose another slot ID or omit it to auto-generate."
    );
  }

  const lang = flags.lang ?? config.default_language;
  if (lang !== "zh" && lang !== "en") {
    throw new SoftError(
      ERROR_CODES.INVALID_LANG,
      `Unsupported language '${lang}'.`,
      "Use --lang zh or --lang en."
    );
  }

  const gender = parseGender(flags.gender);
  const attrs = parseAttrs(flags.attrs);
  const timeFormat = config.default_time_format ?? "shichen";
  const save = createInitialSave({ slotId, playerName, gender, attrs, lang, timeFormat, worldData });
  persistSave(slotId, save, ["meta", "player", "world", "memories"], worldData);
  writeActiveSlot(slotId);
  writeMapSvg(worldData, save.player.explored_rooms, save.player.room_id, lang);
  writeWorldMapSvg(worldData, save.player.explored_regions, save.meta.region_id, lang);

  return buildSuccessEnvelope({
    activeSlot: slotId,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    gmHint: maybeGmHint(save.player, config, { lang }),
  });
}

function handleSaveLoad({ args, config, worldData }) {
  const slotId = validateSlotId(args[1], { allowAutoGenerate: false });
  const save = loadSave(slotId, { worldData, config });
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const regionId = worldData.roomsById[save.player.room_id]?.region_id ?? save.meta.region_id ?? "pingan";
  writeActiveSlot(slotId);
  writeMapSvg(worldData, save.player.explored_rooms, save.player.room_id, lang);
  writeWorldMapSvg(worldData, save.player.explored_regions, regionId, lang);

  return buildSuccessEnvelope({
    activeSlot: slotId,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    gmHint: maybeGmHint(save.player, config, { lang }),
  });
}

function handleSaveCopy({ args, config, worldData }) {
  const srcSlot = validateSlotId(args[1], { allowAutoGenerate: false });
  const dstSlot = validateSlotId(args[2], { allowAutoGenerate: false });
  const srcSave = loadSave(srcSlot, { worldData, config });

  if (saveExists(dstSlot)) {
    throw new SoftError(
      ERROR_CODES.SAVE_ALREADY_EXISTS,
      `Destination save slot '${dstSlot}' already exists.`,
      "Choose a new destination slot ID."
    );
  }

  const cloned = structuredClone(srcSave);
  cloned.meta.slot_id = dstSlot;
  cloned.meta.created_at = new Date().toISOString();
  persistSave(dstSlot, cloned, ["meta", "player", "world", "memories"], worldData);

  const { activeSlot, save: activeSave } = getActiveSaveIfPresent({ worldData, config });
  const lang = activeSave ? activeSave.meta.lang : (config.default_language === "en" ? "en" : "zh");
  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: activeSave ? buildHud(activeSave, worldData) : null,
    context: activeSave ? buildContext(activeSave, worldData) : null,
    data: {
      copied_from: srcSlot,
      copied_to: dstSlot,
    },
  });
}

function handleSaveDelete({ args, flags, config, worldData }) {
  const slotId = validateSlotId(args[1], { allowAutoGenerate: false });
  if (!saveExists(slotId)) {
    throw new SoftError(
      ERROR_CODES.SAVE_NOT_FOUND,
      `Save slot '${slotId}' does not exist.`,
      "Run: save list"
    );
  }
  if (!flags.confirm) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Deleting a save slot is irreversible and requires --confirm.",
      `Run: save delete ${slotId} --confirm`
    );
  }

  backupSaveSlot(slotId);
  fs.rmSync(slotDir(slotId), { recursive: true, force: true });

  let activeSlot = readActiveSlot();
  let activeSave = null;
  if (activeSlot === slotId) {
    writeActiveSlot(null);
    removeMapSvg();
    removeWorldMapSvg();
    activeSlot = null;
  } else if (activeSlot && saveExists(activeSlot)) {
    const activeMeta = readSaveMeta(activeSlot);
    if (activeMeta?.compatible) {
      activeSave = loadSave(activeSlot, { worldData, config });
    }
  } else {
    activeSlot = null;
  }

  const lang = activeSave ? activeSave.meta.lang : (config.default_language === "en" ? "en" : "zh");
  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: activeSave ? buildHud(activeSave, worldData) : null,
    context: activeSave ? buildContext(activeSave, worldData) : null,
    data: { deleted_slot: slotId },
  });
}

function handleSaveReset({ flags, config, worldData }) {
  const { activeSlot, save, incompatible, schemaVersion } = getActiveSaveIfPresent({ worldData, config });
  if (incompatible) {
    throw new SoftError(
      ERROR_CODES.SAVE_VERSION_INCOMPATIBLE,
      `Active save slot '${activeSlot}' uses incompatible schema version '${schemaVersion}' (requires ${CURRENT_SCHEMA_VERSION}).`,
      "Delete the old slot with: save delete <slot_id> --confirm and create a new save."
    );
  }
  if (!activeSlot || !save) {
    throw new SoftError(
      ERROR_CODES.NO_ACTIVE_SAVE,
      "No active save slot to reset.",
      "Load or create a save slot first."
    );
  }
  if (!flags.confirm) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Resetting the active save requires --confirm.",
      "Run: save reset --confirm"
    );
  }

  backupSaveSlot(activeSlot);
  const lang = save.meta.lang === "en" ? "en" : "zh";
  const resetSave = createInitialSave({
    slotId: activeSlot,
    playerName: save.player.name,
    gender: save.player.gender ?? "male",
    attrs: save.player.attrs,
    lang,
    timeFormat: config.default_time_format ?? "shichen",
    worldData,
  });
  persistSave(activeSlot, resetSave, ["meta", "player", "world", "memories"], worldData);
  writeMapSvg(worldData, resetSave.player.explored_rooms, resetSave.player.room_id, lang);
  writeWorldMapSvg(worldData, resetSave.player.explored_regions, resetSave.meta.region_id, lang);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(resetSave, worldData),
    context: buildContext(resetSave, worldData),
    events: [
      {
        type: EVENT_TYPES.SAVE_RESET_COMPLETE,
        detail: `Save '${activeSlot}' backed up and reset to Day 1 at Humble Cottage.`,
      },
    ],
  });
}

export function handleSave({ args, flags, config, worldData }) {
  const sub = args[0];
  const { save: activeSave } = getActiveSaveIfPresent({ worldData, config });
  if (activeSave?.world?.active_combat && sub !== "list" && sub !== "copy") {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      `Cannot run 'save ${sub ?? ""}' while in combat.`,
      "Only save list and save copy are allowed during combat."
    );
  }

  switch (sub) {
    case "list":
      return handleSaveList({ config, worldData });
    case "new":
      return handleSaveNew({ args, flags, config, worldData });
    case "load":
      return handleSaveLoad({ args, config, worldData });
    case "copy":
      return handleSaveCopy({ args, config, worldData });
    case "delete":
      return handleSaveDelete({ args, flags, config, worldData });
    case "reset":
      return handleSaveReset({ flags, config, worldData });
    default:
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Invalid save subcommand: ${sub ?? "(none)"}`,
        "Use: save <list|new|load|copy|delete|reset>"
      );
  }
}
