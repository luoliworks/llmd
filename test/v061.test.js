import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const TMP_BASE = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-v061-"));
const TEST_LLMD_DIR = path.join(TMP_BASE, ".llmd");
const TEST_IMAGE_DIR = path.join(TMP_BASE, "image");
process.env.LLMD_LLMD_DIR = TEST_LLMD_DIR;
process.env.LLMD_IMAGE_DIR = TEST_IMAGE_DIR;

const { handlePlayerDefeatedRescued } = await import("../src/combat.js");
const { loadConfig } = await import("../src/config.js");
const { loadWorldData } = await import("../src/data.js");
const { renderAsciiMap } = await import("../src/map.js");
const { ROOT_DIR } = await import("../src/paths.js");
const { loadSave, persistSave } = await import("../src/storage.js");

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

function displayWidth(str) {
  let width = 0;
  for (const ch of str) {
    const code = ch.codePointAt(0);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      width += 2;
    } else {
      width += 1;
    }
  }
  return width;
}

test.beforeEach(() => {
  fs.rmSync(TEST_LLMD_DIR, { recursive: true, force: true });
  fs.rmSync(TEST_IMAGE_DIR, { recursive: true, force: true });
});

test("T12: 0.5.1->0.6.1 save migration, boss_defeated lock, and 5-city travel", () => {
  assert.equal(runCmd(["save", "new", "t12", "--name", "行者"]).ok, true);

  // Downgrade save to 0.5.1 shape (remove region_id, time_format, explored_regions, and ambient NPCs)
  const meta = readSlotJson("t12", "meta");
  meta.schema_version = "0.5.1";
  delete meta.region_id;
  delete meta.time_format;
  writeSlotJson("t12", "meta", meta);

  const player = readSlotJson("t12", "player");
  delete player.explored_regions;
  writeSlotJson("t12", "player", player);

  const world = readSlotJson("t12", "world");
  for (const id of Object.keys(world.npcs)) {
    if (/^(ca|ty|kc|scar)_/.test(id)) delete world.npcs[id];
  }
  writeSlotJson("t12", "world", world);

  // save list tolerates legacy meta and triggers migration
  const listRes = runCmd(["save", "list"]);
  assert.equal(listRes.ok, true);
  assert.equal(listRes.data.saves[0].region_id, "pingan");

  const migratedMeta = readSlotJson("t12", "meta");
  const migratedPlayer = readSlotJson("t12", "player");
  const migratedWorld = readSlotJson("t12", "world");
  assert.equal(migratedMeta.schema_version, "0.6.2");
  assert.equal(migratedMeta.region_id, "pingan");
  assert.equal(migratedMeta.time_format, "shichen");
  assert.deepEqual(migratedPlayer.explored_regions, ["pingan"]);
  assert.equal(Object.keys(migratedWorld.npcs).length, loadWorldData().npcs.length);

  // Move to road via west_street; try go west at road (hints travel changan), try travel changan before boss_defeated
  assert.equal(runCmd(["go", "west"]).ok, true); // alley
  assert.equal(runCmd(["go", "west"]).ok, true); // dojo
  assert.equal(runCmd(["go", "north"]).ok, true); // square
  assert.equal(runCmd(["go", "west"]).ok, true); // west_street
  assert.equal(runCmd(["go", "west"]).ok, true); // road

  const pinganGateNoExit = runCmd(["go", "west"]);
  assert.equal(pinganGateNoExit.ok, false);
  assert.equal(pinganGateNoExit.error.code, "NO_EXIT");
  assert.ok(pinganGateNoExit.error.usage_hint.includes("travel changan"));

  const locked = runCmd(["travel", "changan"]);
  assert.equal(locked.ok, false);
  assert.equal(locked.error.code, "REGION_LOCKED");

  // Unknown region returns INVALID_ARGS without leaking hidden city IDs
  const unknown = runCmd(["travel", "atlantis"]);
  assert.equal(unknown.ok, false);
  assert.equal(unknown.error.code, "INVALID_ARGS");
  assert.equal(unknown.error.usage_hint.includes("scarborough"), false);

  // Already in pingan
  const sameReg = runCmd(["travel", "pingan"]);
  assert.equal(sameReg.ok, false);
  assert.equal(sameReg.error.code, "ALREADY_IN_REGION");

  // Unlock boss_defeated and travel across all 5 cities to Scarborough
  const w2 = readSlotJson("t12", "world");
  w2.flags.boss_defeated = true;
  writeSlotJson("t12", "world", w2);
  const p2 = readSlotJson("t12", "player");
  p2.silver = 200;
  p2.stats.food = 100;
  p2.stats.jingli = 100;
  writeSlotJson("t12", "player", p2);

  const toCa = runCmd(["travel", "changan", "--carriage"]);
  assert.equal(toCa.ok, true);
  assert.equal(toCa.context.region_id, "changan");
  assert.equal(toCa.context.room_id, "ca_east_gate");
  assert.equal(toCa.hud.silver, 192);
  assert.equal(toCa.events.some((e) => e.type === "region_discovered"), true);
  assert.equal(toCa.events.some((e) => e.type === "region_traveled"), true);

  // Gate go hint suggests travel
  const gateNoExit = runCmd(["go", "east"]);
  assert.equal(gateNoExit.ok, false);
  assert.equal(gateNoExit.error.code, "NO_EXIT");
  assert.ok(gateNoExit.error.usage_hint.includes("travel pingan"));

  // Walk across changan -> tianyuan -> kings_city -> scarborough
  for (const dir of ["west", "west", "west", "west"]) assert.equal(runCmd(["go", dir]).ok, true);
  assert.equal(runCmd(["travel", "tianyuan"]).ok, true);
  for (const dir of ["west", "west", "west", "west"]) assert.equal(runCmd(["go", dir]).ok, true);
  assert.equal(runCmd(["travel", "kings_city"]).ok, true);
  for (const dir of ["west", "west", "west", "west"]) assert.equal(runCmd(["go", dir]).ok, true);
  const toScar = runCmd(["travel", "scarborough"]);
  assert.equal(toScar.ok, true);
  assert.equal(toScar.context.region_id, "scarborough");
  assert.equal(toScar.context.region_theme, "western_fantasy");
});

test("T13: World fog-of-war anti-spoiler, dual SVG lifecycle, 56-room symmetry, and 22 ambient NPCs", () => {
  const worldData = loadWorldData();
  const opp = { north: "south", south: "north", east: "west", west: "east" };

  // Validate all 57 rooms across 5 regions
  assert.equal(worldData.rooms.length, 57);
  const byRegion = new Map();
  for (const room of worldData.rooms) {
    assert.ok(room.region_id);
    if (!byRegion.has(room.region_id)) byRegion.set(room.region_id, []);
    byRegion.get(room.region_id).push(room);
    for (const [dir, tid] of Object.entries(room.exits)) {
      const target = worldData.roomsById[tid];
      assert.ok(target);
      assert.equal(target.region_id, room.region_id);
      assert.equal(target.exits[opp[dir]], room.id);
    }
  }
  assert.equal(byRegion.size, 5);
  for (const [regId, list] of byRegion.entries()) {
    const coords = new Set();
    for (const r of list) {
      const ck = `${r.coord.x},${r.coord.y}`;
      assert.equal(coords.has(ck), false, `coord overlap in ${regId}: ${ck}`);
      coords.add(ck);
    }
    const allIds = list.map((r) => r.id);
    const zhMap = renderAsciiMap(worldData, allIds, allIds[0], "zh");
    const enMap = renderAsciiMap(worldData, allIds, allIds[0], "en");
    const expectedLines = regId === "pingan" ? 5 : 9;
    assert.equal(zhMap.split("\n").length, expectedLines, `zh lines in ${regId}`);
    assert.equal(enMap.split("\n").length, expectedLines, `en lines in ${regId}`);
    for (const line of zhMap.split("\n")) {
      assert.ok(displayWidth(line) <= 72, `zh ascii_map line too wide in ${regId}: ${displayWidth(line)}`);
    }
  }

  // Validate world fog & SVG lifecycle
  assert.equal(runCmd(["save", "new", "t13", "--name", "探险家"]).ok, true);
  const wRes = runCmd(["world"]);
  assert.equal(wRes.ok, true);
  assert.equal(wRes.data.world_ascii_map, "[?] === [?] === [?] === [长安] === [*平安镇*]");
  const unrevealed = wRes.data.regions.filter((r) => !r.revealed);
  assert.equal(unrevealed.length, 3);
  for (const u of unrevealed) {
    assert.equal(u.id, undefined);
    assert.equal(u.name, undefined);
    assert.equal(u.theme, undefined);
    assert.equal(u.level_hint, undefined);
  }
  assert.equal(fs.existsSync(path.join(TEST_IMAGE_DIR, "map.svg")), true);
  assert.equal(fs.existsSync(path.join(TEST_IMAGE_DIR, "world_map.svg")), true);

  // Ambient NPCs: 22 new, all support look/talk and reject fight with NON_COMBAT_NPC
  const ambientNpcs = worldData.npcs.filter((n) => n.role === "ambient");
  assert.equal(ambientNpcs.length, 22);
  const p = readSlotJson("t13", "player");
  p.room_id = "ca_square";
  writeSlotJson("t13", "player", p);
  assert.equal(runCmd(["look", "ca_storyteller"]).ok, true);
  assert.equal(runCmd(["talk", "ca_storyteller"]).ok, true);
  const fightAmb = runCmd(["fight", "ca_storyteller"]);
  assert.equal(fightAmb.ok, false);
  assert.equal(fightAmb.error.code, "NON_COMBAT_NPC");

  // Delete active save cleans up both SVGs
  assert.equal(runCmd(["save", "delete", "t13", "--confirm"]).ok, true);
  assert.equal(fs.existsSync(path.join(TEST_IMAGE_DIR, "map.svg")), false);
  assert.equal(fs.existsSync(path.join(TEST_IMAGE_DIR, "world_map.svg")), false);
});

test("T14: Carriage silver check, travel_exhausted anti-softlock, no jingli recovery, and cross-city rescue", () => {
  assert.equal(runCmd(["save", "new", "t14", "--name", "行旅"]).ok, true);
  const p = readSlotJson("t14", "player");
  p.room_id = "road";
  p.silver = 2;
  p.stats.food = 5;
  p.stats.jingli = 5;
  p.stats.hp = 40;
  writeSlotJson("t14", "player", p);
  const w = readSlotJson("t14", "world");
  w.flags.boss_defeated = true;
  writeSlotJson("t14", "world", w);

  // Insufficient silver for carriage -> rejected, stays put
  const noSilver = runCmd(["travel", "changan", "--carriage"]);
  assert.equal(noSilver.ok, false);
  assert.equal(noSilver.error.code, "INSUFFICIENT_RESOURCE");
  assert.equal(readSlotJson("t14", "player").room_id, "road");

  // On foot with low food/jingli -> succeeds with travel_exhausted, hp >= 1, jingli stays 0
  // Deficit: (25-5) + (20-5) = 35 -> floor(35/2) = 17 damage -> 40 - 17 = 23 HP
  const exh = runCmd(["travel", "changan"]);
  assert.equal(exh.ok, true);
  assert.equal(exh.context.room_id, "ca_east_gate");
  const exhEvent = exh.events.find((e) => e.type === "travel_exhausted");
  assert.ok(exhEvent);
  assert.equal(exhEvent.hp_loss, 17);
  const afterP = readSlotJson("t14", "player");
  assert.equal(afterP.stats.hp, 23);
  assert.equal(afterP.stats.food, 0);
  assert.equal(afterP.stats.jingli, 0);

  // Cross-city rescue_room check via handlePlayerDefeatedRescued
  const worldData = loadWorldData();
  const config = loadConfig();
  const cases = [
    ["ca_square", "ca_pharmacy"],
    ["ty_bazaar", "ty_teahouse"],
    ["kc_royal_square", "kc_cathedral"],
    ["scar_harbor", "scar_inn"],
  ];
  for (const [roomId, expectedRescue] of cases) {
    const save = loadSave("t14", { worldData, config });
    save.player.room_id = roomId;
    save.player.stats.hp = 0;
    const bossTpl = worldData.npcsById.bandit_boss;
    const bossState = save.world.npcs.bandit_boss;
    const evs = handlePlayerDefeatedRescued({ save, npcState: bossState, npcTpl: bossTpl, worldData, config });
    assert.equal(save.player.room_id, expectedRescue);
    assert.equal(evs.some((e) => e.type === "player_defeated_rescued" && e.rescue_room === expectedRescue), true);
    persistSave("t14", save, ["meta", "player", "world", "memories"], worldData);
  }
});

test("T15: Dual calendar timefmt switching, total_ke=33/96 alignment, and dynamic memory timestamps", () => {
  assert.equal(runCmd(["save", "new", "t15", "--name", "历法"]).ok, true);
  assert.equal(runCmd(["memory", "add", "--target", "player", "初入江湖。"]).ok, true);

  // total_ke = 33 -> 辰时二刻 / 08:15
  const clockZh = runCmd(["timefmt", "clock"]);
  assert.equal(clockZh.ok, true);
  assert.ok(clockZh.hud.time.includes("08:15"));
  assert.ok(clockZh.context.memories[0].includes("08:15"));

  assert.equal(runCmd(["lang", "en"]).ok, true);
  const clockEn = runCmd(["look"]);
  assert.ok(clockEn.hud.time.includes("Mar 1 · 08:15"));
  assert.ok(clockEn.context.memories[0].includes("Mar 1 08:15"));

  // auto: pingan (wuxia) -> shichen; kings_city (western_fantasy) -> clock
  const autoPingan = runCmd(["timefmt", "auto"]);
  assert.ok(autoPingan.hud.time.includes("Chen Q2"));

  const p = readSlotJson("t15", "player");
  p.room_id = "kc_royal_square";
  writeSlotJson("t15", "player", p);
  const autoKc = runCmd(["look"]);
  assert.ok(autoKc.hud.time.includes("Mar 1 · 08:15"));

  // Rollover at total_ke = 96 -> Mar 2 00:00 / 3月2日 00:00
  const w = readSlotJson("t15", "world");
  w.time = { year: 1, month: 3, day: 2, shichen: 0, ke: 1, total_ke: 96 };
  writeSlotJson("t15", "world", w);
  const day2En = runCmd(["look"]);
  assert.ok(day2En.hud.time.includes("Mar 2 · 00:00"));
  const day2Shichen = runCmd(["timefmt", "shichen"]);
  assert.ok(day2Shichen.hud.time.includes("M3 D2 · Zi Q1"));
});
