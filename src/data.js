import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./paths.js";

function readJson(filename) {
  const fullPath = path.join(DATA_DIR, filename);
  return JSON.parse(fs.readFileSync(fullPath, "utf8"));
}

function indexById(list) {
  const map = Object.create(null);
  for (const item of list) {
    map[item.id] = item;
  }
  return Object.freeze(map);
}

/**
 * Load all 6 read-only static world template files from src/data/.
 */
export function loadWorldData() {
  const rooms = Object.freeze(readJson("rooms.json"));
  const skills = Object.freeze(readJson("skills.json"));
  const npcs = Object.freeze(readJson("npcs.json"));
  const items = Object.freeze(readJson("items.json"));
  const quests = Object.freeze(readJson("quests.json"));
  const guides = Object.freeze(readJson("guides.json"));

  return Object.freeze({
    rooms,
    roomsById: indexById(rooms),
    skills,
    skillsById: indexById(skills),
    npcs,
    npcsById: indexById(npcs),
    items,
    itemsById: indexById(items),
    quests,
    questsById: indexById(quests),
    guides,
  });
}
