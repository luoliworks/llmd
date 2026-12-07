import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TEST_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-s6-"));
const TEST_LLMD_DIR = path.join(TEST_TMP, ".llmd");
const TEST_IMAGE_DIR = path.join(TEST_TMP, "image");
fs.mkdirSync(TEST_LLMD_DIR, { recursive: true });
const CONFIG_PATH = path.join(TEST_LLMD_DIR, "config.json");
fs.writeFileSync(CONFIG_PATH, JSON.stringify({ debug_mode: true }, null, 2), "utf8");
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

test("Instructor Lin daily spar reward triggers on spar loss too", () => {
  runCmd(["save", "new", "t6_play", "--name", "无忌"]);
  runCmd(["go", "west"]); // alley
  runCmd(["go", "west"]); // dojo

  // Make player weak enough to lose spar quickly
  const s = loadSave("t6_play");
  s.player.stats.hp = 12;
  persistSave("t6_play", s, ["player"]);

  let sparEnd = null;
  for (let i = 0; i < 6; i += 1) {
    const res = runCmd(["fight", "master_lin", "--mode", "spar", "--seed", String(10 + i)]);
    sparEnd = res.events.find((e) => e.type === "combat_spar_end");
    if (sparEnd) break;
  }
  assert.ok(sparEnd, "spar ended");
  assert.ok(sparEnd.rewards && sparEnd.rewards.exp === 25 && sparEnd.rewards.potential === 35);
  assert.equal(loadSave("t6_play").world.npcs.master_lin.daily_spar_done, true);
});

test("check: formulas, tactical guardrails, temple_intel DC -2, expiry, handoff, and mid-combat check", () => {
  // Non-kill NPC rejected for tactical check
  const nonKill = runCmd(["check", "--skill", "dex", "--diff", "normal", "--target", "master_lin", "--tactic", "ambush"]);
  assert.equal(nonKill.ok, false);
  assert.equal(nonKill.error.code, "COMBAT_MODE_FORBIDDEN");

  // Disable enable_sandbox_effects -> tactical Boss outsmarting MUST STILL WORK
  fs.writeFileSync(
    CONFIG_PATH,
    JSON.stringify({ debug_mode: true, enable_sandbox_effects: false }, null, 2),
    "utf8"
  );

  // Move to temple with temple_intel_known = true and high dex for guaranteed success
  const s = loadSave("t6_play");
  s.player.room_id = "temple";
  s.player.attrs.dex = 30; // +10 mod
  s.player.stats.hp = 200;
  s.player.stats.hp_max = 200;
  s.player.stats.jingli = 80;
  s.world.flags.temple_intel_known = true;
  s.world.flags.temple_intel_used = false;
  persistSave("t6_play", s, ["player", "world"]);

  // Passing easy is forced up to min DC 14, then -2 from temple_intel_known -> DC 12
  const chk = runCmd(["check", "--skill", "dex", "--diff", "easy", "--target", "bandit_boss", "--tactic", "ambush", "--seed", "42"]);
  assert.equal(chk.ok, true);
  assert.equal(chk.debug.check.dc, 12);
  assert.equal(chk.data.intel_bonus_applied, true);
  assert.equal(loadSave("t6_play").world.flags.temple_intel_used, true);
  assert.equal(loadSave("t6_play").world.npcs.bandit_boss.alerted, true);

  // Second tactical check same day -> TARGET_ALREADY_ALERTED
  const dupChk = runCmd(["check", "--skill", "dex", "--diff", "normal", "--target", "bandit_boss", "--tactic", "impaired"]);
  assert.equal(dupChk.ok, false);
  assert.equal(dupChk.error.code, "TARGET_ALREADY_ALERTED");

  // Leaving room expires pre-combat debuff
  const leave = runCmd(["go", "north"]); // west_street
  assert.ok(leave.events.some((e) => e.type === "debuff_expired"));
  assert.equal(runCmd(["go", "west"]).ok, true); // road

  // Test handoff to active_combat + ambush_triggered on thug
  const s2 = loadSave("t6_play");
  s2.world.npcs.thug.alerted = false;
  persistSave("t6_play", s2, ["world"]);

  // Find a seed that succeeds (dex +10 vs DC 14 needs roll >= 4)
  const thugChk = runCmd(["check", "--skill", "dex", "--diff", "normal", "--target", "thug", "--tactic", "ambush", "--seed", "42"]);
  assert.equal(thugChk.ok, true);
  assert.ok(thugChk.events.some((e) => e.type === "debuff_applied"));

  const fightAmbush = runCmd(["fight", "thug", "--mode", "kill", "--seed", "43"]);
  assert.equal(fightAmbush.ok, true);
  assert.ok(fightAmbush.events.some((e) => e.type === "ambush_triggered"));

  // Mid-combat ambush forbidden
  if (fightAmbush.context.active_combat) {
    const midAmbush = runCmd(["check", "--skill", "dex", "--diff", "normal", "--target", "thug", "--tactic", "ambush"]);
    assert.equal(midAmbush.ok, false);
    assert.equal(midAmbush.error.code, "INVALID_ARGS");

    // Mid-combat impaired allowed once alerted=false (simulating fresh fight)
    const sMid = loadSave("t6_play");
    sMid.world.npcs.thug.alerted = false;
    persistSave("t6_play", sMid, ["world"]);
    const midImp = runCmd(["check", "--skill", "dex", "--diff", "normal", "--target", "thug", "--tactic", "impaired", "--seed", "42"]);
    assert.equal(midImp.ok, true);
  }
});

test("event-effect: FEATURE_DISABLED, cumulative abs caps, per-NPC affinity cap, and reserved flags", () => {
  // Currently enable_sandbox_effects is false
  const s = loadSave("t6_play");
  s.world.active_combat = null;
  persistSave("t6_play", s, ["world"]);

  const disabled = runCmd(["event-effect", "--silver", "5"]);
  assert.equal(disabled.ok, false);
  assert.equal(disabled.error.code, "FEATURE_DISABLED");

  // Re-enable enable_sandbox_effects
  fs.writeFileSync(
    CONFIG_PATH,
    JSON.stringify({ debug_mode: true, enable_sandbox_effects: true }, null, 2),
    "utf8"
  );

  // Reserved flag rejected
  for (const resKey of ["boss_defeated=true", "temple_intel_known=true", "quest_foo=1"]) {
    const r = runCmd(["event-effect", "--flag", resKey]);
    assert.equal(r.ok, false);
    assert.equal(r.error.code, "RESERVED_FLAG_FORBIDDEN");
  }

  // Custom flag gets sb_ prefix
  const flagRes = runCmd(["event-effect", "--flag", "helped_beggar=true"]);
  assert.equal(flagRes.ok, true);
  assert.equal(loadSave("t6_play").world.flags.sb_helped_beggar, true);

  // Cumulative absolute HP cap (max_hp_change = 30): +20 then -15 = 35 > 30 -> rejected
  assert.equal(runCmd(["event-effect", "--hp", "20"]).ok, true);
  const hpCap = runCmd(["event-effect", "--hp", "-15"]);
  assert.equal(hpCap.ok, false);
  assert.equal(hpCap.error.code, "SANDBOX_CAP_EXCEEDED");

  // Per-NPC asymmetric affinity cap (max_affinity_gain = 8, max_affinity_loss = 15)
  assert.equal(runCmd(["event-effect", "--affinity", "xiaoer:8"]).ok, true);
  assert.equal(runCmd(["event-effect", "--affinity", "granny_zhang:8"]).ok, true);
  const affGainCap = runCmd(["event-effect", "--affinity", "xiaoer:1"]);
  assert.equal(affGainCap.ok, false);
  assert.equal(affGainCap.error.code, "SANDBOX_CAP_EXCEEDED");

  assert.equal(runCmd(["event-effect", "--affinity", "xiaoer:-15"]).ok, true);
  const affLossCap = runCmd(["event-effect", "--affinity", "xiaoer:-1"]);
  assert.equal(affLossCap.ok, false);
  assert.equal(affLossCap.error.code, "SANDBOX_CAP_EXCEEDED");
});

test("memory add: --pin limit, FIFO eviction preserving pinned, and --stdin UTF-8", () => {
  // Add 2 pinned memories with --stdin special chars
  const p1 = runCmd(["memory", "add", "--target", "npc:xiaoer", "--pin", "--stdin"], {
    input: '外号"百晓生" % & | ^ !',
  });
  assert.equal(p1.ok, true);
  assert.equal(p1.data.entry.pinned, true);

  const p2 = runCmd(["memory", "add", "--target", "npc:xiaoer", "--pin", "曾救过他一命"]);
  assert.equal(p2.ok, true);

  // 3rd pin rejected
  const p3 = runCmd(["memory", "add", "--target", "npc:xiaoer", "--pin", "第三条置顶"]);
  assert.equal(p3.ok, false);
  assert.equal(p3.error.code, "PIN_LIMIT_EXCEEDED");

  // Add 8 regular memories -> oldest 2 regular evicted, 2 pinned remain intact
  for (let i = 1; i <= 8; i += 1) {
    assert.equal(runCmd(["memory", "add", "--target", "npc:xiaoer", `普通纪事_${i}`]).ok, true);
  }
  const mems = loadSave("t6_play").memories["npc:xiaoer"];
  const pinned = mems.filter((m) => m.pinned);
  const regular = mems.filter((m) => !m.pinned);
  assert.equal(pinned.length, 2);
  assert.equal(regular.length, 6);
  assert.equal(regular[0].text, "普通纪事_3");
  assert.equal(pinned[0].text, '外号"百晓生" % & | ^ !');
});
