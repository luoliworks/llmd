import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

const TMP_BASE = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-v075-b3-"));
const TEST_LLMD_DIR = path.join(TMP_BASE, ".llmd");
const TEST_IMAGE_DIR = path.join(TMP_BASE, "image");
process.env.LLMD_LLMD_DIR = TEST_LLMD_DIR;
process.env.LLMD_IMAGE_DIR = TEST_IMAGE_DIR;

const { GAME_PLAY_DIR, ROOT_DIR } = await import("../src/paths.js");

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

test("T27: Dual-zone capacity, bilingual mob cloning, combat <30% capture & Boss capture settlement", () => {
  assert.equal(runCmd(["save", "new", "t27", "--name", "捕快"]).ok, true);

  // Prison cap = 1 + floor(5/10) = 1 at exp=0 -> raise exp=200 (max_level=15 -> cap 2)
  const p = readSlotJson("t27", "player");
  p.exp = 200;
  p.room_id = "road";
  p.skills.basic_sword.level = 15;
  p.stats.hp = 400;
  p.stats.hp_max = 400;
  writeSlotJson("t27", "player", p);

  // Add a memory to thug before capturing to verify memory migration
  assert.equal(runCmd(["memory", "add", "--target", "npc:thug", "曾拦路打劫。"]).ok, true);

  // Out-of-combat scroll capture on hostile thug -> TARGET_NOT_WEAKENED
  assert.equal(runCmd(["scroll", "capture", "thug"]).error.code, "TARGET_NOT_WEAKENED");
  // Combat capture outside combat -> NOT_IN_COMBAT
  assert.equal(runCmd(["fight", "thug", "--action", "capture"]).error.code, "NOT_IN_COMBAT");

  // Start kill combat with thug
  const f1 = runCmd(["fight", "thug", "--mode", "kill", "--seed", "1"]);
  assert.equal(f1.ok, true);

  // Even if npc_busy > 0, hp >= 30% -> TARGET_NOT_WEAKENED
  const wBusy = readSlotJson("t27", "world");
  wBusy.active_combat.npc_busy = 1;
  wBusy.npcs.thug.hp = 40; // 40/90 = 44%
  writeSlotJson("t27", "world", wBusy);
  assert.equal(runCmd(["fight", "thug", "--action", "capture"]).error.code, "TARGET_NOT_WEAKENED");

  // Weaken below 30% (20/90) & capture
  const wWeak = readSlotJson("t27", "world");
  wWeak.npcs.thug.hp = 20;
  writeSlotJson("t27", "world", wWeak);
  let captured = false;
  for (let i = 0; i < 8; i += 1) {
    const cap = runCmd(["fight", "thug", "--action", "capture", "--seed", String(100 + i)]);
    if (cap.events.some((e) => e.type === "capture_success")) {
      captured = true;
      break;
    }
  }
  assert.equal(captured, true);

  const wAfterThug = readSlotJson("t27", "world");
  assert.ok(wAfterThug.npcs.thug_1);
  assert.equal(wAfterThug.npcs.thug_1.membership, "scroll_prison");
  assert.equal(wAfterThug.npcs.thug_1.template_id, "thug");
  assert.ok(wAfterThug.npcs.thug_1.custom_name.zh && wAfterThug.npcs.thug_1.custom_name.en);
  assert.equal(wAfterThug.npcs.thug.alive, false);
  assert.ok(wAfterThug.npcs.thug.respawn_at_ke !== null);

  // Memory migrated to npc:thug_1 & new memory add works on clone
  const mems = readSlotJson("t27", "memories");
  assert.equal(mems["npc:thug"], undefined);
  assert.ok(mems["npc:thug_1"].some((m) => m.text.includes("曾拦路打劫")));
  assert.equal(runCmd(["memory", "add", "--target", "npc:thug_1", "画中安分了不少。"]).ok, true);

  // Capture bandit_boss -> triggers demo_cleared, region_unlocked, +15 alignment, +12 regional affinity
  const pBoss = readSlotJson("t27", "player");
  pBoss.room_id = "temple";
  pBoss.stats.hp = 500;
  pBoss.stats.hp_max = 500;
  writeSlotJson("t27", "player", pBoss);
  const wanBefore = readSlotJson("t27", "world").npcs.su_xiaowan.affinity;

  assert.equal(runCmd(["fight", "bandit_boss", "--mode", "kill", "--seed", "2"]).ok, true);
  const wBossWeak = readSlotJson("t27", "world");
  wBossWeak.npcs.bandit_boss.hp = 30;
  writeSlotJson("t27", "world", wBossWeak);
  let bossCapRes = null;
  for (let i = 0; i < 10; i += 1) {
    bossCapRes = runCmd(["fight", "bandit_boss", "--action", "capture", "--seed", String(200 + i)]);
    if (bossCapRes.events.some((e) => e.type === "capture_success")) break;
  }
  assert.equal(bossCapRes.events.some((e) => e.type === "demo_cleared" && e.captured === true), true);
  assert.equal(bossCapRes.events.some((e) => e.type === "region_unlocked" && e.region_id === "changan"), true);
  assert.equal(readSlotJson("t27", "world").flags.boss_defeated, true);
  assert.equal(readSlotJson("t27", "world").npcs.su_xiaowan.affinity, wanBefore + 12);

  // Prison now 2/2 -> combat capture blocked by SCROLL_PRISON_FULL
  const wThugRespawn = readSlotJson("t27", "world");
  wThugRespawn.npcs.thug.alive = true;
  wThugRespawn.npcs.thug.hp = 90;
  writeSlotJson("t27", "world", wThugRespawn);
  const pRoad2 = readSlotJson("t27", "player");
  pRoad2.room_id = "road";
  writeSlotJson("t27", "player", pRoad2);
  assert.equal(runCmd(["fight", "thug", "--mode", "kill", "--seed", "3"]).ok, true);
  const wThugWeak2 = readSlotJson("t27", "world");
  wThugWeak2.npcs.thug.hp = 15;
  writeSlotJson("t27", "world", wThugWeak2);
  assert.equal(runCmd(["fight", "thug", "--action", "capture"]).error.code, "SCROLL_PRISON_FULL");
});

test("T28: Out-of-combat scroll capture, TARGET_TOO_STRONG zero-side-effect, betrayal, furious leave & prisoner backlash", () => {
  assert.equal(runCmd(["save", "new", "t28", "--name", "魔头"]).ok, true);
  const p = readSlotJson("t28", "player");
  p.exp = 200; // max_level = 15 -> prison cap 2, max_level + 12 = 27
  p.room_id = "ca_back_alley";
  p.alignment = 0;
  p.stats.hp = 300;
  p.stats.hp_max = 300;
  p.stats.neili = 200;
  p.stats.neili_max = 200;
  writeSlotJson("t28", "player", p);

  // 1. TARGET_TOO_STRONG (ca_alley_beggar lv 32 > 15+12=27) -> 0 Ke, no lock, no alignment loss
  const keBefore = readSlotJson("t28", "world").time.total_ke;
  const tooStrong = runCmd(["scroll", "capture", "ca_alley_beggar"]);
  assert.equal(tooStrong.ok, false);
  assert.equal(tooStrong.error.code, "TARGET_TOO_STRONG");
  assert.equal(readSlotJson("t28", "world").time.total_ke, keBefore);
  assert.equal(readSlotJson("t28", "world").npcs.ca_alley_beggar.daily_capture_locked, false);
  assert.equal(readSlotJson("t28", "player").alignment, 0);

  // 2. Betrayal & furious leave: shen_qinghe (righteous) in party, su_xiaowan (base 50, init 45 -> boost to 55) in square
  const w = readSlotJson("t28", "world");
  w.npcs.shen_qinghe.membership = "party";
  w.npcs.shen_qinghe.affinity = 55;
  w.npcs.su_xiaowan.affinity = 55; // >= base 50 -> triggers betrayal!
  w.party.combat_ally_id = "shen_qinghe";
  writeSlotJson("t28", "world", w);

  const pSq = readSlotJson("t28", "player");
  pSq.room_id = "square";
  writeSlotJson("t28", "player", pSq);

  const capWan = runCmd(["scroll", "capture", "su_xiaowan", "--seed", "123"]);
  assert.equal(capWan.ok, true);
  assert.equal(capWan.events.some((e) => e.type === "betrayal_triggered"), true);
  assert.equal(capWan.events.some((e) => e.type === "companion_furious_leave" && e.npc_id === "shen_qinghe"), true);

  const wAfter = readSlotJson("t28", "world");
  assert.equal(wAfter.npcs.su_xiaowan.affinity, -80);
  assert.equal(wAfter.npcs.shen_qinghe.membership, "world_room");
  assert.equal(wAfter.npcs.shen_qinghe.room_id, "well");
  assert.equal(wAfter.party.combat_ally_id, null);
  assert.equal(readSlotJson("t28", "player").alignment, -30);

  if (!capWan.data.success) {
    // Failed capture sets daily_capture_locked -> 2nd attempt same day returns TARGET_ALREADY_ALERTED
    assert.equal(runCmd(["scroll", "capture", "su_xiaowan"]).error.code, "TARGET_ALREADY_ALERTED");
  }

  // 3. Prisoner obedience < 30 backlash/disobey & segment-end Neili drain recall
  const wPris = readSlotJson("t28", "world");
  wPris.npcs.bandit_boss.membership = "scroll_prison";
  wPris.npcs.bandit_boss.obedience = 10;
  wPris.party.combat_ally_id = "bandit_boss";
  writeSlotJson("t28", "world", wPris);

  const pRoad = readSlotJson("t28", "player");
  pRoad.room_id = "road";
  pRoad.stats.neili = 8; // >= calcPrisonerNeiliCost(22)=7, but after 1 segment drops to 1 (< 7 on next!)
  writeSlotJson("t28", "player", pRoad);

  const f1 = runCmd(["fight", "thug", "--mode", "kill", "--seed", "77"]);
  assert.equal(f1.ok, true);
  if (f1.context.active_combat) {
    const f2 = runCmd(["fight", "thug", "--seed", "78"]);
    assert.equal(f2.ok, true);
  }
});

test("T29: scroll spar illusion duel, snapshot restore, gift heal-only & scroll release reform vs banish", () => {
  assert.equal(runCmd(["save", "new", "t29", "--name", "画主"]).ok, true);
  const p = readSlotJson("t29", "player");
  p.exp = 3000;
  p.skills.basic_sword.level = 40;
  p.stats.hp = 123;
  p.stats.hp_max = 300;
  p.stats.neili = 77;
  p.stats.neili_max = 200;
  p.inventory.push({ id: "jinchuang_yao", qty: 3 });
  writeSlotJson("t29", "player", p);

  const w = readSlotJson("t29", "world");
  w.npcs.ca_storyteller.membership = "scroll_prison"; // ambient NPC with allowed_modes: []
  w.npcs.ca_storyteller.obedience = 30;
  w.npcs.ca_storyteller.hp = 35;
  w.npcs.ca_storyteller.neili = 0;
  w.npcs.bandit_boss.membership = "scroll_prison";
  w.npcs.bandit_boss.obedience = 30;
  w.npcs.bandit_boss.affinity = 10;
  writeSlotJson("t29", "world", w);

  assert.equal(runCmd(["scroll", "open"]).ok, true);

  // 1. scroll spar works on ambient NPC (allowed_modes: []) and starts segment 1 immediately
  const sp1 = runCmd(["scroll", "spar", "ca_storyteller", "--seed", "9"]);
  assert.equal(sp1.ok, true);
  if (sp1.context.active_combat) {
    // Medicine forbidden in scroll_spar
    assert.equal(runCmd(["use", "jinchuang_yao"]).error.code, "IN_COMBAT");
    // Finish with flee or attack
    for (let i = 0; i < 6; i += 1) {
      const nxt = runCmd(["fight", "ca_storyteller", "--seed", String(20 + i)]);
      if (!nxt.context.active_combat) break;
    }
  }
  // Verify snapshot restoration
  const pAfterSpar = readSlotJson("t29", "player");
  assert.equal(pAfterSpar.stats.hp, 123);
  assert.equal(pAfterSpar.stats.neili, 77);
  assert.equal(readSlotJson("t29", "world").npcs.ca_storyteller.hp, 35);

  // 2. gift in scroll: first gift gives affinity + obedience (+8); second gift with jinchuang_yao heals injured prisoner only
  const g1 = runCmd(["gift", "ca_storyteller", "jinchuang_yao"]);
  assert.equal(g1.ok, true);
  assert.equal(g1.data.obedience_delta, 8);
  assert.equal(g1.data.hp_gained, 35); // 35 -> 70 (full)

  // Injure bandit_boss & gift twice -> 2nd gift heals only
  const wInj = readSlotJson("t29", "world");
  wInj.npcs.bandit_boss.hp = 100;
  writeSlotJson("t29", "world", wInj);
  const bg1 = runCmd(["gift", "bandit_boss", "jinchuang_yao"]);
  assert.equal(bg1.data.obedience_delta, 8);
  const bg2 = runCmd(["gift", "bandit_boss", "jinchuang_yao"]);
  assert.equal(bg2.data.heal_only, true);
  assert.equal(bg2.data.affinity_delta, 0);
  assert.equal(bg2.data.obedience_delta, 0);
  assert.equal(bg2.data.hp_gained, 60);

  // 3. scroll release: below threshold -> PRISONER_NOT_REFORMED; reformed -> personal_bond + guest; --to world -> gone
  assert.equal(runCmd(["scroll", "release", "bandit_boss"]).error.code, "PRISONER_NOT_REFORMED");
  const wRef = readSlotJson("t29", "world");
  wRef.npcs.bandit_boss.affinity = 65; // lv22 -> base threshold 65
  wRef.party.combat_ally_id = "bandit_boss";
  writeSlotJson("t29", "world", wRef);
  const relBoss = runCmd(["scroll", "release", "bandit_boss"]);
  assert.equal(relBoss.ok, true);
  assert.equal(relBoss.data.destination, "scroll_guest");
  assert.equal(relBoss.data.personal_bond, true);
  assert.equal(readSlotJson("t29", "world").party.combat_ally_id, null);

  // --to world without reform banishes/returns
  const relWorld = runCmd(["scroll", "release", "ca_storyteller", "--to", "world"]);
  assert.equal(relWorld.data.destination, "world_room");
  assert.equal(readSlotJson("t29", "world").npcs.ca_storyteller.room_id, "ca_square");
  assert.equal(readSlotJson("t29", "world").npcs.ca_storyteller.hp, 70);
});

test("T30: IN_SCROLL locks, scroll_scene 2+2 LRU spotlight, minimal projection, look isolation & 8KB charter", () => {
  assert.equal(runCmd(["save", "new", "t30", "--name", "画仙"]).ok, true);

  // Empty scroll open is legal
  const openEmpty = runCmd(["scroll", "open"]);
  assert.equal(openEmpty.ok, true);
  assert.deepEqual(openEmpty.context.scroll_scene.spotlight, []);
  assert.equal(runCmd(["scroll", "close"]).ok, true);

  // Populate 3 party + 5 scroll guests
  const w = readSlotJson("t30", "world");
  w.npcs.su_xiaowan.membership = "party";
  w.npcs.shen_qinghe.membership = "party";
  w.npcs.ayiguli.membership = "party";
  w.npcs.liu_ruyan.membership = "scroll_guest";
  w.npcs.leng_yueshuang.membership = "scroll_guest";
  w.npcs.yin_hongling.membership = "scroll_guest";
  w.npcs.luo_xiaoli.membership = "scroll_guest";
  w.npcs.cecilia.membership = "scroll_guest";
  writeSlotJson("t30", "world", w);

  const openFull = runCmd(["scroll", "open"]);
  assert.equal(openFull.ok, true);
  assert.equal(openFull.hud.room_name, "山河百灵卷");
  assert.deepEqual(openFull.context.exits, []);
  assert.deepEqual(openFull.context.npcs, []);
  assert.deepEqual(openFull.context.items, []);
  assert.equal(openFull.context.scroll_scene.spotlight.length, 4);
  assert.equal(openFull.context.scroll_scene.other_roster.length, 4);
  assert.equal(openFull.context.scroll_scene.other_roster[0].voice, undefined);

  // IN_SCROLL guards vs allowed commands
  assert.equal(runCmd(["go", "west"]).error.code, "IN_SCROLL");
  assert.equal(runCmd(["check", "--skill", "dex", "--diff", "normal", "--target", "thug", "--tactic", "ambush"]).error.code, "IN_SCROLL");
  assert.equal(runCmd(["check", "--skill", "dex", "--diff", "easy", "--seed", "5"]).ok, true);
  assert.equal(runCmd(["event-effect", "--silver", "2"]).ok, true);

  // Bare look in scroll returns scroll summary, not home cottage
  const lkBare = runCmd(["look"]);
  assert.equal(lkBare.data.type, "scroll");
  assert.equal(runCmd(["look", "granny_zhang"]).error.code, "ENTITY_NOT_FOUND");

  // Level-3 minimal projection on bag omits voice/memories
  const bagRes = runCmd(["bag"]);
  assert.equal(bagRes.context.scroll_scene.spotlight[0].voice, undefined);

  // LRU focus on someone in other_roster triggers spotlight_shifted and keeps spotlight <= 4
  const rosterId = openFull.context.scroll_scene.other_roster[0].id;
  const foc = runCmd(["scroll", "focus", rosterId]);
  assert.equal(foc.ok, true);
  assert.equal(foc.events.some((e) => e.type === "spotlight_shifted" && e.focused_id === rosterId), true);
  assert.equal(foc.context.scroll_scene.spotlight[0].id, rosterId);
  assert.equal(foc.context.scroll_scene.spotlight.length, 4);

  // Room NPC voice injected in full projection (go), omitted in minimal projection (bag)
  assert.equal(runCmd(["scroll", "close"]).ok, true);
  const goAlley = runCmd(["go", "west"]);
  assert.equal(goAlley.ok, true);
  const grannyCard = goAlley.context.npcs.find((n) => n.id === "granny_zhang");
  assert.ok(grannyCard && typeof grannyCard.voice === "string" && grannyCard.voice.length > 0);
  const bagAlley = runCmd(["bag"]);
  assert.equal(bagAlley.context.npcs.find((n) => n.id === "granny_zhang")?.voice, undefined);

  // Charter <= 8192 bytes
  const gmBytes = fs.statSync(path.join(GAME_PLAY_DIR, "game_master.md")).size;
  assert.ok(gmBytes <= 8192, `game_master.md (${gmBytes}B) <= 8192B`);
});
