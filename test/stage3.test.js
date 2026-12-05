import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TEST_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-s3-"));
const TEST_LLMD_DIR = path.join(TEST_TMP, ".llmd");
const TEST_IMAGE_DIR = path.join(TEST_TMP, "image");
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

test("GM charter and multi-client entrypoints exist and respect 8KB limit", () => {
  const agents = fs.readFileSync(path.join(GAME_PLAY_DIR, "AGENTS.md"), "utf8");
  const claude = fs.readFileSync(path.join(GAME_PLAY_DIR, "CLAUDE.md"), "utf8");
  const gemini = fs.readFileSync(path.join(GAME_PLAY_DIR, "GEMINI.md"), "utf8");
  assert.equal(claude, gemini);
  assert.ok(claude.includes("@./AGENTS.md"));
  assert.ok(agents.includes("严禁输出"));
  assert.equal(fs.existsSync(path.join(GAME_PLAY_DIR, "game_master.md")), false);

  const gmBytes = fs.statSync(path.join(GAME_PLAY_DIR, "AGENTS.md")).size;
  assert.ok(gmBytes > 1000 && gmBytes <= 8192, `AGENTS.md size (${gmBytes}B) must be <= 8192B`);
});

test("9-room traversal, look, status, bag, shops, water_flask, and undroppable items", () => {
  const start = runCmd(["save", "new", "t3_play", "--name", "林风"]);
  assert.equal(start.ok, true);

  // Invalid exit
  const noExit = runCmd(["go", "north"]);
  assert.equal(noExit.ok, false);
  assert.equal(noExit.error.code, "NO_EXIT");

  // Traverse to alley -> dojo
  const alley = runCmd(["go", "west"]);
  assert.equal(alley.ok, true);
  assert.equal(alley.context.room_id, "alley");
  assert.ok(alley.context.npcs.some((n) => n.id === "granny_zhang"));

  const lookNpc = runCmd(["look", "granny_zhang"]);
  assert.equal(lookNpc.ok, true);
  assert.equal(lookNpc.data.type, "npc");

  const dojo = runCmd(["go", "west"]);
  assert.equal(dojo.context.room_id, "dojo");

  // Learn 3 special skills from Master Lin + auto-memory
  const learn = runCmd(["talk", "master_lin"]);
  assert.equal(learn.ok, true);
  assert.deepEqual(learn.data.learned_skills, ["tuna_force", "qingyun_sword", "caoshangfei_dodge"]);
  assert.ok(learn.context.memories.some((m) => m.includes("林教头")));

  // Buy iron_sword, equip it, check status & bag
  const buySword = runCmd(["trade", "buy", "iron_sword"]);
  assert.equal(buySword.ok, true);
  assert.equal(buySword.hud.silver, 20);

  const equip = runCmd(["use", "iron_sword"]);
  assert.equal(equip.ok, true);
  assert.equal(equip.data.equipped_weapon, "iron_sword");

  const statusRes = runCmd(["status"]);
  assert.equal(statusRes.ok, true);
  assert.equal(statusRes.data.equipped_weapon, "iron_sword");
  assert.ok(statusRes.data.skills.qingyun_sword.level === 1);

  const bagRes = runCmd(["bag"]);
  assert.equal(bagRes.ok, true);
  assert.ok(bagRes.data.items.some((i) => i.id === "hemp_rope" && i.undroppable));

  // Cannot sell undroppable hemp_rope or water_flask
  const sellRope = runCmd(["trade", "sell", "hemp_rope"]);
  assert.equal(sellRope.ok, false);
  assert.equal(sellRope.error.code, "ITEM_UNDROPPABLE");

  // Water flask food cap 21: currently food >= 21, so drinking only adds +5 jingli, 0 food
  const saveBeforeDrink = loadSave("t3_play");
  const jingliBefore = saveBeforeDrink.player.stats.jingli;
  const foodBefore = saveBeforeDrink.player.stats.food;
  assert.ok(foodBefore >= 21);

  const drinkHigh = runCmd(["use", "water_flask"]);
  assert.equal(drinkHigh.ok, true);
  assert.equal(drinkHigh.data.food_gained, 0);
  assert.equal(drinkHigh.hud.food, foodBefore);
  assert.equal(drinkHigh.data.jingli_gained, Math.min(5, saveBeforeDrink.player.stats.jingli_max - jingliBefore));

  // Refill forbidden in dojo
  const refillFail = runCmd(["use", "water_flask", "--refill"]);
  assert.equal(refillFail.ok, false);
  assert.equal(refillFail.error.code, "ACTION_FORBIDDEN_IN_ROOM");

  // Go to square -> inn, refill flask, buy ration, sell ration for 50%
  runCmd(["go", "north"]); // square
  runCmd(["go", "north"]); // inn
  const refillOk = runCmd(["use", "water_flask", "--refill"]);
  assert.equal(refillOk.ok, true);
  assert.equal(refillOk.data.charges, 3);

  const buyRation = runCmd(["trade", "buy", "ration"]);
  assert.equal(buyRation.ok, true);
  const sellRation = runCmd(["trade", "sell", "ration"]);
  assert.equal(sellRation.ok, true);
  assert.equal(sellRation.data.total_gain, 1);

  // Also test water_flask when food < 21 caps at 21
  const s = loadSave("t3_play");
  s.player.stats.food = 17;
  persistSave("t3_play", s, ["player"]);
  const drinkLow = runCmd(["use", "water_flask"]);
  assert.equal(drinkLow.ok, true);
  assert.equal(drinkLow.hud.food, 21);
  assert.equal(drinkLow.data.food_gained, 4);

  // Inn catalog includes ration, osmanthus_cake, roast_chicken; buy & eat roast_chicken
  const innList = runCmd(["trade", "list"]);
  assert.equal(innList.ok, true);
  assert.deepEqual(
    innList.data.catalog.map((i) => i.id),
    ["ration", "osmanthus_cake", "roast_chicken"]
  );
  const buyChicken = runCmd(["trade", "buy", "roast_chicken"]);
  assert.equal(buyChicken.ok, true);
  const eatChicken = runCmd(["use", "roast_chicken"]);
  assert.equal(eatChicken.ok, true);
  assert.equal(eatChicken.data.food_gained, 79);
  assert.equal(eatChicken.hud.food, 100);
});

test("3 micro-quests concurrent, priority turn-in, and affinity >= 10 perks", () => {
  // Continue with t3_play at inn
  // 1. Accept fetch_water from xiaoer
  const accWater = runCmd(["talk", "xiaoer", "quest"]);
  assert.equal(accWater.ok, true);
  assert.equal(accWater.data.quest_action, "accepted");
  assert.equal(accWater.data.quest.id, "fetch_water");
  assert.equal(accWater.data.quest.item_id, "water_bucket");
  assert.ok(accWater.data.quest.desc.includes("take water_bucket"));

  const statusAfterWater = runCmd(["status"]);
  assert.equal(statusAfterWater.ok, true);
  const fetchStatus = statusAfterWater.data.active_quests.find((q) => q.id === "fetch_water");
  assert.equal(fetchStatus.action_room, "well");
  assert.equal(fetchStatus.item_id, "water_bucket");
  assert.ok(fetchStatus.desc.includes("take water_bucket"));

  // Duplicate same quest_id rejected
  const dupWater = runCmd(["talk", "xiaoer", "quest"]);
  assert.equal(dupWater.ok, false);
  assert.equal(dupWater.error.code, "QUEST_LIMIT_REACHED");

  // Go to pharmacy, accept deliver_herbs concurrently
  runCmd(["go", "south"]); // square
  runCmd(["go", "east"]); // pharmacy
  const accHerbs = runCmd(["talk", "shopkeeper", "quest"]);
  assert.equal(accHerbs.ok, true);
  const herbRecipient = accHerbs.data.quest.recipient;
  assert.ok(["granny_zhang", "master_lin"].includes(herbRecipient));

  // Go to well, verify water_bucket visibility & refill reminder, then draw water_bucket (costs 15 food, 10 jingli, 2 ke)
  const wellGo = runCmd(["go", "east"]); // well
  assert.ok(wellGo.context.items.some((i) => i.id === "water_bucket"));
  const wellLook = runCmd(["look"]);
  assert.ok(wellLook.data.items.some((i) => i.id === "water_bucket"));
  const wellRefill = runCmd(["use", "water_flask", "--refill"]);
  assert.equal(wellRefill.ok, true);
  assert.ok(wellRefill.data.quest_reminder.includes("take water_bucket"));

  const sWell = loadSave("t3_play");
  sWell.player.stats.food = 80;
  sWell.player.stats.jingli = 80;
  persistSave("t3_play", sWell, ["player"]);

  const drawWater = runCmd(["take", "water_bucket"]);
  assert.equal(drawWater.ok, true);
  assert.equal(drawWater.hud.food, 65);
  assert.equal(drawWater.context.items.some((i) => i.id === "water_bucket"), false);

  // Go back to inn and turn in fetch_water
  runCmd(["go", "west"]); // pharmacy
  runCmd(["go", "west"]); // square
  runCmd(["go", "north"]); // inn
  const turnWater = runCmd(["talk", "xiaoer", "quest"]);
  assert.equal(turnWater.ok, true);
  assert.equal(turnWater.data.quest_action, "completed");
  assert.equal(turnWater.data.quest_id, "fetch_water");

  // Go to alley
  runCmd(["go", "south"]); // square
  runCmd(["go", "south"]); // dojo
  const goAlley = runCmd(["go", "east"]); // alley

  // Before accepting find_sewing_kit: full context, look, and ordinary talk expose available_quests; minimal omits it
  const grannyCtxCard = goAlley.context.npcs.find((n) => n.id === "granny_zhang");
  assert.ok(grannyCtxCard?.available_quests?.some((q) => q.id === "find_sewing_kit"));
  if (herbRecipient === "granny_zhang") {
    assert.ok(grannyCtxCard.completable_quests?.some((q) => q.id === "deliver_herbs"));
  } else {
    assert.equal(grannyCtxCard.completable_quests, undefined);
  }

  const lookGranny = runCmd(["look", "granny_zhang"]);
  assert.ok(lookGranny.data.available_quests?.some((q) => q.id === "find_sewing_kit" && q.desc));
  const talkGrannyPre = runCmd(["talk", "granny_zhang"]);
  assert.ok(talkGrannyPre.data.available_quests?.some((q) => q.id === "find_sewing_kit" && q.desc));
  const bagAlley = runCmd(["bag"]);
  assert.equal(bagAlley.context.npcs.find((n) => n.id === "granny_zhang")?.available_quests, undefined);

  if (herbRecipient === "granny_zhang") {
    assert.ok(lookGranny.data.completable_quests?.some((q) => q.id === "deliver_herbs"));
    // Priority turn-in: talk granny_zhang quest turns in deliver_herbs BEFORE accepting find_sewing_kit
    const turnHerb = runCmd(["talk", "granny_zhang", "quest"]);
    assert.equal(turnHerb.ok, true);
    assert.equal(turnHerb.data.quest_action, "completed");
    assert.equal(turnHerb.data.quest_id, "deliver_herbs");
  } else {
    runCmd(["go", "west"]); // dojo
    const lookLin = runCmd(["look", "master_lin"]);
    assert.ok(lookLin.data.completable_quests?.some((q) => q.id === "deliver_herbs"));
    const turnHerb = runCmd(["talk", "master_lin", "quest"]);
    assert.equal(turnHerb.ok, true);
    assert.equal(turnHerb.data.quest_id, "deliver_herbs");
    runCmd(["go", "east"]); // alley
  }

  const accSew = runCmd(["talk", "granny_zhang", "quest"]);
  assert.equal(accSew.ok, true);
  assert.equal(accSew.data.quest_action, "accepted");
  assert.equal(accSew.context.npcs.find((n) => n.id === "granny_zhang")?.available_quests, undefined);
  assert.equal(accSew.context.npcs.find((n) => n.id === "granny_zhang")?.completable_quests, undefined);
  const spawnRoom = accSew.data.quest.spawn_room;
  assert.ok(["square", "well", "inn"].includes(spawnRoom));

  // Pick up sewing_kit from spawnRoom and turn in
  const sPreTake = loadSave("t3_play");
  sPreTake.player.room_id = spawnRoom;
  persistSave("t3_play", sPreTake, ["player"]);
  const takeSew = runCmd(["take", "sewing_kit"]);
  assert.equal(takeSew.ok, true);

  const sAlley = loadSave("t3_play");
  sAlley.player.room_id = "alley";
  // Set affinity >= 10 on granny_zhang, xiaoer, shopkeeper to verify perks
  sAlley.world.npcs.granny_zhang.affinity = 10;
  sAlley.world.npcs.xiaoer.affinity = 10;
  sAlley.world.npcs.shopkeeper.affinity = 10;
  persistSave("t3_play", sAlley, ["player", "world"]);

  const lookAlleyReady = runCmd(["look"]);
  assert.ok(
    lookAlleyReady.context.npcs
      .find((n) => n.id === "granny_zhang")
      ?.completable_quests?.some((q) => q.id === "find_sewing_kit")
  );

  const turnSew = runCmd(["talk", "granny_zhang", "quest"]);
  assert.equal(turnSew.ok, true);
  assert.equal(turnSew.data.quest_id, "find_sewing_kit");
  assert.equal(turnSew.context.npcs.find((n) => n.id === "granny_zhang")?.available_quests, undefined);
  assert.equal(turnSew.context.npcs.find((n) => n.id === "granny_zhang")?.completable_quests, undefined);

  // Ordinary talk granny_zhang -> daily ration gift
  const grannyGift = runCmd(["talk", "granny_zhang"]);
  assert.equal(grannyGift.ok, true);
  assert.ok(grannyGift.events.some((e) => e.type === "affinity_perk" && e.perk === "daily_gift"));

  // Pharmacy 80% discount (4 silver)
  runCmd(["go", "north"]); // pharmacy
  const buyMedDiscount = runCmd(["trade", "buy", "jinchuang_yao"]);
  assert.equal(buyMedDiscount.ok, true);
  assert.equal(buyMedDiscount.data.unit_price, 4);
  assert.ok(buyMedDiscount.events.some((e) => e.type === "affinity_perk"));

  // Inn xiaoer ordinary talk -> temple_intel_known
  runCmd(["go", "west"]); // square
  runCmd(["go", "north"]); // inn
  const intelRes = runCmd(["talk", "xiaoer"]);
  assert.equal(intelRes.ok, true);
  assert.ok(intelRes.events.some((e) => e.type === "affinity_perk" && e.perk === "temple_intel"));
});
