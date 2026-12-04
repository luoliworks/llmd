import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, SoftError } from "../errors.js";
import { writeMapSvg, writeWorldMapSvg } from "../map.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { loadSave, persistSave, readActiveSlot, saveExists } from "../storage.js";

export function handleLang({ args, config, worldData }) {
  const activeSlot = readActiveSlot();
  if (!activeSlot || !saveExists(activeSlot)) {
    throw new SoftError(
      ERROR_CODES.NO_ACTIVE_SAVE,
      "No active save slot selected. Create or load a save first.",
      "Run: save list or save new [slot_id] --name \"<name>\""
    );
  }

  const targetLang = args[0];
  if (targetLang !== "zh" && targetLang !== "en") {
    throw new SoftError(
      ERROR_CODES.INVALID_LANG,
      `Unsupported language '${targetLang ?? "(none)"}'.`,
      "Use: lang zh or lang en"
    );
  }

  const save = loadSave(activeSlot, { worldData, config });
  save.meta.lang = targetLang;
  save.player.turn_count = (save.player.turn_count ?? 0) + 1;

  persistSave(activeSlot, save, ["meta", "player"], worldData);
  writeMapSvg(worldData, save.player.explored_rooms, save.player.room_id, targetLang);
  const regionId = worldData.roomsById[save.player.room_id]?.region_id ?? save.meta.region_id ?? "pingan";
  writeWorldMapSvg(worldData, save.player.explored_regions, regionId, targetLang);

  return buildSuccessEnvelope({
    activeSlot,
    lang: targetLang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    gmHint: maybeGmHint(save.player, config, { force: true, lang: targetLang }),
  });
}
