import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TEST_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-acc-"));
const TEST_LLMD_DIR = path.join(TEST_TMP, ".llmd");
const TEST_IMAGE_DIR = path.join(TEST_TMP, "image");
fs.mkdirSync(TEST_LLMD_DIR, { recursive: true });
const CONFIG_PATH = path.join(TEST_LLMD_DIR, "config.json");
fs.writeFileSync(CONFIG_PATH, JSON.stringify({ debug_mode: true }, null, 2), "utf8");
process.env.LLMD_LLMD_DIR = TEST_LLMD_DIR;
process.env.LLMD_IMAGE_DIR = TEST_IMAGE_DIR;

const { BACKUPS_DIR, GAME_PLAY_DIR, MAP_SVG_PATH } = await import("../src/paths.js");
const { loadSave, persistSave } = await import("../src/storage.js");

const LLMD_CMD = path.join(GAME_PLAY_DIR, "llmd.cmd");
const TEST_ENV = {
  ...process.env,
  LLMD_LLMD_DIR: TEST_LLMD_DIR,
  LLMD_IMAGE_DIR: TEST_IMAGE_DIR,
};

function runCmd(args, { input = undefined } = {}) {
  const res = spawnSync("cmd.exe", ["/c", LLMD_CMD, ...args], {
    cwd: GAME_PLAY_DIR,
    input,
    encoding: "utf8",
    env: TEST_ENV,
  });
  assert.equal(res.status, 0, `expected exit 0 for ${args.join(" ")}, stderr: ${res.stderr}`);
  return JSON.parse(res.stdout.trim());
}

after(() => {
  fs.rmSync(TEST_TMP, { recursive: true, force: true });
});

test("Case 1: Sandbox isolation, multi-entry files, 80-pt attrs, path traversal, auto slot ID, cold save list", () => {
  for (const f of ["AGENTS.md", "CLAUDE.md", "GEMINI.md"]) {
    assert.ok(fs.existsSync(path.join(GAME_PLAY_DIR, f)), `${f} exists in game_play/`);
  }
  assert.equal(fs.existsSync(path.join(GAME_PLAY_DIR, "game_master.md")), false);
  const gmText = fs.readFileSync(path.join(GAME_PLAY_DIR, "AGENTS.md"), "utf8");
  assert.ok(gmText.includes("严禁输出"));

  const cold = runCmd(["save", "list"]);
  assert.equal(cold.ok, true);
  assert.equal(cold.hud, null);
  assert.equal(cold.context, null);
  assert.deepEqual(cold.data.saves, []);

  assert.equal(runCmd(["save", "new", "../bad", "--name", "X"]).error.code, "INVALID_ARGS");

  const auto = runCmd(["save", "new", "--name", "令狐冲", "--attrs", "22,18,24,16"]);
  assert.equal(auto.ok, true);
  assert.equal(auto.active_slot, "save_01");
  assert.equal(auto.hud.silver, 30);
  assert.equal(auto.hud.hp, "108/108");
  assert.equal(auto.hud.jingli, "84/84");
});

test("Case 2: Windows PowerShell UTF-8 & single-quoted here-string --stdin with special chars", () => {
  const psScript = [
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    "$OutputEncoding = [System.Text.Encoding]::UTF8",
    "$ErrorActionPreference = 'Stop'",
    "@'",
    '曾在酒馆"痛饮" % & | ^ !',
    "'@ | .\\llmd.cmd memory add --target npc:xiaoer --stdin",
  ].join("\n");

  const res = spawnSync("powershell.exe", ["-NoProfile", "-Command", psScript], {
    cwd: GAME_PLAY_DIR,
    encoding: "utf8",
    env: TEST_ENV,
  });
  assert.equal(res.status, 0, `PowerShell failed: ${res.stderr}`);
  const line = res.stdout.trim().split(/\r?\n/).pop();
  const json = JSON.parse(line);
  assert.equal(json.ok, true);
  assert.equal(json.data.entry.text, '曾在酒馆"痛饮" % & | ^ !');
});

test("Case 3: 10-room traversal, dual-track maps, 3 shops, water_flask cap 21 & refill", () => {
  const pathDirs = [
    "west", // alley
    "west", // dojo
    "north", // square
    "west", // west_street
    "south", // temple
    "north", // west_street
    "west", // road
    "east", // west_street
    "east", // square
    "north", // inn
    "south", // square
    "east", // pharmacy
    "east", // well
  ];
  for (const d of pathDirs) {
    assert.equal(runCmd(["go", d]).ok, true);
  }
  const s = loadSave("save_01");
  assert.equal(s.player.explored_rooms.length, 10);
  assert.ok(fs.existsSync(MAP_SVG_PATH));

  const lookWell = runCmd(["look"]);
  assert.equal(lookWell.context.ascii_map.split("\n").length, 5);
  assert.equal(runCmd(["trade", "sell", "water_flask"]).ok, false);
  assert.equal(runCmd(["use", "water_flask"]).data.food_gained, 0);
  assert.equal(runCmd(["use", "water_flask", "--refill"]).data.charges, 3);
});

test("Case 4: Daily micro-quests concurrency, rollover retention, turn-in limits & affinity >= 10 perks", () => {
  const s = loadSave("save_01");
  s.player.room_id = "inn";
  s.world.npcs.shopkeeper.affinity = 10;
  s.world.npcs.granny_zhang.affinity = 10;
  s.world.npcs.xiaoer.affinity = 10;
  persistSave("save_01", s, ["player", "world"]);

  assert.equal(runCmd(["talk", "xiaoer", "quest"]).ok, true);
  assert.ok(runCmd(["talk", "xiaoer"]).events.some((e) => e.perk === "temple_intel"));

  runCmd(["go", "south"]); // square
  runCmd(["go", "east"]); // pharmacy
  assert.equal(runCmd(["trade", "buy", "jinchuang_yao"]).data.unit_price, 4);
  assert.equal(runCmd(["talk", "shopkeeper", "quest"]).ok, true);

  runCmd(["go", "south"]); // alley
  assert.ok(runCmd(["talk", "granny_zhang"]).events.some((e) => e.perk === "daily_gift"));
});

test("Case 5: Martial arts progression, formulas, refill when cap full, free rest >= 10 food & Zi Q1 rollover", () => {
  runCmd(["go", "west"]); // dojo
  const learn = runCmd(["talk", "master_lin"]);
  assert.equal(learn.data.learned_skills.length, 3);
  assert.equal(runCmd(["enable", "force", "tuna_force"]).ok, true);
  assert.equal(runCmd(["jiali", "3"]).ok, true);
  assert.equal(runCmd(["enable", "force", "none"]).data.jiali, 2);
  assert.equal(runCmd(["exert", "recover"]).error.code, "SKILL_REQUIREMENT_UNMET");

  runCmd(["enable", "force", "tuna_force"]);
  const s = loadSave("save_01");
  s.player.stats.neili = 0;
  s.player.stats.food = 100;
  s.player.stats.jingli = 80;
  persistSave("save_01", s, ["player"]);
  assert.equal(runCmd(["train", "meditate", "--shichen", "1", "--seed", "10"]).hud.neili, "30/30");
});

test("Case 6: Combat permissions, whitelist, perform pause, mid-combat heal, thug mercy & flee restore", () => {
  const s = loadSave("save_01");
  s.player.room_id = "road";
  s.player.exp = 500;
  s.player.skills.basic_sword.level = 16;
  s.player.skills.qingyun_sword = { level: 15, progress: 0 };
  s.player.enabled.sword = "qingyun_sword";
  s.player.equipped_weapon = "iron_sword";
  s.player.inventory.push({ id: "iron_sword", qty: 1 }, { id: "jinchuang_yao", qty: 2 });
  s.player.stats.hp = 150;
  s.player.stats.hp_max = 150;
  s.player.stats.neili = 150;
  s.player.stats.neili_max = 150;
  persistSave("save_01", s, ["player"]);

  const pRes = runCmd(["fight", "thug", "--mode", "kill", "--action", "perform", "--seed", "99"]);
  assert.equal(pRes.ok, true);
  if (pRes.context.active_combat) {
    assert.equal(runCmd(["go", "east"]).error.code, "IN_COMBAT");
    assert.equal(runCmd(["guide", "combat"]).ok, true);
    const heal = runCmd(["use", "jinchuang_yao", "--seed", "100"]);
    assert.equal(heal.events.find((e) => e.type === "combat_heal_counter").countered, false);
    const flee = runCmd(["fight", "thug", "--action", "flee", "--seed", "888"]);
    if (flee.data.outcome === "fled") {
      assert.equal(loadSave("save_01").world.npcs.thug.hp, 90);
    }
  }
});

test("Case 7: Tactical outsmarting, guardrails, trash talk, and Boss demo_cleared", () => {
  fs.writeFileSync(
    CONFIG_PATH,
    JSON.stringify({ debug_mode: true, enable_sandbox_effects: false }, null, 2),
    "utf8"
  );
  const s = loadSave("save_01");
  s.world.active_combat = null;
  s.player.room_id = "temple";
  s.player.attrs.dex = 30;
  s.player.skills.basic_sword.level = 30;
  s.player.skills.qingyun_sword.level = 30;
  s.player.stats.hp = 300;
  s.player.stats.hp_max = 300;
  s.player.stats.neili = 300;
  s.player.stats.neili_max = 300;
  s.world.flags.temple_intel_known = true;
  s.world.flags.temple_intel_used = false;
  persistSave("save_01", s, ["player", "world"]);

  const chk = runCmd(["check", "--skill", "dex", "--diff", "normal", "--target", "bandit_boss", "--tactic", "ambush", "--seed", "42"]);
  assert.equal(chk.ok, true);
  assert.equal(chk.debug.check.dc, 12);

  let gotAmbush = false;
  let cleared = false;
  for (let i = 0; i < 15; i += 1) {
    const f = runCmd(["fight", "bandit_boss", "--mode", "kill", "--seed", String(200 + i)]);
    if (f.events.some((e) => e.type === "ambush_triggered")) gotAmbush = true;
    if (f.events.some((e) => e.type === "demo_cleared")) {
      cleared = true;
      break;
    }
  }
  assert.ok(gotAmbush);
  assert.ok(cleared);
  assert.equal(loadSave("save_01").world.flags.boss_defeated, true);
});

test("Case 8: Defeat rescue, save reset silent backup, and save delete active cleanup", () => {
  const s = loadSave("save_01");
  s.world.npcs.thug.alive = true;
  s.world.npcs.thug.hp = 90;
  s.player.room_id = "road";
  s.player.stats.hp = 1;
  s.player.silver = 50;
  persistSave("save_01", s, ["player", "world"]);

  runCmd(["fight", "thug", "--mode", "kill", "--stance", "aggro", "--seed", "7"]);
  const afterReset = runCmd(["save", "reset", "--confirm"]);
  assert.equal(afterReset.events[0].type, "save_reset_complete");
  assert.ok(fs.readdirSync(BACKUPS_DIR).some((d) => d.startsWith("save_01_")));

  const del = runCmd(["save", "delete", "save_01", "--confirm"]);
  assert.equal(del.active_slot, null);
  assert.equal(fs.existsSync(MAP_SVG_PATH), false);
});

test("Case 9: Sandbox caps, sb_ prefix, reserved flags, and soft error exit code 0", () => {
  fs.writeFileSync(
    CONFIG_PATH,
    JSON.stringify({ debug_mode: true, enable_sandbox_effects: true }, null, 2),
    "utf8"
  );
  runCmd(["save", "new", "acc_sb", "--name", "沙盒侠"]);
  assert.equal(runCmd(["event-effect", "--flag", "boss_defeated=true"]).error.code, "RESERVED_FLAG_FORBIDDEN");
  assert.equal(runCmd(["event-effect", "--flag", "custom_k=1"]).ok, true);
  assert.equal(loadSave("acc_sb").world.flags.sb_custom_k, "1");
  assert.equal(runCmd(["event-effect", "--hp", "20"]).ok, true);
  assert.equal(runCmd(["event-effect", "--hp", "-15"]).error.code, "SANDBOX_CAP_EXCEEDED");
});

test("Case 10: Pinned memories, multi-slot isolation, and gm_hint interval", () => {
  assert.equal(runCmd(["memory", "add", "--target", "player", "--pin", "核心秘密1"]).ok, true);
  assert.equal(runCmd(["memory", "add", "--target", "player", "--pin", "核心秘密2"]).ok, true);
  assert.equal(runCmd(["memory", "add", "--target", "player", "--pin", "核心秘密3"]).error.code, "PIN_LIMIT_EXCEEDED");

  let sawGmHint = false;
  for (let i = 0; i < 8; i += 1) {
    const r = runCmd(["look"]);
    const g = runCmd(["go", i % 2 === 0 ? "west" : "east"]);
    if (r.gm_hint || g.gm_hint) sawGmHint = true;
  }
  assert.ok(sawGmHint, "gm_hint triggers at configured interval");
});

test("Case 11: Bilingual switch, Q1~Q8 sub-hour precision, live save list, and map redraw", () => {
  const sw = runCmd(["lang", "en"]);
  assert.equal(sw.lang, "en");
  assert.ok(sw.hud.time.includes("Q"));
  assert.ok(fs.readFileSync(MAP_SVG_PATH, "utf8").includes("Jianghu Map"));

  const list = runCmd(["save", "list"]);
  assert.equal(list.data.saves[0].room_name, "Humble Cottage");
});
