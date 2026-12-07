import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

const TMP_BASE = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-v075-b1-"));
const TEST_LLMD_DIR = path.join(TMP_BASE, ".llmd");
const TEST_IMAGE_DIR = path.join(TMP_BASE, "image");
process.env.LLMD_LLMD_DIR = TEST_LLMD_DIR;
process.env.LLMD_IMAGE_DIR = TEST_IMAGE_DIR;

const { ROOT_DIR } = await import("../src/paths.js");
const { loadWorldData } = await import("../src/data.js");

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

test("T24: 0.7.5 init, spirit_scroll dual-theme, legacy bypass, functional NPCs, gift, alignment & auto-pin demotion", () => {
  // 1. Create new 0.7.5 save & verify HUD, spirit_scroll, alignment
  const created = runCmd(["save", "new", "b1", "--name", "林风"]);
  assert.equal(created.ok, true);
  assert.equal(created.hud.alignment, 0);
  assert.equal(created.hud.alignment_label, "中立");
  assert.equal(created.hud.party_count, 0);
  assert.equal(created.hud.scroll_prison, "0/1");
  assert.equal(created.hud.scroll_guest, 0);

  const bagZh = runCmd(["bag"]);
  assert.equal(bagZh.ok, true);
  assert.equal(bagZh.data.items.some((i) => i.id === "spirit_scroll" && i.name === "山河百灵卷" && i.undroppable), true);

  // use spirit_scroll returns friendly soft error
  const useScroll = runCmd(["use", "spirit_scroll"]);
  assert.equal(useScroll.ok, false);
  assert.equal(useScroll.error.code, "INVALID_ARGS");
  assert.ok(useScroll.error.usage_hint.includes("scroll open"));

  // Western fantasy region renders Grimoire of Echoes / 回响魔典
  const pKc = readSlotJson("b1", "player");
  pKc.room_id = "kc_royal_square";
  writeSlotJson("b1", "player", pKc);
  assert.equal(runCmd(["bag"]).data.items.find((i) => i.id === "spirit_scroll").name, "回响魔典");
  assert.equal(runCmd(["lang", "en"]).ok, true);
  assert.equal(runCmd(["bag"]).data.items.find((i) => i.id === "spirit_scroll").name, "Grimoire of Echoes");
  assert.equal(runCmd(["lang", "zh"]).ok, true);

  // 2. Female companion spar works in Ping'an square without mentor daily rewards
  const pSq = readSlotJson("b1", "player");
  pSq.room_id = "square";
  pSq.stats.hp = 500;
  pSq.stats.hp_max = 500;
  pSq.skills.basic_sword.level = 20;
  writeSlotJson("b1", "player", pSq);
  const sparWan = runCmd(["fight", "su_xiaowan", "--mode", "spar", "--seed", "7"]);
  assert.equal(sparWan.ok, true);
  assert.equal(readSlotJson("b1", "player").exp, 0);

  // 3. Functional NPCs: granny_zhang daily_gift_done perk coexists with gift +2 (daily_player_gift_done)
  const wG = readSlotJson("b1", "world");
  wG.active_combat = null;
  wG.npcs.granny_zhang.affinity = 10;
  writeSlotJson("b1", "world", wG);
  const pAlley = readSlotJson("b1", "player");
  pAlley.room_id = "alley";
  pAlley.inventory.push({ id: "iron_sword", qty: 1 }, { id: "jinchuang_yao", qty: 2 });
  pAlley.equipped_weapon = "iron_sword";
  writeSlotJson("b1", "player", pAlley);

  const perkRes = runCmd(["talk", "granny_zhang"]);
  assert.equal(perkRes.events.some((e) => e.type === "affinity_perk" && e.perk === "daily_gift"), true);

  // Gift to granny_zhang still succeeds (+2 affinity)
  const giftGranny = runCmd(["gift", "granny_zhang", "ration"]);
  assert.equal(giftGranny.ok, true);
  assert.equal(giftGranny.data.affinity_delta, 2);
  assert.equal(giftGranny.data.affinity, 12);
  assert.equal(runCmd(["gift", "granny_zhang", "ration"]).error.code, "DAILY_GIFT_DONE");

  // Undroppable & sole equipped weapon rejected with ITEM_UNDROPPABLE
  assert.equal(runCmd(["gift", "su_xiaowan", "hemp_rope"]).error.code, "ENTITY_NOT_FOUND");
  assert.equal(runCmd(["gift", "granny_zhang", "hemp_rope"]).error.code, "ITEM_UNDROPPABLE");
  assert.equal(runCmd(["gift", "granny_zhang", "iron_sword"]).error.code, "ITEM_UNDROPPABLE");

  // Spare weapon gift (qty >= 2) works without altering NPC weapon_atk
  const pSq2 = readSlotJson("b1", "player");
  pSq2.room_id = "square";
  pSq2.inventory.find((i) => i.id === "iron_sword").qty += 1; // now qty=2
  writeSlotJson("b1", "player", pSq2);
  const giftSword = runCmd(["gift", "su_xiaowan", "iron_sword"]);
  assert.equal(giftSword.ok, true);
  assert.equal(giftSword.data.affinity_delta, 2);

  // Favorite item gives +4
  const pWell = readSlotJson("b1", "player");
  pWell.room_id = "well";
  writeSlotJson("b1", "player", pWell);
  const giftFav = runCmd(["gift", "shen_qinghe", "jinchuang_yao"]);
  assert.equal(giftFav.ok, true);
  assert.equal(giftFav.data.favorite, true);
  assert.equal(giftFav.data.affinity_delta, 4);

  // 4. Hostile world_room NPC blocks gift and talk --affinity
  const pRoad = readSlotJson("b1", "player");
  pRoad.room_id = "road";
  writeSlotJson("b1", "player", pRoad);
  assert.equal(runCmd(["gift", "thug", "ration"]).error.code, "COMBAT_MODE_FORBIDDEN");
  assert.equal(runCmd(["talk", "thug", "--affinity", "2"]).error.code, "COMBAT_MODE_FORBIDDEN");

  // 5. Alignment gains: +5 per mob template per day, +15 for Boss + regional +12 prestige, +2 quest
  const pKill = readSlotJson("b1", "player");
  pKill.room_id = "road";
  pKill.skills.basic_sword.level = 40;
  pKill.stats.hp = 1000;
  pKill.stats.hp_max = 1000;
  writeSlotJson("b1", "player", pKill);
  for (let i = 0; i < 6; i += 1) {
    const f = runCmd(["fight", "thug", "--mode", "kill", "--seed", String(10 + i)]);
    if (!f.context.active_combat) break;
  }
  assert.equal(readSlotJson("b1", "player").alignment, 5);

  // Respawn thug same day & kill again -> no second +5 alignment same day
  const wResp = readSlotJson("b1", "world");
  wResp.npcs.thug.alive = true;
  wResp.npcs.thug.hp = 90;
  writeSlotJson("b1", "world", wResp);
  for (let i = 0; i < 6; i += 1) {
    const f = runCmd(["fight", "thug", "--mode", "kill", "--seed", String(20 + i)]);
    if (!f.context.active_combat) break;
  }
  assert.equal(readSlotJson("b1", "player").alignment, 5);

  // Fill player pinned memories to 2 before defeating bandit_boss -> system auto-pin demotes oldest without PIN_LIMIT_EXCEEDED
  assert.equal(runCmd(["memory", "add", "--target", "player", "--pin", "旧置顶1"]).ok, true);
  assert.equal(runCmd(["memory", "add", "--target", "player", "--pin", "旧置顶2"]).ok, true);
  assert.equal(runCmd(["memory", "add", "--target", "player", "--pin", "手动超限"]).error.code, "PIN_LIMIT_EXCEEDED");

  const pBoss = readSlotJson("b1", "player");
  pBoss.room_id = "temple";
  writeSlotJson("b1", "player", pBoss);
  const wanBeforeBoss = readSlotJson("b1", "world").npcs.su_xiaowan.affinity;
  for (let i = 0; i < 12; i += 1) {
    const f = runCmd(["fight", "bandit_boss", "--mode", "kill", "--seed", String(50 + i)]);
    if (!f.context.active_combat) break;
  }
  assert.equal(readSlotJson("b1", "world").flags.boss_defeated, true);
  assert.equal(readSlotJson("b1", "player").alignment, 20); // 5 + 15
  assert.equal(readSlotJson("b1", "world").npcs.su_xiaowan.affinity, wanBeforeBoss + 12);
  const pinnedMems = readSlotJson("b1", "memories").player.filter((m) => m.pinned);
  assert.equal(pinnedMems.length, 2);
  assert.ok(pinnedMems.some((m) => m.text.includes("独眼刀客")));

  // 6. Legacy save bypass: even with active.json pointing to 0.6.3 save, --help / guide / save list / new / delete work
  const metaLegacy = readSlotJson("b1", "meta");
  metaLegacy.schema_version = "0.6.3";
  writeSlotJson("b1", "meta", metaLegacy);

  assert.equal(runCmd(["--help"]).ok, true);
  assert.equal(runCmd(["guide", "combat"]).ok, true);
  assert.equal(runCmd(["look"]).error.code, "SAVE_VERSION_INCOMPATIBLE");
  const listLegacy = runCmd(["save", "list"]);
  assert.equal(listLegacy.ok, true);
  assert.equal(listLegacy.data.saves[0].compatible, false);

  assert.equal(runCmd(["save", "new", "b2", "--name", "新侠"]).ok, true);
  assert.equal(runCmd(["save", "delete", "b1", "--confirm"]).ok, true);

  // save reset --confirm resets alignment, active_scroll, party, and keeps spirit_scroll
  const pMod = readSlotJson("b2", "player");
  pMod.alignment = 40;
  writeSlotJson("b2", "player", pMod);
  const rst = runCmd(["save", "reset", "--confirm"]);
  assert.equal(rst.ok, true);
  assert.equal(rst.hud.alignment, 0);
  assert.equal(readSlotJson("b2", "world").active_scroll, null);

  // 7. 5 high-level western male companions & loadSave() auto-backfill for existing saves
  const expectedHighMale = [
    ["huo_liancheng", "ty_east_street", 36],
    ["garand", "kc_knight_hall", 44],
    ["aldric", "kc_mage_tower", 46],
    ["soren", "scar_rune_shop", 48],
    ["cassius", "scar_cove", 54],
  ];
  const worldData = loadWorldData();
  const wBackfill = readSlotJson("b2", "world");
  for (const [id, roomId, lvl] of expectedHighMale) {
    assert.ok(wBackfill.npcs[id], `missing ${id}`);
    assert.equal(wBackfill.npcs[id].room_id, roomId);
    const tpl = worldData.npcsById[id];
    assert.equal(tpl.effective_level, lvl);
    assert.equal(tpl.recruitable, true);
    assert.equal(tpl.capturable, true);
    assert.deepEqual(tpl.allowed_modes, ["spar"]);
  }
  delete wBackfill.npcs.cassius;
  writeSlotJson("b2", "world", wBackfill);
  const pCove = readSlotJson("b2", "player");
  pCove.room_id = "scar_cove";
  writeSlotJson("b2", "player", pCove);
  const lookCove = runCmd(["look"]);
  assert.equal(lookCove.ok, true);
  const cassiusCard = lookCove.context.npcs.find((n) => n.id === "cassius");
  assert.ok(cassiusCard);
  assert.equal(cassiusCard.gender, "male");

  // 8. Player & NPC gender support (save new --gender, status, hud, save list, save reset, legacy fallback)
  assert.equal(
    runCmd(["save", "new", "g_bad", "--name", "错性", "--gender", "other"]).error.code,
    "INVALID_ARGS"
  );
  const femNew = runCmd(["save", "new", "g_fem", "--name", "林若雪", "--gender", "female"]);
  assert.equal(femNew.ok, true);
  assert.equal(femNew.hud.player_gender, "female");
  assert.equal(femNew.context.npcs.length, 0);

  const stFem = runCmd(["status"]);
  assert.equal(stFem.data.gender, "female");

  const listFem = runCmd(["save", "list"]);
  const femEntry = listFem.data.saves.find((s) => s.slot_id === "g_fem");
  assert.equal(femEntry.player_gender, "female");

  const rstFem = runCmd(["save", "reset", "--confirm"]);
  assert.equal(rstFem.ok, true);
  assert.equal(rstFem.hud.player_gender, "female");

  // Missing gender in player.json falls back cleanly to "male"
  const pFem = readSlotJson("g_fem", "player");
  delete pFem.gender;
  writeSlotJson("g_fem", "player", pFem);
  assert.equal(runCmd(["status"]).data.gender, "male");

  // Default save without --gender defaults to "male"
  const defNew = runCmd(["save", "new", "g_def", "--name", "张无忌"]);
  assert.equal(defNew.ok, true);
  assert.equal(defNew.hud.player_gender, "male");

  // Room look, look <npc_id>, and ordinary talk expose NPC gender
  assert.equal(runCmd(["go", "west"]).context.npcs.find((n) => n.id === "granny_zhang")?.gender, "female");
  assert.equal(runCmd(["look"]).data.npcs.find((n) => n.id === "granny_zhang")?.gender, "female");
  runCmd(["go", "west"]); // dojo
  assert.equal(runCmd(["go", "north"]).context.npcs.find((n) => n.id === "su_xiaowan")?.gender, "female");
  assert.equal(runCmd(["look", "su_xiaowan"]).data.gender, "female");
  assert.equal(runCmd(["talk", "su_xiaowan"]).data.gender, "female");
});
