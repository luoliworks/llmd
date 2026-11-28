import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TEST_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-s5-"));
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

test("NPC combat permissions, combat whitelist, and Master Lin daily spar", () => {
  runCmd(["save", "new", "t5_play", "--name", "剑客"]);
  runCmd(["go", "west"]); // alley

  // Non-combat NPC rejected
  const nonCombat = runCmd(["fight", "granny_zhang", "--mode", "kill"]);
  assert.equal(nonCombat.ok, false);
  assert.equal(nonCombat.error.code, "NON_COMBAT_NPC");

  // Master Lin forbids kill
  runCmd(["go", "west"]); // dojo
  const linKill = runCmd(["fight", "master_lin", "--mode", "kill"]);
  assert.equal(linKill.ok, false);
  assert.equal(linKill.error.code, "COMBAT_MODE_FORBIDDEN");

  // Start spar with Master Lin -> active_combat set, gm_hint forced
  const sparStart = runCmd(["fight", "master_lin", "--mode", "spar", "--seed", "1"]);
  assert.equal(sparStart.ok, true);
  assert.ok(sparStart.gm_hint !== null);

  if (sparStart.context.active_combat) {
    // Non-whitelisted command blocked
    const goBlocked = runCmd(["go", "north"]);
    assert.equal(goBlocked.ok, false);
    assert.equal(goBlocked.error.code, "IN_COMBAT");

    // Whitelisted commands allowed
    assert.equal(runCmd(["guide", "combat"]).ok, true);
    assert.equal(runCmd(["save", "list"]).ok, true);
    assert.equal(runCmd(["status"]).ok, true);

    // Mode switching forbidden
    const switchErr = runCmd(["fight", "master_lin", "--mode", "kill"]);
    assert.equal(switchErr.ok, false);
    assert.equal(switchErr.error.code, "COMBAT_MODE_FORBIDDEN");

    // Flee restores Master Lin to full HP
    const fleeRes = runCmd(["fight", "master_lin", "--action", "flee", "--seed", "777"]);
    assert.equal(fleeRes.ok, true);
    if (fleeRes.data.outcome === "fled") {
      const s = loadSave("t5_play");
      assert.equal(s.world.npcs.master_lin.hp, 260);
    }
  }
});

test("perform pause, mid-combat jinchuang_yao busy negation, thug mercy, rescue, and Boss demo_cleared", () => {
  // Prepare strong player for perform + thug mercy + boss victory
  const s = loadSave("t5_play");
  s.world.active_combat = null;
  s.player.room_id = "road";
  s.player.exp = 1250;
  s.player.stats.hp_max = 300;
  s.player.stats.hp = 200;
  s.player.stats.neili_max = 300;
  s.player.stats.neili = 300;
  s.player.stats.food = 100;
  s.player.stats.jingli = 80;
  s.player.equipped_weapon = "iron_sword";
  s.player.skills.basic_sword = { level: 16, progress: 0 };
  s.player.skills.qingyun_sword = { level: 15, progress: 0 };
  s.player.skills.basic_force = { level: 16, progress: 0 };
  s.player.skills.tuna_force = { level: 15, progress: 0 };
  s.player.skills.basic_dodge = { level: 16, progress: 0 };
  s.player.skills.caoshangfei_dodge = { level: 15, progress: 0 };
  s.player.enabled = { force: "tuna_force", sword: "qingyun_sword", dodge: "caoshangfei_dodge" };
  s.player.inventory.push({ id: "iron_sword", qty: 1 });
  s.player.inventory.push({ id: "jinchuang_yao", qty: 3 });
  persistSave("t5_play", s, ["player", "world"]);

  // Fight thug in kill mode with perform -> if not killed in 1 blow, npc_busy === 1 and heal negates counter
  const thugPerf = runCmd(["fight", "thug", "--mode", "kill", "--action", "perform", "--seed", "10"]);
  assert.equal(thugPerf.ok, true);
  if (thugPerf.context.active_combat) {
    assert.equal(thugPerf.context.active_combat.npc_busy, 1);
    const healRes = runCmd(["use", "jinchuang_yao", "--seed", "11"]);
    assert.equal(healRes.ok, true);
    const healEv = healRes.events.find((e) => e.type === "combat_heal_counter");
    assert.equal(healEv.countered, false);
    assert.equal(healEv.busy_consumed, true);
    assert.equal(healRes.context.active_combat.npc_busy, 0);
  }

  // Finish thug -> npc_beg_mercy
  let guard = 0;
  while (loadSave("t5_play").world.active_combat && guard < 10) {
    runCmd(["fight", "thug", "--seed", String(20 + guard)]);
    guard += 1;
  }
  const afterThug = loadSave("t5_play");
  assert.equal(afterThug.world.npcs.thug.alive, false);
  assert.ok(afterThug.world.npcs.thug.respawn_at_ke !== null);

  // Test player defeat rescue against bandit_boss
  afterThug.player.room_id = "temple";
  afterThug.player.stats.hp = 1;
  afterThug.player.silver = 100;
  const expBeforeDefeat = afterThug.player.exp;
  persistSave("t5_play", afterThug, ["player", "world"]);

  const defeatRes = runCmd(["fight", "bandit_boss", "--mode", "kill", "--stance", "aggro", "--seed", "5"]);
  assert.equal(defeatRes.ok, true);
  if (defeatRes.events.some((e) => e.type === "player_defeated_rescued")) {
    const rescued = loadSave("t5_play");
    assert.equal(rescued.player.room_id, "home");
    assert.equal(rescued.player.silver, 70);
    assert.equal(rescued.player.exp, expBeforeDefeat);
    assert.equal(rescued.world.npcs.bandit_boss.hp, 240);
  }

  // Now defeat bandit_boss cleanly
  const sBoss = loadSave("t5_play");
  sBoss.player.room_id = "temple";
  sBoss.player.stats.hp = 300;
  sBoss.player.stats.neili = 300;
  sBoss.player.skills.basic_sword.level = 30;
  sBoss.player.skills.qingyun_sword.level = 30;
  sBoss.player.jiali = 20;
  persistSave("t5_play", sBoss, ["player", "world"]);

  let clearedEvent = null;
  for (let i = 0; i < 15; i += 1) {
    const res = runCmd(["fight", "bandit_boss", "--mode", "kill", "--seed", String(100 + i)]);
    clearedEvent = res.events.find((e) => e.type === "demo_cleared");
    if (clearedEvent || !res.context.active_combat) break;
  }
  assert.ok(clearedEvent, "demo_cleared event emitted upon defeating bandit_boss");
  assert.equal(loadSave("t5_play").world.flags.boss_defeated, true);
});
