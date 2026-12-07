import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

const TMP_BASE = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-v075-b2-"));
const TEST_LLMD_DIR = path.join(TMP_BASE, ".llmd");
const TEST_IMAGE_DIR = path.join(TMP_BASE, "image");
process.env.LLMD_LLMD_DIR = TEST_LLMD_DIR;
process.env.LLMD_IMAGE_DIR = TEST_IMAGE_DIR;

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

after(() => {
  fs.rmSync(TMP_BASE, { recursive: true, force: true });
});

test("T25: Alignment recruit rules, 3-member party cap, overflow to guest, swap, dismiss --return & 4 passive traits", () => {
  assert.equal(runCmd(["save", "new", "t25", "--name", "行者"]).ok, true);

  // Set player righteous (+30) -> su_xiaowan (righteous, lv12, base 50) needs 40 affinity (already 45!)
  const p = readSlotJson("t25", "player");
  p.alignment = 30;
  p.room_id = "square";
  p.exp = 1000;
  p.potential = 500;
  p.silver = 200;
  p.skills.basic_magic = { level: 10, progress: 0 };
  writeSlotJson("t25", "player", p);

  // 1. Recruit su_xiaowan (same righteous alignment -> threshold 40, initial 45)
  const r1 = runCmd(["party", "recruit", "su_xiaowan"]);
  assert.equal(r1.ok, true);
  assert.equal(r1.data.destination, "party");
  assert.equal(r1.hud.party_count, 1);
  assert.equal(r1.context.party.length, 1);
  assert.equal(r1.context.npcs.some((n) => n.id === "su_xiaowan"), false);
  assert.equal(runCmd(["look", "su_xiaowan"]).ok, true);

  // 2. High-level opposite alignment rejection (yin_hongling lv28 <30 ok with +15; stella lv44 >=30 rejected!)
  const w = readSlotJson("t25", "world");
  w.npcs.stella.affinity = 95;
  w.npcs.shen_qinghe.affinity = 50;
  w.npcs.ayiguli.affinity = 70;
  w.npcs.liu_ruyan.affinity = 70;
  w.npcs.ca_desert_raider.membership = "scroll_guest";
  w.flags.boss_defeated = true;
  writeSlotJson("t25", "world", w);

  const pKc = readSlotJson("t25", "player");
  pKc.room_id = "kc_under_tavern";
  writeSlotJson("t25", "player", pKc);
  assert.equal(runCmd(["party", "recruit", "stella"]).error.code, "ALIGNMENT_INCOMPATIBLE");

  // 3. Recruit shen_qinghe (field_care) & ayiguli (guide) -> 3/3 party
  const pW = readSlotJson("t25", "player");
  pW.room_id = "well";
  writeSlotJson("t25", "player", pW);
  assert.equal(runCmd(["party", "recruit", "shen_qinghe"]).data.destination, "party");

  const pTy = readSlotJson("t25", "player");
  pTy.room_id = "ty_bazaar";
  writeSlotJson("t25", "player", pTy);
  assert.equal(runCmd(["party", "recruit", "ayiguli"]).data.destination, "party");
  assert.equal(runCmd(["party", "list"]).data.party.length, 3);

  // 4. Overflow recruit liu_ruyan (check_assist int/dex) -> goes to scroll_guest
  const pInn = readSlotJson("t25", "player");
  pInn.room_id = "ca_inn";
  writeSlotJson("t25", "player", pInn);
  const r4 = runCmd(["party", "recruit", "liu_ruyan"]);
  assert.equal(r4.ok, true);
  assert.equal(r4.data.destination, "scroll_guest");
  assert.equal(r4.hud.scroll_guest, 2); // ca_desert_raider + liu_ruyan

  // 5. Party full swap without party_id -> PARTY_FULL; swap with party_id -> clears combat_ally_id
  assert.equal(runCmd(["party", "set-combat", "shen_qinghe"]).ok, true);
  assert.equal(runCmd(["party", "swap", "liu_ruyan"]).error.code, "PARTY_FULL");
  assert.equal(runCmd(["party", "swap", "liu_ruyan", "shen_qinghe"]).ok, true);
  assert.equal(readSlotJson("t25", "world").party.combat_ally_id, null);

  // 6. Verify 4 passive traits (non-stacking):
  // spar_partner (+15% practice): int=20 -> base 25 -> floor(25*1.15)=28
  const pHome = readSlotJson("t25", "player");
  pHome.room_id = "home";
  writeSlotJson("t25", "player", pHome);
  const prac = runCmd(["train", "practice", "--skill", "basic_sword", "--shichen", "1", "--seed", "42"]);
  assert.equal(prac.ok, true);
  assert.equal(prac.data.potential_spent, 28);

  // check_assist: liu_ruyan has ["int", "dex"] -> check --skill magic (scaling_attr=int) gets +2
  const chk = runCmd(["check", "--skill", "magic", "--diff", "normal", "--seed", "11"]);
  assert.equal(chk.data.assist_bonus, 2);

  // guide: travel_routes at road reflect 25% discount (changan: 25->18, 20->15; carriage: 12->9, 10->7)
  const pRoad = readSlotJson("t25", "player");
  pRoad.room_id = "road";
  pRoad.stats.food = 100;
  pRoad.stats.jingli = 100;
  writeSlotJson("t25", "player", pRoad);
  const lkRoad = runCmd(["look"]);
  const caRoute = lkRoad.data.travel_routes.find((r) => r.target_region === "changan");
  assert.equal(caRoute.food_cost, 18);
  assert.equal(caRoute.jingli_cost, 15);
  assert.equal(caRoute.carriage_food_cost, 9);
  assert.equal(caRoute.carriage_jingli_cost, 7);
  const trv = runCmd(["travel", "changan", "--carriage"]);
  assert.equal(trv.ok, true);
  assert.equal(readSlotJson("t25", "player").stats.food, 91);

  // 7. dismiss --return: normal NPC resets origin_room_id & full HP/Neili; hostile/Boss goes to 'gone'
  const wDmg = readSlotJson("t25", "world");
  wDmg.npcs.ayiguli.hp = 10;
  wDmg.npcs.ayiguli.room_id = "home";
  writeSlotJson("t25", "world", wDmg);
  assert.equal(runCmd(["party", "set-combat", "ayiguli"]).ok, true);
  const disAyi = runCmd(["party", "dismiss", "ayiguli", "--return"]);
  assert.equal(disAyi.data.destination, "world_room");
  const wAfter = readSlotJson("t25", "world");
  assert.equal(wAfter.npcs.ayiguli.room_id, "ty_bazaar");
  assert.equal(wAfter.npcs.ayiguli.hp, 340);
  assert.equal(wAfter.party.combat_ally_id, null);

  // Hostile guest dismiss --return -> gone
  const disRaider = runCmd(["party", "dismiss", "ca_desert_raider", "--return"]);
  assert.equal(disRaider.data.destination, "gone");
  assert.equal(readSlotJson("t25", "world").npcs.ca_desert_raider.membership, "gone");

  // party set-combat none
  assert.equal(runCmd(["party", "set-combat", "su_xiaowan"]).ok, true);
  assert.equal(runCmd(["party", "set-combat", "none"]).data.combat_ally_id, null);
});

test("T26: 3-stance combat synergy, spar 1v1 isolation, retreat, summon, rest sync & defeat rescue", () => {
  assert.equal(runCmd(["save", "new", "t26", "--name", "剑客"]).ok, true);
  const p = readSlotJson("t26", "player");
  p.room_id = "road";
  p.exp = 2000;
  p.silver = 100;
  p.skills.basic_sword.level = 25;
  p.skills.basic_dodge.level = 25;
  p.stats.hp = 400;
  p.stats.hp_max = 400;
  p.stats.neili = 200;
  p.stats.neili_max = 200;
  writeSlotJson("t26", "player", p);

  const w = readSlotJson("t26", "world");
  w.npcs.su_xiaowan.membership = "party";
  w.npcs.shen_qinghe.membership = "party";
  w.npcs.liu_ruyan.membership = "scroll_guest";
  w.npcs.liu_ruyan.hp = 100;
  w.npcs.bandit_boss.membership = "scroll_prison";
  w.npcs.bandit_boss.hp = 200;
  w.party.combat_ally_id = "su_xiaowan";
  w.party.stance = "assist";
  writeSlotJson("t26", "world", w);

  // 1. Outside spar is strictly 1v1 (no companion_action)
  const sparRes = runCmd(["fight", "thug", "--mode", "spar", "--seed", "1"]);
  assert.equal(sparRes.ok, true);
  assert.equal(sparRes.events.some((e) => e.type === "companion_action"), false);
  // Reset active_combat & thug
  const w2 = readSlotJson("t26", "world");
  w2.active_combat = null;
  w2.npcs.thug.hp = 90;
  writeSlotJson("t26", "world", w2);

  // 2. Kill combat with assist + field_care heal on victory
  let killEnd = null;
  for (let i = 0; i < 6; i += 1) {
    killEnd = runCmd(["fight", "thug", "--mode", "kill", "--seed", String(10 + i)]);
    if (!killEnd.context.active_combat) break;
  }
  assert.equal(killEnd.events.some((e) => e.type === "companion_action" && e.action === "field_care"), true);

  // 3. Summon validations & in-combat stance switch against bandit_boss (restore to temple)
  const w3 = readSlotJson("t26", "world");
  w3.npcs.ca_outlaw_boss.alive = true;
  w3.npcs.ca_outlaw_boss.hp = 380;
  w3.npcs.su_xiaowan.hp = 140;
  writeSlotJson("t26", "world", w3);
  const p3 = readSlotJson("t26", "player");
  p3.room_id = "ca_back_alley";
  p3.stats.hp = 400;
  writeSlotJson("t26", "player", p3);

  // summon outside combat -> NOT_IN_COMBAT
  assert.equal(runCmd(["fight", "ca_outlaw_boss", "--action", "summon", "--target", "shen_qinghe"]).error.code, "NOT_IN_COMBAT");

  // Start kill fight -> switch stance mid-combat -> summon same ally -> INVALID_ARGS -> summon shen_qinghe
  const f1 = runCmd(["fight", "ca_outlaw_boss", "--mode", "kill", "--seed", "30"]);
  assert.equal(f1.ok, true);
  assert.equal(runCmd(["party", "stance", "guard"]).ok, true);
  assert.equal(runCmd(["party", "list"]).ok, true);
  assert.equal(runCmd(["fight", "ca_outlaw_boss", "--action", "summon", "--target", "su_xiaowan"]).error.code, "INVALID_ARGS");

  // Summon prisoner with 0 neili -> INSUFFICIENT_RESOURCE
  const pZero = readSlotJson("t26", "player");
  pZero.stats.neili = 0;
  writeSlotJson("t26", "player", pZero);
  assert.equal(runCmd(["fight", "ca_outlaw_boss", "--action", "summon", "--target", "bandit_boss"]).error.code, "INSUFFICIENT_RESOURCE");

  // Summon shen_qinghe -> succeeds + pauses segment
  const sumOk = runCmd(["fight", "ca_outlaw_boss", "--action", "summon", "--target", "shen_qinghe", "--seed", "31"]);
  assert.equal(sumOk.ok, true);
  assert.equal(sumOk.events.some((e) => e.type === "companion_action" && e.action === "summon"), true);
  assert.equal(sumOk.context.active_combat.ally_id, "shen_qinghe");

  // 4. Force companion_retreat when HP <= 20% under guard
  const wLow = readSlotJson("t26", "world");
  wLow.npcs.shen_qinghe.hp = 24; // 20% of 110 is 22
  writeSlotJson("t26", "world", wLow);
  const fGuard = runCmd(["fight", "ca_outlaw_boss", "--seed", "32"]);
  assert.equal(fGuard.ok, true);
  if (fGuard.events.some((e) => e.type === "companion_retreat")) {
    assert.equal(
      runCmd(["fight", "ca_outlaw_boss", "--action", "summon", "--target", "shen_qinghe"]).error.code,
      "ALLY_ALREADY_RETREATED"
    );
  }

  // 5. Defeat rescue restores all party members to >= 20% HP
  const pDef = readSlotJson("t26", "player");
  pDef.stats.hp = 1;
  writeSlotJson("t26", "player", pDef);
  const wDef = readSlotJson("t26", "world");
  wDef.npcs.su_xiaowan.hp = 5;
  writeSlotJson("t26", "world", wDef);
  for (let i = 0; i < 4; i += 1) {
    const f = runCmd(["fight", "ca_outlaw_boss", "--stance", "aggro", "--seed", String(40 + i)]);
    if (!f.context.active_combat) break;
  }
  const wRescued = readSlotJson("t26", "world");
  assert.ok(wRescued.npcs.su_xiaowan.hp >= Math.floor(140 * 0.2));

  // 6. Inn rest restores party & scroll_guest to 100%, but NOT scroll_prison HP
  const pInn = readSlotJson("t26", "player");
  pInn.room_id = "ca_inn";
  writeSlotJson("t26", "player", pInn);
  assert.equal(runCmd(["rest"]).ok, true);
  const wRest = readSlotJson("t26", "world");
  assert.equal(wRest.npcs.su_xiaowan.hp, 140);
  assert.equal(wRest.npcs.liu_ruyan.hp, 260);
  assert.equal(wRest.npcs.bandit_boss.hp, 200); // prisoner HP untouched by rest
});
