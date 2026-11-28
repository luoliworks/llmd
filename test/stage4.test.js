import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TEST_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-s4-"));
const TEST_LLMD_DIR = path.join(TEST_TMP, ".llmd");
const TEST_IMAGE_DIR = path.join(TEST_TMP, "image");
fs.mkdirSync(TEST_LLMD_DIR, { recursive: true });
fs.writeFileSync(
  path.join(TEST_LLMD_DIR, "config.json"),
  JSON.stringify({ debug_mode: true }, null, 2),
  "utf8"
);
process.env.LLMD_LLMD_DIR = TEST_LLMD_DIR;
process.env.LLMD_IMAGE_DIR = TEST_IMAGE_DIR;

const { GAME_PLAY_DIR } = await import("../src/paths.js");
const { loadConfig } = await import("../src/config.js");
const { loadWorldData } = await import("../src/data.js");
const { handleTrain } = await import("../src/commands/cultivation.js");
const { loadSave, persistSave } = await import("../src/storage.js");

const LLMD_CMD = path.join(GAME_PLAY_DIR, "llmd.cmd");
const TEST_ENV = {
  ...process.env,
  LLMD_LLMD_DIR: TEST_LLMD_DIR,
  LLMD_IMAGE_DIR: TEST_IMAGE_DIR,
};

function runCmd(args) {
  const res = spawnSync("cmd.exe", ["/c", LLMD_CMD, ...args], {
    cwd: GAME_PLAY_DIR,
    encoding: "utf8",
    env: TEST_ENV,
  });
  assert.equal(res.status, 0, `expected exit 0 for ${args.join(" ")}, stderr: ${res.stderr}`);
  return JSON.parse(res.stdout.trim());
}

after(() => {
  fs.rmSync(TEST_TMP, { recursive: true, force: true });
});

test("enable, jiali clamping, and exert recover requirements", () => {
  runCmd(["save", "new", "t4_play", "--name", "练武人"]);
  // Go to dojo and learn special skills
  runCmd(["go", "west"]); // alley
  runCmd(["go", "west"]); // dojo
  runCmd(["talk", "master_lin"]);

  // exert recover fails without tuna_force enabled
  const exertFail = runCmd(["exert", "recover"]);
  assert.equal(exertFail.ok, false);
  assert.equal(exertFail.error.code, "SKILL_REQUIREMENT_UNMET");

  // Enable tuna_force -> effective force = floor(5/2) + 1 = 3
  const enForce = runCmd(["enable", "force", "tuna_force"]);
  assert.equal(enForce.ok, true);
  assert.equal(enForce.data.effective_level, 3);

  // jiali above 3 fails
  const jialiTooHigh = runCmd(["jiali", "4"]);
  assert.equal(jialiTooHigh.ok, false);
  assert.equal(jialiTooHigh.error.code, "SKILL_REQUIREMENT_UNMET");

  // Set jiali 3, then clear force -> effective drops to 2, jiali clamps to 2
  const jialiOk = runCmd(["jiali", "3"]);
  assert.equal(jialiOk.ok, true);
  assert.equal(jialiOk.data.jiali, 3);

  const clearForce = runCmd(["enable", "force", "none"]);
  assert.equal(clearForce.ok, true);
  assert.equal(clearForce.data.effective_level, 2);
  assert.equal(clearForce.data.jiali, 2);

  // Re-enable tuna_force, hurt HP to 50, test exert recover
  runCmd(["enable", "force", "tuna_force"]);
  const s = loadSave("t4_play");
  s.player.stats.hp = 50;
  s.player.stats.neili = 20;
  persistSave("t4_play", s, ["player"]);

  const exertOk = runCmd(["exert", "recover"]);
  assert.equal(exertOk.ok, true);
  assert.equal(exertOk.data.hp_gained, 35);
  assert.equal(exertOk.hud.hp, "85/100");
  assert.equal(exertOk.hud.neili, "5/30");
});

test("rest: forbidden in alley, free nap requires food >= 10 with natural recovery, inn full restore", () => {
  // Go to alley -> rest forbidden
  runCmd(["go", "east"]); // alley
  const restAlley = runCmd(["rest"]);
  assert.equal(restAlley.ok, false);
  assert.equal(restAlley.error.code, "ACTION_FORBIDDEN_IN_ROOM");

  // Go to home, set food=5 -> free nap rejected
  runCmd(["go", "east"]); // home
  const sLow = loadSave("t4_play");
  sLow.player.stats.food = 5;
  sLow.player.stats.hp = 50;
  sLow.player.stats.neili = 10;
  sLow.player.stats.jingli = 40;
  persistSave("t4_play", sLow, ["player"]);

  const napLow = runCmd(["rest"]);
  assert.equal(napLow.ok, false);
  assert.equal(napLow.error.code, "INSUFFICIENT_RESOURCE");

  // Set food=20 -> free nap heals 30% HP (+30 -> 80), -10 food, +10 jingli, +6 neili
  const sOk = loadSave("t4_play");
  sOk.player.stats.food = 20;
  persistSave("t4_play", sOk, ["player"]);

  const napOk = runCmd(["rest"]);
  assert.equal(napOk.ok, true);
  assert.equal(napOk.data.rest_type, "free_nap");
  assert.equal(napOk.hud.food, 10);
  assert.equal(napOk.hud.hp, "80/100");
  assert.equal(napOk.hud.jingli, "50/80");
  assert.equal(napOk.hud.neili, "16/30");

  // Go to inn -> pay 3 silver for 100% restore
  runCmd(["go", "west"]); // alley
  runCmd(["go", "north"]); // pharmacy
  runCmd(["go", "west"]); // square
  runCmd(["go", "north"]); // inn
  const silverBefore = loadSave("t4_play").player.silver;
  const innRest = runCmd(["rest"]);
  assert.equal(innRest.ok, true);
  assert.equal(innRest.data.rest_type, "inn");
  assert.equal(innRest.hud.silver, silverBefore - 3);
  assert.equal(innRest.hud.hp, "100/100");
  assert.equal(innRest.hud.neili, "30/30");
  assert.equal(innRest.hud.jingli, "80/80");
  assert.equal(innRest.hud.food, 100);
});

test("train meditate: cap growth, hp_max co-increase, refill when cap full, and mid-session interrupt", () => {
  // Forbidden in square
  runCmd(["go", "south"]); // square
  const trainSq = runCmd(["train", "meditate"]);
  assert.equal(trainSq.ok, false);
  assert.equal(trainSq.error.code, "ACTION_FORBIDDEN_IN_ROOM");

  // Return to home, set tuna_force enabled -> max_neili_cap = 3*10 = 30 initially; raise basic_force to 10 -> cap = 60
  runCmd(["go", "south"]); // dojo
  runCmd(["go", "east"]); // alley
  runCmd(["go", "east"]); // home
  const s = loadSave("t4_play");
  s.player.skills.basic_force.level = 10; // eff = 5 + 1 = 6 -> cap = 60
  s.player.stats.neili_max = 30;
  s.player.stats.neili = 5;
  s.player.stats.hp_max = 100;
  s.player.stats.hp = 90;
  s.player.stats.food = 100;
  s.player.stats.jingli = 80;
  persistSave("t4_play", s, ["player"]);

  // Meditate 2 shichen: each +10 neili_max -> 50 neili_max, hp_max 100->110, hp 90->100, neili refilled to 50
  const med1 = runCmd(["train", "meditate", "--shichen", "2", "--seed", "100"]);
  assert.equal(med1.ok, true);
  assert.equal(med1.data.completed_shichen, 2);
  assert.equal(med1.data.neili_max_gain, 20);
  assert.equal(med1.data.hp_max_gain, 10);
  assert.equal(med1.hud.neili, "50/50");
  assert.equal(med1.hud.hp, "100/110");

  // Reach cap 60, then drain current neili to 10 -> meditation MUST still work to refill neili
  runCmd(["train", "meditate", "--shichen", "1", "--seed", "101"]);
  const sCap = loadSave("t4_play");
  assert.equal(sCap.player.stats.neili_max, 60);
  sCap.player.stats.neili = 10;
  sCap.player.stats.food = 100;
  sCap.player.stats.jingli = 80;
  persistSave("t4_play", sCap, ["player"]);

  const refillMed = runCmd(["train", "meditate", "--shichen", "1", "--seed", "102"]);
  assert.equal(refillMed.ok, true);
  assert.equal(refillMed.hud.neili, "60/60");

  // Now both neili and neili_max are full -> rejected
  const fullMed = runCmd(["train", "meditate", "--shichen", "1", "--seed", "103"]);
  assert.equal(fullMed.ok, false);
  assert.equal(fullMed.error.code, "SKILL_REQUIREMENT_UNMET");

  // Mid-session interrupt on low food
  const sInt = loadSave("t4_play");
  sInt.player.stats.neili = 10;
  sInt.player.stats.food = 20; // enough for 1 shichen (15), not 2
  sInt.player.stats.jingli = 80;
  persistSave("t4_play", sInt, ["player"]);

  const intRes = runCmd(["train", "meditate", "--shichen", "3", "--seed", "104"]);
  assert.equal(intRes.ok, true);
  assert.equal(intRes.data.completed_shichen, 1);
  assert.ok(intRes.events.some((e) => e.type === "train_interrupt"));
});

test("train practice: potential formula, progress preservation, and qi_deviation", () => {
  const s = loadSave("t4_play");
  s.player.exp = 0; // max_level = 5
  s.player.skills.basic_sword = { level: 3, progress: 0 };
  s.player.skills.qingyun_sword = { level: 1, progress: 0 };
  s.player.potential = 5; // enough for level 4 (floor(4*10/20)=2) + level 5 (floor(5*10/20)=2) + 1 progress? wait: at level 5 cap stops!
  // Let's test progress preservation on potential exhaustion:
  s.player.exp = 50; // max_level = 10
  s.player.potential = 6; // level 4 costs 2, level 5 costs 2 -> 2 leftover progress toward level 6 (costs 3)
  s.player.stats.food = 100;
  s.player.stats.jingli = 80;
  persistSave("t4_play", s, ["player"]);

  const prac = runCmd(["train", "practice", "--skill", "basic_sword", "--shichen", "2", "--seed", "105"]);
  assert.equal(prac.ok, true);
  assert.equal(prac.data.level, 5);
  assert.equal(prac.data.progress, 2);
  assert.equal(prac.data.potential_spent, 6);
  assert.ok(prac.events.some((e) => e.type === "train_interrupt" && e.reason === "out_of_potential"));

  // Direct unit test for 2% qi_deviation using stubbed rng
  const worldData = loadWorldData();
  const config = loadConfig();
  const saveObj = loadSave("t4_play");
  saveObj.player.stats.food = 100;
  saveObj.player.stats.jingli = 80;
  saveObj.player.stats.hp = 60;
  saveObj.player.stats.neili = 40;
  saveObj.player.potential = 50;
  const stubRng = { next: () => 0.01 }; // < 0.02 triggers qi_deviation

  const qdRes = handleTrain({
    args: ["practice"],
    flags: { skill: "basic_sword", shichen: "1" },
    save: saveObj,
    worldData,
    config,
    rng: stubRng,
    activeSlot: "t4_play",
  });
  assert.equal(qdRes.ok, true);
  assert.ok(qdRes.events.some((e) => e.type === "qi_deviation"));
  assert.equal(saveObj.player.stats.hp, 45);
  assert.equal(saveObj.player.stats.neili, 21); // 40 + 3 natural recovery = 43 -> floor(43 / 2) = 21
});
