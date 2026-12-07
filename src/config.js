import fs from "node:fs";
import { CONFIG_PATH } from "./paths.js";

export const DEFAULT_CONFIG = Object.freeze({
  default_language: "zh",
  default_time_format: "shichen",
  enable_improvise_check: true,
  enable_sandbox_effects: true,
  sandbox_daily_caps: {
    max_silver_gain: 20,
    max_silver_loss: 20,
    max_hp_change: 30,
    max_neili_change: 30,
    max_affinity_gain: 8,
    max_affinity_loss: 15,
  },
  memory_limit_per_entity: 6,
  max_pinned_memories_per_entity: 2,
  gm_hint_interval: 8,
  debug_mode: false,
});

/**
 * Load game_play/.llmd/config.json merged over DEFAULT_CONFIG.
 */
export function loadConfig(configPath = CONFIG_PATH) {
  let raw = {};
  if (fs.existsSync(configPath)) {
    const text = fs.readFileSync(configPath, "utf8");
    raw = JSON.parse(text);
  }
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    sandbox_daily_caps: {
      ...DEFAULT_CONFIG.sandbox_daily_caps,
      ...(raw.sandbox_daily_caps || {}),
    },
  };
}
