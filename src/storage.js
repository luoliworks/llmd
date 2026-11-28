import fs from "node:fs";
import path from "node:path";
import { ACTIVE_PATH, BACKUPS_DIR, LLMD_DIR, SAVES_DIR } from "./paths.js";
import { ERROR_CODES, SoftError } from "./errors.js";
import { calcHpMax, calcJingliMax } from "./formulas.js";
import { createEmptySandboxUsage, createInitialTime } from "./time.js";

const SLOT_ID_REGEX = /^[a-zA-Z0-9_-]{1,32}$/;

export function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `${path.basename(filePath)}.tmp.${process.pid}.${Date.now()}`);
  fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  fs.renameSync(tmpPath, filePath);
}

export function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

export function readActiveSlot() {
  if (!fs.existsSync(ACTIVE_PATH)) {
    return null;
  }
  const obj = readJsonFile(ACTIVE_PATH);
  return obj?.active_slot ?? null;
}

export function writeActiveSlot(slotId) {
  fs.mkdirSync(LLMD_DIR, { recursive: true });
  writeJsonAtomic(ACTIVE_PATH, { active_slot: slotId ?? null });
}

export function slotDir(slotId) {
  return path.join(SAVES_DIR, slotId);
}

export function saveExists(slotId) {
  if (!slotId || !SLOT_ID_REGEX.test(slotId)) return false;
  return fs.existsSync(path.join(slotDir(slotId), "meta.json"));
}

export function listSaveSlotIds() {
  if (!fs.existsSync(SAVES_DIR)) return [];
  return fs
    .readdirSync(SAVES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && saveExists(d.name))
    .map((d) => d.name)
    .sort();
}

export function generateSafeSlotId() {
  const existing = new Set(listSaveSlotIds());
  for (let i = 1; i <= 999; i += 1) {
    const candidate = `save_${String(i).padStart(2, "0")}`;
    if (!existing.has(candidate)) {
      return candidate;
    }
  }
  return `save_${Date.now()}`;
}

/**
 * Validate slot_id: reject path traversal (/ \ ..) immediately with INVALID_ARGS.
 * When allowAutoGenerate is true, empty or non-ASCII names auto-generate save_01+.
 */
export function validateSlotId(rawSlotId, { allowAutoGenerate = false } = {}) {
  if (rawSlotId === undefined || rawSlotId === null || rawSlotId === "") {
    if (allowAutoGenerate) return generateSafeSlotId();
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      "Save slot ID is required.",
      "Specify a slot ID matching ^[a-zA-Z0-9_-]{1,32}$."
    );
  }
  const str = String(rawSlotId);
  if (str.includes("/") || str.includes("\\") || str.includes("..")) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid save slot ID '${str}': path traversal characters are forbidden.`,
      "Use only letters, digits, underscores, or hyphens (1-32 chars)."
    );
  }
  if (SLOT_ID_REGEX.test(str)) {
    return str;
  }
  if (allowAutoGenerate) {
    return generateSafeSlotId();
  }
  throw new SoftError(
    ERROR_CODES.INVALID_ARGS,
    `Invalid save slot ID '${str}'.`,
    "Use only letters, digits, underscores, or hyphens (1-32 chars)."
  );
}

export function loadSave(slotId) {
  if (!saveExists(slotId)) {
    throw new SoftError(
      ERROR_CODES.SAVE_NOT_FOUND,
      `Save slot '${slotId}' does not exist.`,
      "Run: save list"
    );
  }
  const dir = slotDir(slotId);
  return {
    meta: readJsonFile(path.join(dir, "meta.json")),
    player: readJsonFile(path.join(dir, "player.json")),
    world: readJsonFile(path.join(dir, "world.json")),
    memories: readJsonFile(path.join(dir, "memories.json")),
  };
}

export function persistSave(slotId, save, modules = ["meta", "player", "world", "memories"]) {
  const dir = slotDir(slotId);
  fs.mkdirSync(dir, { recursive: true });

  save.meta.updated_at = new Date().toISOString();
  save.meta.room_id = save.player.room_id;
  save.meta.virtual_time = { ...save.world.time };
  save.meta.exp = save.player.exp;
  save.meta.player_name = save.player.name;

  const set = new Set(modules);
  if (set.has("player")) writeJsonAtomic(path.join(dir, "player.json"), save.player);
  if (set.has("world")) writeJsonAtomic(path.join(dir, "world.json"), save.world);
  if (set.has("memories")) writeJsonAtomic(path.join(dir, "memories.json"), save.memories);
  writeJsonAtomic(path.join(dir, "meta.json"), save.meta);
}

export function backupSaveSlot(slotId) {
  if (!saveExists(slotId)) return null;
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:T.Z]/g, "").slice(0, 17);
  let backupDir = path.join(BACKUPS_DIR, `${slotId}_${stamp}`);
  let suffix = 1;
  while (fs.existsSync(backupDir)) {
    backupDir = path.join(BACKUPS_DIR, `${slotId}_${stamp}_${suffix}`);
    suffix += 1;
  }
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  fs.cpSync(slotDir(slotId), backupDir, { recursive: true });
  return backupDir;
}

export function createInitialSave({ slotId, playerName, attrs, lang, worldData }) {
  const nowIso = new Date().toISOString();
  const initialTime = createInitialTime();
  const neiliMax = 30;
  const hpMax = calcHpMax(attrs.con, neiliMax);
  const jingliMax = calcJingliMax(attrs.con);

  const npcs = {};
  for (const npc of worldData.npcs) {
    npcs[npc.id] = {
      room_id: npc.room_id,
      hp: npc.hp_max,
      hp_max: npc.hp_max,
      neili: npc.neili_max,
      neili_max: npc.neili_max,
      alive: true,
      affinity: 0,
      respawn_at_ke: null,
      alerted: false,
      daily_spar_done: false,
      daily_gift_done: false,
      tactical_debuff: null,
    };
  }

  const player = {
    name: playerName,
    room_id: "home",
    attrs: { ...attrs },
    stats: {
      hp: hpMax,
      hp_max: hpMax,
      neili: neiliMax,
      neili_max: neiliMax,
      jingli: jingliMax,
      jingli_max: jingliMax,
      food: 80,
    },
    exp: 0,
    potential: 50,
    silver: 30,
    skills: {
      basic_force: { level: 5, progress: 0 },
      basic_sword: { level: 5, progress: 0 },
      basic_dodge: { level: 5, progress: 0 },
    },
    enabled: {
      force: null,
      sword: null,
      dodge: null,
    },
    jiali: 0,
    equipped_weapon: null,
    inventory: [
      { id: "ration", qty: 2 },
      { id: "hemp_rope", qty: 1, undroppable: true },
      { id: "water_flask", qty: 1, charges: 3, undroppable: true },
    ],
    explored_rooms: ["home"],
    turn_count: 0,
  };

  const world = {
    time: initialTime,
    npcs,
    active_combat: null,
    quests: {
      active: [],
      quests_daily_usage: {},
    },
    ground_items: {},
    flags: {
      boss_defeated: false,
      temple_intel_known: false,
      temple_intel_used: false,
    },
    sandbox_daily_usage: createEmptySandboxUsage(Math.floor(initialTime.total_ke / 96)),
  };

  const meta = {
    schema_version: "0.5.1",
    slot_id: slotId,
    player_name: playerName,
    lang,
    room_id: "home",
    virtual_time: { ...initialTime },
    exp: 0,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const memories = {
    player: [],
  };

  return { meta, player, world, memories };
}
