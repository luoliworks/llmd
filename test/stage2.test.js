import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { loadWorldData } from "../src/data.js";
import { renderAsciiMap, renderSvgMap } from "../src/map.js";
import { ACTIVE_PATH, BACKUPS_DIR, GAME_PLAY_DIR, MAP_SVG_PATH, SAVES_DIR } from "../src/paths.js";
import { createInitialSave } from "../src/storage.js";
import { advanceTime, formatVirtualTime, timeFromTotalKe } from "../src/time.js";

const LLMD_CMD = path.join(GAME_PLAY_DIR, "llmd.cmd");

function runCmd(args, { input = undefined } = {}) {
  const res = spawnSync("cmd.exe", ["/c", LLMD_CMD, ...args], {
    cwd: GAME_PLAY_DIR,
    input,
    encoding: "utf8",
  });
  assert.equal(res.status, 0, `expected exit 0 for ${args.join(" ")}, stderr: ${res.stderr}`);
  return JSON.parse(res.stdout.trim());
}

const createdSlots = ["t2_zh", "t2_en", "t2_copy", "save_01"];

after(() => {
  for (const slot of createdSlots) {
    fs.rmSync(path.join(SAVES_DIR, slot), { recursive: true, force: true });
  }
  if (fs.existsSync(BACKUPS_DIR)) {
    for (const entry of fs.readdirSync(BACKUPS_DIR)) {
      if (entry.startsWith("t2_") || entry.startsWith("save_01_")) {
        fs.rmSync(path.join(BACKUPS_DIR, entry), { recursive: true, force: true });
      }
    }
  }
  if (fs.existsSync(ACTIVE_PATH)) {
    fs.writeFileSync(ACTIVE_PATH, JSON.stringify({ active_slot: null }, null, 2) + "\n", "utf8");
  }
  if (fs.existsSync(MAP_SVG_PATH)) {
    fs.unlinkSync(MAP_SVG_PATH);
  }
});

test("Virtual clock: total_ke=33, bilingual calendar, Zi Q1 rollover, and natural recovery", () => {
  const worldData = loadWorldData();
  const t0 = timeFromTotalKe(33);
  assert.equal(t0.shichen, 4);
  assert.equal(t0.ke, 2);
  assert.equal(formatVirtualTime(t0, "zh"), "庆历元年 三月初一 辰时二刻");
  assert.equal(formatVirtualTime(t0, "en"), "Year 1, M3 D1 · Chen Q2");

  const save = createInitialSave({
    slotId: "clock_test",
    playerName: "测试者",
    attrs: { str: 20, int: 20, con: 20, dex: 20 },
    lang: "zh",
    worldData,
  });

  save.player.stats.jingli = 50;
  save.player.stats.neili = 10;
  save.world.quests.quests_daily_usage = { fetch_water: 2 };
  save.world.npcs.master_lin.daily_spar_done = true;
  save.world.npcs.bandit_boss.alerted = true;

  // Advance 1 shichen (8 ke) in combat -> no natural recovery
  const cRes = advanceTime(save.world, save.player, 8, { inCombat: true, worldData });
  assert.equal(cRes.shichenCrossed, 1);
  assert.equal(save.player.stats.jingli, 50);
  assert.equal(save.player.stats.neili, 10);

  // Advance to Zi Q1 next day (total_ke >= 96) out of combat
  const dRes = advanceTime(save.world, save.player, 55, { inCombat: false, worldData });
  assert.equal(dRes.crossedDay, true);
  assert.equal(save.world.time.total_ke, 96);
  assert.equal(formatVirtualTime(save.world.time, "en"), "Year 1, M3 D2 · Zi Q1");
  assert.deepEqual(save.world.quests.quests_daily_usage, {});
  assert.equal(save.world.npcs.master_lin.daily_spar_done, false);
  assert.equal(save.world.npcs.bandit_boss.alerted, false);
  assert.ok(save.player.stats.jingli > 50);
  assert.ok(save.player.stats.neili > 10);
});

test("Dual-track map: 5-line ascii_map with vertical connectors and no well-home line", () => {
  const worldData = loadWorldData();
  const explored = ["home", "alley", "pharmacy", "well", "square", "inn", "dojo"];
  const asciiZh = renderAsciiMap(worldData, explored, "home", "zh");
  const lines = asciiZh.split("\n");
  assert.equal(lines.length, 5);
  assert.ok(lines[4].includes("[*寒舍*]"));
  assert.ok(lines[2].includes("[?]"));
  // Line 3 must have exactly two '|' connectors (x=0 and x=1), NOT under well (x=2)
  const barCount = (lines[3].match(/\|/g) || []).length;
  assert.equal(barCount, 2);

  const svgEn = renderSvgMap(worldData, explored, "pharmacy", "en");
  assert.ok(svgEn.includes("Jianghu Map"));
  assert.ok(svgEn.includes("Huichun"));
  assert.ok(svgEn.includes("#b83b2a"));
});

test("Save lifecycle: list, new (custom attrs, path traversal, auto-id, stdin), load, copy, reset, delete", () => {
  // Cold start save list
  const emptyList = runCmd(["save", "list"]);
  assert.equal(emptyList.ok, true);
  assert.equal(emptyList.hud, null);
  assert.equal(emptyList.context, null);

  // Path traversal must be rejected with INVALID_ARGS
  const traversal = runCmd(["save", "new", "../evil", "--name", "Bad"]);
  assert.equal(traversal.ok, false);
  assert.equal(traversal.error.code, "INVALID_ARGS");

  // Invalid attrs sum != 80
  const badAttrs = runCmd(["save", "new", "t2_zh", "--name", "沈浪", "--attrs", "25,20,20,20"]);
  assert.equal(badAttrs.ok, false);
  assert.equal(badAttrs.error.code, "INVALID_ATTRS");

  // Create zh save with custom attrs (sum 80) and --stdin name
  const createdZh = runCmd(["save", "new", "t2_zh", "--attrs", "22,18,24,16", "--stdin"], {
    input: '沈"浪"',
  });
  assert.equal(createdZh.ok, true);
  assert.equal(createdZh.active_slot, "t2_zh");
  assert.equal(createdZh.lang, "zh");
  assert.equal(createdZh.hud.player_name, '沈"浪"');
  assert.equal(createdZh.hud.hp, "108/108"); // 45 + 24*2 + floor(30/2) = 108
  assert.equal(createdZh.hud.jingli, "84/84"); // 60 + 24 = 84
  assert.equal(createdZh.hud.silver, 30);
  assert.ok(fs.existsSync(MAP_SVG_PATH));

  // Auto-generated slot id when omitted
  const autoSave = runCmd(["save", "new", "--name", "无名"]);
  assert.equal(autoSave.ok, true);
  assert.equal(autoSave.active_slot, "save_01");

  // Create English save
  const createdEn = runCmd(["save", "new", "t2_en", "--name", "Shen Lang", "--lang", "en"]);
  assert.equal(createdEn.ok, true);
  assert.equal(createdEn.lang, "en");
  assert.equal(createdEn.hud.room_name, "Humble Cottage");
  assert.ok(createdEn.hud.time.includes("Chen Q2"));

  // save list renders each slot in its own lang
  const listRes = runCmd(["save", "list"]);
  assert.equal(listRes.ok, true);
  const zhRow = listRes.data.saves.find((s) => s.slot_id === "t2_zh");
  const enRow = listRes.data.saves.find((s) => s.slot_id === "t2_en");
  assert.equal(zhRow.room_name, "寒舍");
  assert.equal(enRow.room_name, "Humble Cottage");

  // save copy
  const copyRes = runCmd(["save", "copy", "t2_zh", "t2_copy"]);
  assert.equal(copyRes.ok, true);
  assert.equal(copyRes.data.copied_to, "t2_copy");

  // lang switch on t2_zh
  runCmd(["save", "load", "t2_zh"]);
  const switched = runCmd(["lang", "en"]);
  assert.equal(switched.ok, true);
  assert.equal(switched.lang, "en");
  assert.equal(switched.hud.room_name, "Humble Cottage");
  assert.ok(switched.gm_hint !== null);

  // save reset --confirm backs up and preserves attrs & lang
  const resetRes = runCmd(["save", "reset", "--confirm"]);
  assert.equal(resetRes.ok, true);
  assert.equal(resetRes.lang, "en");
  assert.equal(resetRes.hud.hp, "108/108");
  assert.equal(resetRes.events[0].type, "save_reset_complete");
  const backups = fs.readdirSync(BACKUPS_DIR).filter((d) => d.startsWith("t2_zh_"));
  assert.ok(backups.length >= 1, "silent backup created before reset");

  // save delete active slot clears active_slot and removes map.svg
  const delRes = runCmd(["save", "delete", "t2_zh", "--confirm"]);
  assert.equal(delRes.ok, true);
  assert.equal(delRes.active_slot, null);
  assert.equal(delRes.hud, null);
  assert.equal(fs.existsSync(MAP_SVG_PATH), false);
});
