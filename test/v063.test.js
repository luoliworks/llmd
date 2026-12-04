import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const TMP_BASE = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-v063-"));
const TEST_LLMD_DIR = path.join(TMP_BASE, ".llmd");
const TEST_IMAGE_DIR = path.join(TMP_BASE, "image");
process.env.LLMD_LLMD_DIR = TEST_LLMD_DIR;
process.env.LLMD_IMAGE_DIR = TEST_IMAGE_DIR;

const { getActiveAttackProfile } = await import("../src/combat.js");
const { loadWorldData } = await import("../src/data.js");
const { ROOT_DIR } = await import("../src/paths.js");

function runCmd(args) {
  const res = spawnSync(process.execPath, [path.join(ROOT_DIR, "src", "index.js"), ...args], {
    cwd: ROOT_DIR,
    encoding: "utf8",
    env: {
      ...process.env,
      LLMD_LLMD_DIR: TEST_LLMD_DIR,
      LLMD_IMAGE_DIR: TEST_IMAGE_DIR,
    },
  });
  assert.equal(res.status, 0, `exit code 0 for ${args.join(" ")}, stderr=${res.stderr}`);
  return JSON.parse(res.stdout.trim());
}

function readSlotJson(slot, moduleName) {
  return JSON.parse(fs.readFileSync(path.join(TEST_LLMD_DIR, "saves", slot, `${moduleName}.json`), "utf8"));
}

function writeSlotJson(slot, moduleName, data) {
  fs.writeFileSync(
    path.join(TEST_LLMD_DIR, "saves", slot, `${moduleName}.json`),
    `${JSON.stringify(data, null, 2)}\n`,
    "utf8"
  );
}

test.beforeEach(() => {
  fs.rmSync(TEST_LLMD_DIR, { recursive: true, force: true });
  fs.rmSync(TEST_IMAGE_DIR, { recursive: true, force: true });
});

test("T20: basic_magic, spark_bolt INT-scaling, oak_staff, arcane_flare perform, and dynamic weapon ATK", () => {
  const worldData = loadWorldData();
  assert.equal(worldData.skills.length, 14);
  assert.equal(worldData.skillsById.basic_magic.tradition, "western");
  assert.equal(worldData.skillsById.spark_bolt.scaling_attr, "int");

  assert.equal(runCmd(["save", "new", "t20", "--name", "星火法师", "--attrs", "12,28,20,20"]).ok, true);
  const p = readSlotJson("t20", "player");
  p.skills.basic_magic = { level: 24, progress: 0 };
  p.skills.spark_bolt = { level: 20, progress: 0 };
  p.inventory.push({ id: "oak_staff", qty: 1 }, { id: "steel_sword", qty: 1 }, { id: "knight_greatsword", qty: 1 });
  p.stats.neili = 200;
  p.stats.neili_max = 200;
  writeSlotJson("t20", "player", p);

  assert.equal(runCmd(["enable", "magic", "spark_bolt"]).ok, true);
  assert.equal(runCmd(["use", "oak_staff"]).ok, true);

  const st = runCmd(["status"]);
  assert.equal(st.data.effective_levels.magic, 32);

  // Verify dynamic weapon ATK for staff, steel_sword, knight_greatsword
  const pStaff = readSlotJson("t20", "player");
  assert.equal(getActiveAttackProfile(pStaff, worldData).weaponAtk, 18);
  assert.equal(getActiveAttackProfile(pStaff, worldData).atkSlot, "magic");
  pStaff.equipped_weapon = "steel_sword";
  assert.equal(getActiveAttackProfile(pStaff, worldData).weaponAtk, 22);
  pStaff.equipped_weapon = "knight_greatsword";
  assert.equal(getActiveAttackProfile(pStaff, worldData).weaponAtk, 28);

  // Combat perform arcane_flare with oak_staff
  const pC = readSlotJson("t20", "player");
  pC.room_id = "road";
  writeSlotJson("t20", "player", pC);
  const f = runCmd(["fight", "thug", "--mode", "spar", "--action", "perform"]);
  assert.equal(f.ok, true);
  const seg = f.events.find((e) => e.type === "combat_segment");
  assert.equal(seg.exchanges[0].action, "perform");
});

test("T21: East-West hybrid builds (knight_aura exert + crusader_blade perform + magic/wuxia mix)", () => {
  assert.equal(runCmd(["save", "new", "t21", "--name", "魔武双修"]).ok, true);
  const p = readSlotJson("t21", "player");
  p.skills.basic_force.level = 30;
  p.skills.basic_sword.level = 30;
  p.skills.basic_dodge.level = 30;
  p.skills.basic_magic = { level: 30, progress: 0 };
  p.skills.knight_aura = { level: 25, progress: 0 };
  p.skills.zhongnan_sword = { level: 25, progress: 0 };
  p.skills.crusader_blade = { level: 20, progress: 0 };
  p.skills.windstep_dodge = { level: 25, progress: 0 };
  p.skills.spark_bolt = { level: 20, progress: 0 };
  p.inventory.push({ id: "knight_greatsword", qty: 1 }, { id: "oak_staff", qty: 1 });
  p.stats.hp = 20;
  p.stats.hp_max = 200;
  p.stats.neili = 200;
  p.stats.neili_max = 200;
  writeSlotJson("t21", "player", p);

  // Hybrid 1: knight_aura (western) + zhongnan_sword (eastern) + windstep_dodge (western)
  assert.equal(runCmd(["enable", "force", "knight_aura"]).ok, true);
  assert.equal(runCmd(["enable", "sword", "zhongnan_sword"]).ok, true);
  assert.equal(runCmd(["enable", "dodge", "windstep_dodge"]).ok, true);
  const exertRes = runCmd(["exert", "recover"]);
  assert.equal(exertRes.ok, true);
  assert.equal(exertRes.data.neili_cost, 22);
  assert.equal(exertRes.data.hp_gained, 70);

  // Switch to crusader_blade + knight_greatsword -> cross_slash perform
  assert.equal(runCmd(["enable", "sword", "crusader_blade"]).ok, true);
  assert.equal(runCmd(["use", "knight_greatsword"]).ok, true);
  const p2 = readSlotJson("t21", "player");
  p2.room_id = "road";
  writeSlotJson("t21", "player", p2);
  const f = runCmd(["fight", "thug", "--mode", "spar", "--action", "perform"]);
  assert.equal(f.ok, true);
  assert.equal(f.events.find((e) => e.type === "combat_segment").exchanges[0].action, "perform");
});

test("T22: Tianyuan East/West mentors, shops (arcane_elixir, spiced_tea), and 3 daily quests", () => {
  assert.equal(runCmd(["save", "new", "t22", "--name", "丝路行商"]).ok, true);
  const p = readSlotJson("t22", "player");
  p.silver = 300;
  p.stats.food = 20;
  p.stats.jingli = 20;
  writeSlotJson("t22", "player", p);

  // Magister Aylin teaches basic_magic & spark_bolt
  const pArc = readSlotJson("t22", "player");
  pArc.room_id = "ty_arcane_hall";
  writeSlotJson("t22", "player", pArc);
  assert.deepEqual(runCmd(["talk", "ty_archmage_lin"]).data.learned_skills, ["basic_magic", "spark_bolt"]);

  // Captain Roland teaches knight_aura, crusader_blade, windstep_dodge & sells oak_staff/knight_greatsword
  const pWest = readSlotJson("t22", "player");
  pWest.room_id = "ty_west_street";
  writeSlotJson("t22", "player", pWest);
  assert.deepEqual(runCmd(["talk", "ty_merc_captain"]).data.learned_skills, ["knight_aura", "crusader_blade", "windstep_dodge"]);
  assert.equal(runCmd(["trade", "buy", "oak_staff"]).ok, true);

  // Alchemist Bal affinity >= 10 -> 80% discount on arcane_elixir (18 -> 14) & combat heal +160
  const w = readSlotJson("t22", "world");
  w.npcs.ty_alchemist.affinity = 10;
  writeSlotJson("t22", "world", w);
  const pAlch = readSlotJson("t22", "player");
  pAlch.room_id = "ty_alchemy";
  writeSlotJson("t22", "player", pAlch);
  const elixirEntry = runCmd(["trade", "list"]).data.catalog.find((i) => i.id === "arcane_elixir");
  assert.equal(elixirEntry.buy_price, 14);
  assert.equal(elixirEntry.discounted, true);
  assert.equal(runCmd(["trade", "buy", "arcane_elixir"]).ok, true);

  // Teahouse Proprietor -> spiced_tea (+45 food, +55 jingli)
  const pTea = readSlotJson("t22", "player");
  pTea.room_id = "ty_teahouse";
  writeSlotJson("t22", "player", pTea);
  assert.equal(runCmd(["trade", "buy", "spiced_tea"]).ok, true);
  const drinkTea = runCmd(["use", "spiced_tea"]);
  assert.equal(drinkTea.data.food_gained, 45);
  assert.equal(drinkTea.data.jingli_gained, 55);

  // 3 Tianyuan daily quests: ty_lost_seal, ty_deliver_vial, ty_brew_tea
  const pGuild = readSlotJson("t22", "player");
  pGuild.room_id = "ty_guildhall";
  writeSlotJson("t22", "player", pGuild);
  const q1 = runCmd(["talk", "ty_guild_elder", "quest"]);
  const sealRoom = q1.data.quest.spawn_room;

  const pAlch2 = readSlotJson("t22", "player");
  pAlch2.room_id = "ty_alchemy";
  writeSlotJson("t22", "player", pAlch2);
  const q2 = runCmd(["talk", "ty_alchemist", "quest"]);
  const vialRecip = q2.data.quest.recipient;

  const pTea2 = readSlotJson("t22", "player");
  pTea2.room_id = "ty_teahouse";
  writeSlotJson("t22", "player", pTea2);
  const q3 = runCmd(["talk", "ty_tea_host", "quest"]);
  assert.equal(q3.data.quest.action_hint, "take fountain_jar");

  // Complete ty_brew_tea at ty_fountain
  const pFnt = readSlotJson("t22", "player");
  pFnt.room_id = "ty_fountain";
  writeSlotJson("t22", "player", pFnt);
  assert.equal(runCmd(["take", "fountain_jar"]).ok, true);
  const pTea3 = readSlotJson("t22", "player");
  pTea3.room_id = "ty_teahouse";
  writeSlotJson("t22", "player", pTea3);
  assert.equal(runCmd(["talk", "ty_tea_host", "quest"]).data.quest_action, "completed");

  // Complete ty_lost_seal
  const pSeal = readSlotJson("t22", "player");
  pSeal.room_id = sealRoom;
  writeSlotJson("t22", "player", pSeal);
  assert.equal(runCmd(["take", "guild_seal"]).ok, true);
  const pGuild2 = readSlotJson("t22", "player");
  pGuild2.room_id = "ty_guildhall";
  writeSlotJson("t22", "player", pGuild2);
  assert.equal(runCmd(["talk", "ty_guild_elder", "quest"]).data.quest_action, "completed");

  // Complete ty_deliver_vial
  const worldData = loadWorldData();
  const pRecip = readSlotJson("t22", "player");
  pRecip.room_id = worldData.npcsById[vialRecip].room_id;
  writeSlotJson("t22", "player", pRecip);
  assert.equal(runCmd(["talk", vialRecip, "quest"]).data.quest_action, "completed");
});

test("T23: Tianyuan tavern intel DC -2 and Desert Spellblade Karim Boss defeat", () => {
  assert.equal(runCmd(["save", "new", "t23", "--name", "天元英雄", "--attrs", "15,25,20,20"]).ok, true);
  const w = readSlotJson("t23", "world");
  w.npcs.ty_tavern_keeper.affinity = 10;
  writeSlotJson("t23", "world", w);
  const p = readSlotJson("t23", "player");
  p.room_id = "ty_tavern";
  writeSlotJson("t23", "player", p);

  const intel = runCmd(["talk", "ty_tavern_keeper"]);
  assert.equal(intel.events.some((e) => e.type === "affinity_perk" && e.flag === "tianyuan_intel_known"), true);

  // Prepare hybrid spellblade to defeat ty_sand_warlord
  const p2 = readSlotJson("t23", "player");
  p2.room_id = "ty_west_gate";
  p2.skills.basic_force.level = 55;
  p2.skills.basic_magic = { level: 55, progress: 0 };
  p2.skills.basic_dodge.level = 55;
  p2.skills.knight_aura = { level: 50, progress: 0 };
  p2.skills.spark_bolt = { level: 50, progress: 0 };
  p2.skills.windstep_dodge = { level: 50, progress: 0 };
  p2.enabled = { force: "knight_aura", sword: null, dodge: "windstep_dodge", magic: "spark_bolt" };
  p2.inventory.push({ id: "oak_staff", qty: 1 });
  p2.equipped_weapon = "oak_staff";
  p2.jiali = 35;
  p2.stats.hp = 1800;
  p2.stats.hp_max = 1800;
  p2.stats.neili = 1800;
  p2.stats.neili_max = 1800;
  writeSlotJson("t23", "player", p2);

  const chk = runCmd(["check", "--skill", "dex", "--diff", "normal", "--target", "ty_sand_warlord", "--tactic", "ambush"]);
  assert.equal(chk.ok, true);
  assert.equal(chk.data.intel_bonus_applied, true);
  assert.equal(readSlotJson("t23", "world").flags.tianyuan_intel_used, true);

  let bossWin = null;
  for (let i = 0; i < 20; i += 1) {
    bossWin = runCmd(["fight", "ty_sand_warlord", "--mode", "kill"]);
    if (!bossWin.context.active_combat) break;
  }
  assert.equal(bossWin.events.some((e) => e.type === "boss_defeated" && e.defeat_flag === "tianyuan_crisis_cleared"), true);
  assert.equal(readSlotJson("t23", "world").flags.tianyuan_crisis_cleared, true);
  assert.equal(readSlotJson("t23", "world").npcs.ty_sand_warlord.alive, false);
});
