import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const TMP_BASE = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-v062-"));
const TEST_LLMD_DIR = path.join(TMP_BASE, ".llmd");
const TEST_IMAGE_DIR = path.join(TMP_BASE, "image");
process.env.LLMD_LLMD_DIR = TEST_LLMD_DIR;
process.env.LLMD_IMAGE_DIR = TEST_IMAGE_DIR;

const { loadWorldData } = await import("../src/data.js");
const { calcMaxSkillLevel } = await import("../src/formulas.js");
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

test("T16: Data-driven skills schema, Lv 60 cap lift, and Zhongnan exert/perform", () => {
  const worldData = loadWorldData();
  assert.ok(worldData.skills.length >= 9);
  for (const sk of worldData.skills) {
    assert.ok(sk.tradition === "wuxia" || sk.tradition === "western");
    assert.ok(sk.scaling_attr);
  }
  assert.equal(calcMaxSkillLevel(1250), 30);
  assert.equal(calcMaxSkillLevel(2450), 40);
  assert.equal(calcMaxSkillLevel(6050), 60);

  assert.equal(runCmd(["save", "new", "t16", "--name", "终南客"]).ok, true);
  const p = readSlotJson("t16", "player");
  p.exp = 3000;
  p.potential = 2000;
  p.skills.basic_force.level = 35;
  p.skills.basic_sword.level = 35;
  p.skills.tuna_force = { level: 30, progress: 0 };
  p.skills.zhongnan_force = { level: 31, progress: 0 };
  p.skills.zhongnan_sword = { level: 20, progress: 0 };
  p.stats.hp = 20;
  p.stats.neili = 100;
  p.stats.neili_max = 100;
  p.inventory.push({ id: "steel_sword", qty: 1 });
  writeSlotJson("t16", "player", p);

  // tuna_force capped at 30 even with exp=3000 & basic_force=35
  const capTuna = runCmd(["train", "practice", "--skill", "tuna_force", "--shichen", "1"]);
  assert.equal(capTuna.ok, false);
  assert.equal(capTuna.error.code, "SKILL_REQUIREMENT_UNMET");

  // zhongnan_force and basic_force can practice past 30
  const pracZn = runCmd(["train", "practice", "--skill", "zhongnan_force", "--shichen", "1"]);
  assert.equal(pracZn.ok, true);
  assert.ok(readSlotJson("t16", "player").skills.zhongnan_force.level > 31);

  // Enable zhongnan_force -> exert recover heals 60 HP for 20 Neili
  assert.equal(runCmd(["enable", "force", "zhongnan_force"]).ok, true);
  const exertRes = runCmd(["exert", "recover"]);
  assert.equal(exertRes.ok, true);
  assert.equal(exertRes.data.neili_cost, 20);
  assert.equal(exertRes.data.hp_gained, 60);

  // Enable zhongnan_sword + steel_sword -> perform seven_stars in combat
  assert.equal(runCmd(["use", "steel_sword"]).ok, true);
  assert.equal(runCmd(["enable", "sword", "zhongnan_sword"]).ok, true);
  const p2 = readSlotJson("t16", "player");
  p2.room_id = "road";
  p2.stats.neili = 100;
  writeSlotJson("t16", "player", p2);

  const f = runCmd(["fight", "thug", "--mode", "spar", "--action", "perform", "--seed", "16"]);
  assert.equal(f.ok, true);
  const seg = f.events.find((e) => e.type === "combat_segment");
  assert.ok(seg);
  assert.equal(seg.exchanges[0].action, "perform");
});

test("T17: Chang'an apprenticeship, daily spar mentors, 3 shops, steel_sword, yulu_wan, hubing", () => {
  assert.equal(runCmd(["save", "new", "t17", "--name", "长安侠"]).ok, true);
  const p = readSlotJson("t17", "player");
  p.room_id = "ca_sword_hall";
  p.silver = 200;
  p.stats.food = 20;
  p.stats.jingli = 20;
  writeSlotJson("t17", "player", p);

  // Before boss_defeated -> Master Qiu does not teach
  const preTeach = runCmd(["talk", "ca_master_qiu"]);
  assert.equal(preTeach.ok, true);
  assert.deepEqual(preTeach.data.learned_skills, []);

  // Unlock boss_defeated -> Master Qiu teaches 3 Zhongnan arts
  const w = readSlotJson("t17", "world");
  w.flags.boss_defeated = true;
  w.npcs.ca_apothecary.affinity = 10;
  writeSlotJson("t17", "world", w);

  const teach = runCmd(["talk", "ca_master_qiu"]);
  assert.equal(teach.ok, true);
  assert.deepEqual(teach.data.learned_skills, ["zhongnan_force", "zhongnan_sword", "yanyun_dodge"]);

  // Daily spar reward from Master Qiu (+45 exp, +60 potential)
  const sparQiu = runCmd(["fight", "ca_master_qiu", "--mode", "spar", "--seed", "17"]);
  assert.equal(sparQiu.ok, true);
  assert.ok(readSlotJson("t17", "player").exp >= 45);

  // Blacksmith -> buy steel_sword (45) and equip
  const p2 = readSlotJson("t17", "player");
  p2.room_id = "ca_smithy";
  writeSlotJson("t17", "player", p2);
  assert.equal(runCmd(["trade", "buy", "steel_sword"]).ok, true);
  assert.equal(runCmd(["use", "steel_sword"]).data.equipped_weapon, "steel_sword");

  // Innkeeper -> buy hubing (4) and eat (+65 food, +35 jingli)
  const p3 = readSlotJson("t17", "player");
  p3.room_id = "ca_inn";
  writeSlotJson("t17", "player", p3);
  assert.equal(runCmd(["trade", "buy", "hubing"]).ok, true);
  const eatHb = runCmd(["use", "hubing"]);
  assert.equal(eatHb.ok, true);
  assert.equal(eatHb.data.food_gained, 65);
  assert.equal(eatHb.data.jingli_gained, 35);

  // Apothecary -> affinity 10 gives 80% discount on yulu_wan (12 -> 9) and usable in combat
  const p4 = readSlotJson("t17", "player");
  p4.room_id = "ca_pharmacy";
  writeSlotJson("t17", "player", p4);
  const listMed = runCmd(["trade", "list"]);
  const yuluEntry = listMed.data.catalog.find((i) => i.id === "yulu_wan");
  assert.equal(yuluEntry.buy_price, 9);
  assert.equal(yuluEntry.discounted, true);
  assert.equal(runCmd(["trade", "buy", "yulu_wan"]).ok, true);

  // Use yulu_wan in combat (+120 HP)
  const p5 = readSlotJson("t17", "player");
  p5.room_id = "ca_west_gate";
  p5.stats.hp = 20;
  p5.stats.hp_max = 200;
  writeSlotJson("t17", "player", p5);
  assert.equal(runCmd(["fight", "ca_desert_raider", "--mode", "kill", "--seed", "18"]).ok, true);
  const healCombat = runCmd(["use", "yulu_wan", "--seed", "19"]);
  assert.equal(healCombat.ok, true);
  assert.equal(healCombat.data.hp_gained, 120);
});

test("T18: Chang'an 3 data-driven daily quests concurrency and completion", () => {
  assert.equal(runCmd(["save", "new", "t18", "--name", "镖师"]).ok, true);

  // 1. ca_find_token at ca_escort
  const p1 = readSlotJson("t18", "player");
  p1.room_id = "ca_escort";
  writeSlotJson("t18", "player", p1);
  const q1 = runCmd(["talk", "ca_escort_chief", "quest", "--seed", "1"]);
  assert.equal(q1.ok, true);
  const spawnRoom = q1.data.quest.spawn_room;

  // 2. ca_deliver_medicine at ca_pharmacy
  const p2 = readSlotJson("t18", "player");
  p2.room_id = "ca_pharmacy";
  writeSlotJson("t18", "player", p2);
  const q2 = runCmd(["talk", "ca_apothecary", "quest", "--seed", "2"]);
  assert.equal(q2.ok, true);
  const recip = q2.data.quest.recipient;

  // 3. ca_draw_spring at ca_inn
  const p3 = readSlotJson("t18", "player");
  p3.room_id = "ca_inn";
  writeSlotJson("t18", "player", p3);
  const q3 = runCmd(["talk", "ca_innkeeper", "quest"]);
  assert.equal(q3.ok, true);
  assert.equal(q3.data.quest.action_hint, "take spring_bucket");

  // Draw spring water at ca_well
  const p4 = readSlotJson("t18", "player");
  p4.room_id = "ca_well";
  writeSlotJson("t18", "player", p4);
  const lookWell = runCmd(["look"]);
  assert.equal(lookWell.data.items.some((i) => i.id === "spring_bucket"), true);
  assert.equal(runCmd(["take", "spring_bucket"]).ok, true);

  // Turn in ca_draw_spring
  const p5 = readSlotJson("t18", "player");
  p5.room_id = "ca_inn";
  writeSlotJson("t18", "player", p5);
  assert.equal(runCmd(["talk", "ca_innkeeper", "quest"]).data.quest_action, "completed");

  // Pick up escort_token & turn in
  const p6 = readSlotJson("t18", "player");
  p6.room_id = spawnRoom;
  writeSlotJson("t18", "player", p6);
  assert.equal(runCmd(["take", "escort_token"]).ok, true);
  const p7 = readSlotJson("t18", "player");
  p7.room_id = "ca_escort";
  writeSlotJson("t18", "player", p7);
  assert.equal(runCmd(["talk", "ca_escort_chief", "quest"]).data.quest_action, "completed");

  // Deliver ca_herb_box to recipient
  const worldData = loadWorldData();
  const p8 = readSlotJson("t18", "player");
  p8.room_id = worldData.npcsById[recip].room_id;
  writeSlotJson("t18", "player", p8);
  assert.equal(runCmd(["talk", recip, "quest"]).data.quest_action, "completed");
});

test("T19: Desert Raider respawn, Chang'an intel DC -2, and Iron-Mask Outlaw Boss defeat", () => {
  assert.equal(runCmd(["save", "new", "t19", "--name", "判官克星"]).ok, true);

  // Innkeeper affinity >= 10 -> changan_intel_known
  const w = readSlotJson("t19", "world");
  w.npcs.ca_innkeeper.affinity = 10;
  writeSlotJson("t19", "world", w);
  const p = readSlotJson("t19", "player");
  p.room_id = "ca_inn";
  writeSlotJson("t19", "player", p);

  const intelTalk = runCmd(["talk", "ca_innkeeper"]);
  assert.equal(intelTalk.ok, true);
  assert.equal(intelTalk.events.some((e) => e.type === "affinity_perk" && e.flag === "changan_intel_known"), true);

  // Boost player to beat Desert Raider and Iron-Mask Outlaw
  const p2 = readSlotJson("t19", "player");
  p2.room_id = "ca_west_gate";
  p2.skills.basic_force.level = 50;
  p2.skills.basic_sword.level = 50;
  p2.skills.basic_dodge.level = 50;
  p2.skills.zhongnan_force = { level: 45, progress: 0 };
  p2.skills.zhongnan_sword = { level: 45, progress: 0 };
  p2.skills.yanyun_dodge = { level: 45, progress: 0 };
  p2.enabled = { force: "zhongnan_force", sword: "zhongnan_sword", dodge: "yanyun_dodge" };
  p2.equipped_weapon = "steel_sword";
  p2.jiali = 30;
  p2.stats.hp = 1500;
  p2.stats.hp_max = 1500;
  p2.stats.neili = 1500;
  p2.stats.neili_max = 1500;
  writeSlotJson("t19", "player", p2);

  // Kill ca_desert_raider -> beg mercy win + respawn scheduled
  let raiderWin = null;
  for (let i = 0; i < 6; i += 1) {
    raiderWin = runCmd(["fight", "ca_desert_raider", "--mode", "kill", "--seed", String(100 + i)]);
    if (!raiderWin.context.active_combat) break;
  }
  assert.equal(raiderWin.events.some((e) => e.type === "npc_beg_mercy"), true);

  // Move to ca_back_alley, trigger changan_intel_used via tactical check, then defeat ca_outlaw_boss
  const p3 = readSlotJson("t19", "player");
  p3.room_id = "ca_back_alley";
  writeSlotJson("t19", "player", p3);

  const chk = runCmd(["check", "--skill", "dex", "--diff", "normal", "--target", "ca_outlaw_boss", "--tactic", "ambush", "--seed", "77"]);
  assert.equal(chk.ok, true);
  assert.equal(chk.data.intel_bonus_applied, true);
  assert.equal(readSlotJson("t19", "world").flags.changan_intel_used, true);

  let bossWin = null;
  for (let i = 0; i < 20; i += 1) {
    bossWin = runCmd(["fight", "ca_outlaw_boss", "--mode", "kill", "--seed", String(200 + i)]);
    if (!bossWin.context.active_combat) break;
  }
  assert.equal(bossWin.events.some((e) => e.type === "boss_defeated" && e.defeat_flag === "changan_crisis_cleared"), true);
  assert.equal(readSlotJson("t19", "world").flags.changan_crisis_cleared, true);
  assert.equal(readSlotJson("t19", "world").npcs.ca_outlaw_boss.alive, false);
});
