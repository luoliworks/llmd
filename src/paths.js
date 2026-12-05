import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
export const SRC_DIR = path.dirname(__filename);
export const ROOT_DIR = path.resolve(SRC_DIR, "..");
export const DATA_DIR = path.join(SRC_DIR, "data");
export const GAME_PLAY_DIR = path.join(ROOT_DIR, "game_play");
export const LLMD_DIR = process.env.LLMD_LLMD_DIR
  ? path.resolve(process.env.LLMD_LLMD_DIR)
  : path.join(GAME_PLAY_DIR, ".llmd");
export const CONFIG_PATH = path.join(LLMD_DIR, "config.json");
export const ACTIVE_PATH = path.join(LLMD_DIR, "active.json");
export const SAVES_DIR = path.join(LLMD_DIR, "saves");
export const BACKUPS_DIR = path.join(LLMD_DIR, "backups");
export const IMAGE_DIR = process.env.LLMD_IMAGE_DIR
  ? path.resolve(process.env.LLMD_IMAGE_DIR)
  : path.join(GAME_PLAY_DIR, "image");
export const MAP_SVG_PATH = path.join(IMAGE_DIR, "map.svg");
export const WORLD_MAP_SVG_PATH = path.join(IMAGE_DIR, "world_map.svg");

export function resolveLogDir(env = process.env) {
  if (env.LLMD_LOG_DIR) {
    return path.resolve(env.LLMD_LOG_DIR);
  }
  if (env.LLMD_LLMD_DIR) {
    return path.join(path.resolve(env.LLMD_LLMD_DIR), "log");
  }
  return path.join(ROOT_DIR, "log");
}

export const LOG_DIR = resolveLogDir();
