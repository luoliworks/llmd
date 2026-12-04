import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT_DIR = path.resolve(import.meta.dirname, "..");
const ENTRY = path.join(ROOT_DIR, "src", "index.js");

function makeTempEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-affinity-"));
  const llmdDir = path.join(dir, ".llmd");
  const imgDir = path.join(dir, "image");
  fs.mkdirSync(llmdDir, { recursive: true });
  fs.mkdirSync(imgDir, { recursive: true });
  fs.writeFileSync(
    path.join(llmdDir, "config.json"),
    JSON.stringify({ debug_mode: true, gm_hint_interval: 0 }, null, 2),
    "utf8"
  );
  return {
    dir,
    env: {
      ...process.env,
      LLMD_LLMD_DIR: llmdDir,
      LLMD_IMAGE_DIR: imgDir,
    },
  };
}

function runCli(args, env) {
  const out = execFileSync(process.execPath, [ENTRY, ...args], {
    cwd: ROOT_DIR,
    env,
    encoding: "utf8",
  });
  return JSON.parse(out.trim());
}

test("Conversational affinity: positive/negative deltas, ambient NPCs, validation, daily +/-6 cap & Zi Q1 reset", () => {
  const { dir, env } = makeTempEnv();
  try {
    assert.equal(runCli(["save", "new", "aff1", "--name", "林风"], env).ok, true);
    assert.equal(runCli(["go", "west"], env).ok, true); // alley (granny_zhang)

    // Invalid --affinity rejected with INVALID_ARGS
    const bad1 = runCli(["talk", "granny_zhang", "--affinity", "4"], env);
    assert.equal(bad1.ok, false);
    assert.equal(bad1.error.code, "INVALID_ARGS");

    const bad2 = runCli(["talk", "granny_zhang", "--affinity", "abc"], env);
    assert.equal(bad2.ok, false);
    assert.equal(bad2.error.code, "INVALID_ARGS");

    // Positive +3, then -2, then +3 -> daily cap is 6, so 3rd call clamps to +1
    const t1 = runCli(["talk", "granny_zhang", "--affinity", "3"], env);
    assert.equal(t1.ok, true);
    assert.equal(t1.data.affinity, 3);
    assert.equal(t1.data.affinity_delta, 3);
    assert.equal(t1.data.affinity_tier, "neutral");
    assert.equal(t1.data.affinity_capped, false);
    assert.ok(t1.data.affinity_hint);
    assert.ok(t1.events.some((e) => e.type === "affinity_changed" && e.delta === 3));

    const t2 = runCli(["talk", "granny_zhang", "--affinity", "-2"], env);
    assert.equal(t2.ok, true);
    assert.equal(t2.data.affinity, 1);
    assert.equal(t2.data.affinity_delta, -2);
    assert.equal(t2.data.affinity_capped, false);

    const t3 = runCli(["talk", "granny_zhang", "--affinity", "3"], env);
    assert.equal(t3.ok, true);
    assert.equal(t3.data.affinity, 2);
    assert.equal(t3.data.affinity_delta, 1);
    assert.equal(t3.data.affinity_capped, true);

    // Further talk today yields 0 delta
    const t4 = runCli(["talk", "granny_zhang", "--affinity", "2"], env);
    assert.equal(t4.ok, true);
    assert.equal(t4.data.affinity, 2);
    assert.equal(t4.data.affinity_delta, 0);
    assert.equal(t4.data.affinity_capped, true);
    assert.equal(t4.data.affinity_hint, null);

    // context.npcs and look expose affinity + affinity_tier
    assert.equal(t4.context.npcs[0].affinity, 2);
    assert.equal(t4.context.npcs[0].affinity_tier, "neutral");
    const lk = runCli(["look", "granny_zhang"], env);
    assert.equal(lk.data.affinity, 2);
    assert.equal(lk.data.affinity_tier, "neutral");
    assert.equal(lk.data.affinity_tier_label, "陌路");

    // Advance across Zi Q1 (total_ke starts at 33 -> advance world.time.total_ke to 96)
    const worldPath = path.join(dir, ".llmd", "saves", "aff1", "world.json");
    const worldData = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    worldData.time.total_ke = 95;
    fs.writeFileSync(worldPath, JSON.stringify(worldData, null, 2), "utf8");
    assert.equal(runCli(["go", "east"], env).ok, true); // total_ke -> 96 (Zi Q1 rollover!)
    assert.equal(runCli(["go", "west"], env).ok, true); // alley
    const tNextDay = runCli(["talk", "granny_zhang", "--affinity", "3"], env);
    assert.equal(tNextDay.ok, true);
    assert.equal(tNextDay.data.affinity, 5);
    assert.equal(tNextDay.data.affinity_delta, 3);
    assert.equal(tNextDay.data.affinity_capped, false);
    assert.equal(tNextDay.data.affinity_tier, "cordial");

    // Ambient NPC affinity also works
    const savePath = path.join(dir, ".llmd", "saves", "aff1", "player.json");
    const playerData = JSON.parse(fs.readFileSync(savePath, "utf8"));
    playerData.room_id = "ca_square";
    fs.writeFileSync(savePath, JSON.stringify(playerData, null, 2), "utf8");
    const ambTalk = runCli(["talk", "ca_storyteller", "--affinity", "-2"], env);
    assert.equal(ambTalk.ok, true);
    assert.equal(ambTalk.data.affinity, -2);
    assert.equal(ambTalk.data.affinity_tier, "neutral");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Negative affinity mechanics: -20 mentor teach_refused & merchant +25% surcharge, -40 trade refused & recovery, 11-tier boundaries", () => {
  const { dir, env } = makeTempEnv();
  try {
    assert.equal(runCli(["save", "new", "aff2", "--name", "韩霜"], env).ok, true);

    // Set master_lin to -20 (resentful) and shopkeeper to -20 (resentful) directly in world.json
    const worldPath = path.join(dir, ".llmd", "saves", "aff2", "world.json");
    const world = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    world.npcs.master_lin.affinity = -20;
    world.npcs.shopkeeper.affinity = -20;
    fs.writeFileSync(worldPath, JSON.stringify(world, null, 2), "utf8");

    // Navigate home -> alley -> dojo
    assert.equal(runCli(["go", "west"], env).ok, true);
    assert.equal(runCli(["go", "west"], env).ok, true);

    // Mentor refuses to teach at <= -20
    const refusedTeach = runCli(["talk", "master_lin"], env);
    assert.equal(refusedTeach.ok, true);
    assert.equal(refusedTeach.data.affinity_tier, "resentful");
    assert.equal(refusedTeach.data.teach_refused, true);
    assert.deepEqual(refusedTeach.data.learned_skills, []);

    // Apologize (+2) -> -18 (wary), now mentor teaches
    const mendTeach = runCli(["talk", "master_lin", "--affinity", "2"], env);
    assert.equal(mendTeach.ok, true);
    assert.equal(mendTeach.data.affinity, -18);
    assert.equal(mendTeach.data.affinity_tier, "wary");
    assert.equal(mendTeach.data.learned_skills.length, 3);

    // Go to pharmacy (north -> east) and check +25% surcharge at -20 (jinchuang_yao 5 -> ceil(6.25) = 7)
    assert.equal(runCli(["go", "north"], env).ok, true);
    assert.equal(runCli(["go", "east"], env).ok, true);
    const listResentful = runCli(["trade", "list"], env);
    assert.equal(listResentful.ok, true);
    assert.equal(listResentful.data.affinity_tier, "resentful");
    assert.equal(listResentful.data.refused, false);
    assert.equal(listResentful.data.catalog[0].buy_price, 7);
    assert.equal(listResentful.data.catalog[0].surcharged, true);

    // Drop shopkeeper to -40 (hostile) -> trade buy/sell rejected with AFFINITY_TOO_LOW
    const world2 = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    world2.npcs.shopkeeper.affinity = -40;
    fs.writeFileSync(worldPath, JSON.stringify(world2, null, 2), "utf8");

    const listHostile = runCli(["trade", "list"], env);
    assert.equal(listHostile.data.affinity_tier, "hostile");
    assert.equal(listHostile.data.refused, true);

    const buyBlocked = runCli(["trade", "buy", "jinchuang_yao", "1"], env);
    assert.equal(buyBlocked.ok, false);
    assert.equal(buyBlocked.error.code, "AFFINITY_TOO_LOW");

    // Mend relation with talk --affinity 2 -> -38 (resentful), trade works again
    const mendShop = runCli(["talk", "shopkeeper", "--affinity", "2"], env);
    assert.equal(mendShop.ok, true);
    assert.equal(mendShop.data.affinity, -38);
    assert.equal(mendShop.data.affinity_tier, "resentful");
    const buyOk = runCli(["trade", "buy", "jinchuang_yao", "1"], env);
    assert.equal(buyOk.ok, true);
    assert.equal(buyOk.data.unit_price, 7);

    // Verify 11-tier boundaries including 70..89 (confidant), 90..100 (sworn), -89..-70 (nemesis), -100..-90 (blood_feud)
    const boundaryExpectations = [
      [-90, "blood_feud"],
      [-70, "nemesis"],
      [-40, "hostile"],
      [-20, "resentful"],
      [-5, "wary"],
      [0, "neutral"],
      [5, "cordial"],
      [20, "friendly"],
      [40, "trusted"],
      [70, "confidant"],
      [90, "sworn"],
    ];
    for (const [val, expectedTier] of boundaryExpectations) {
      const w = JSON.parse(fs.readFileSync(worldPath, "utf8"));
      w.npcs.shopkeeper.affinity = val;
      fs.writeFileSync(worldPath, JSON.stringify(w, null, 2), "utf8");
      const res = runCli(["look", "shopkeeper"], env);
      assert.equal(res.data.affinity_tier, expectedTier, `affinity ${val} -> ${expectedTier}`);
    }

    // Clamping at [-100, +100]
    const world3 = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    world3.npcs.shopkeeper.affinity = -99;
    fs.writeFileSync(worldPath, JSON.stringify(world3, null, 2), "utf8");
    const clampLow = runCli(["talk", "shopkeeper", "--affinity", "-3"], env);
    assert.equal(clampLow.ok, true);
    assert.equal(clampLow.data.affinity, -100);
    assert.equal(clampLow.data.affinity_delta, -1);
    assert.equal(clampLow.data.affinity_tier, "blood_feud");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
