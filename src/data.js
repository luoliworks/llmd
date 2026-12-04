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
 * Load all read-only static world template files from src/data/.
 */
export function loadWorldData() {
  const regionsFile = readJson("regions.json");
  const regions = Object.freeze(regionsFile.regions || []);
  const routes = Object.freeze(regionsFile.routes || []);
  const regionsById = indexById(regions);

  const travelRoutesByRoom = Object.create(null);
  const adjacentRegionsMap = Object.create(null);
  for (const reg of regions) {
    adjacentRegionsMap[reg.id] = new Set();
  }

  for (const route of routes) {
    if (adjacentRegionsMap[route.east_region]) {
      adjacentRegionsMap[route.east_region].add(route.west_region);
    }
    if (adjacentRegionsMap[route.west_region]) {
      adjacentRegionsMap[route.west_region].add(route.east_region);
    }

    if (!travelRoutesByRoom[route.east_room]) travelRoutesByRoom[route.east_room] = [];
    travelRoutesByRoom[route.east_room].push(
      Object.freeze({
        direction: "west",
        from_region: route.east_region,
        target_region: route.west_region,
        entry_room: route.west_room,
        travel_shichen: route.travel_shichen,
        food_cost: route.food_cost,
        jingli_cost: route.jingli_cost,
        carriage_silver: route.carriage_silver,
        unlock_flag: route.unlock_flag_west ?? null,
      })
    );

    if (!travelRoutesByRoom[route.west_room]) travelRoutesByRoom[route.west_room] = [];
    travelRoutesByRoom[route.west_room].push(
      Object.freeze({
        direction: "east",
        from_region: route.west_region,
        target_region: route.east_region,
        entry_room: route.east_room,
        travel_shichen: route.travel_shichen,
        food_cost: route.food_cost,
        jingli_cost: route.jingli_cost,
        carriage_silver: route.carriage_silver,
        unlock_flag: route.unlock_flag_east ?? null,
      })
    );
  }

  const adjacentRegionsById = Object.create(null);
  for (const [k, s] of Object.entries(adjacentRegionsMap)) {
    adjacentRegionsById[k] = Object.freeze(Array.from(s));
  }

  const rooms = Object.freeze(readJson("rooms.json"));
  const skills = Object.freeze(readJson("skills.json"));
  const npcs = Object.freeze(readJson("npcs.json"));
  const items = Object.freeze(readJson("items.json"));
  const quests = Object.freeze(readJson("quests.json"));
  const guides = Object.freeze(readJson("guides.json"));

  return Object.freeze({
    regions,
    regionsById,
    routes,
    travelRoutesByRoom: Object.freeze(travelRoutesByRoom),
    adjacentRegionsById: Object.freeze(adjacentRegionsById),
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

export function getItemName(itemTpl, lang = "zh", regionTheme = "wuxia") {
  if (!itemTpl) return "";
  const themed = itemTpl.name_by_theme?.[regionTheme];
  if (themed) {
    return themed[lang] ?? themed.zh ?? themed.en ?? itemTpl.id;
  }
  return itemTpl.name?.[lang] ?? itemTpl.name?.zh ?? itemTpl.id;
}

export function getNpcTemplate(world, npcId, worldData) {
  if (!worldData?.npcsById) return null;
  const tplId = world?.npcs?.[npcId]?.template_id ?? npcId;
  return worldData.npcsById[tplId] ?? worldData.npcsById[npcId] ?? null;
}

export function getNpcName(npcState, npcTpl, lang = "zh") {
  if (npcState?.custom_name) {
    return npcState.custom_name[lang] ?? npcState.custom_name.zh ?? npcState.custom_name.en ?? npcTpl?.id ?? "";
  }
  return npcTpl?.name?.[lang] ?? npcTpl?.name?.zh ?? npcTpl?.id ?? "";
}

export function isNpcInWorldRoom(npcState, roomId) {
  if (!npcState || !npcState.alive) return false;
  const membership = npcState.membership ?? "world_room";
  return membership === "world_room" && npcState.room_id === roomId;
}
