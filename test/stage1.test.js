import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { loadWorldData } from "../src/data.js";
import { loadConfig } from "../src/config.js";
import { COMMANDS, parseArgs } from "../src/cli.js";
import { ERROR_CODES, EVENT_TYPES } from "../src/errors.js";
import { createRng } from "../src/rng.js";
import { GAME_PLAY_DIR, ROOT_DIR } from "../src/paths.js";

const LLMD_CMD = path.join(GAME_PLAY_DIR, "llmd.cmd");
const LLMD_SH = path.join(GAME_PLAY_DIR, "llmd");
const TEST_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-s1-"));
const TEST_ENV = {
  ...process.env,
  LLMD_LLMD_DIR: path.join(TEST_TMP, ".llmd"),
  LLMD_IMAGE_DIR: path.join(TEST_TMP, "image"),
};

after(() => {
  fs.rmSync(TEST_TMP, { recursive: true, force: true });
});

function runCmd(args, { cwd = GAME_PLAY_DIR, input = undefined } = {}) {
  const res = spawnSync("cmd.exe", ["/c", LLMD_CMD, ...args], {
    cwd,
    input,
    encoding: "utf8",
    env: TEST_ENV,
  });
  return res;
}

test("Static data templates: counts, bilingual anchors, symmetric exits, and cross-references", () => {
  const world = loadWorldData();

  assert.equal(world.regions.length, 5);
  assert.equal(world.routes.length, 4);
  assert.equal(world.rooms.length, 57);
  assert.equal(world.skills.length, 14);
  assert.equal(world.npcs.length, 59);
  assert.equal(world.items.length, 24);
  assert.equal(world.quests.length, 9);
  assert.deepEqual(Object.keys(world.guides).sort(), ["combat", "companion", "memory", "sandbox", "scroll"]);

  const opposite = { north: "south", south: "north", east: "west", west: "east" };
  for (const room of world.rooms) {
    assert.ok(room.name.zh && room.name.en, `room ${room.id} bilingual name`);
    assert.ok(room.desc.zh && room.desc.en, `room ${room.id} bilingual desc`);
    for (const [dir, targetId] of Object.entries(room.exits)) {
      const target = world.roomsById[targetId];
      assert.ok(target, `exit ${room.id}.${dir} -> ${targetId} exists`);
      assert.equal(target.exits[opposite[dir]], room.id, `symmetric exit ${room.id} <-> ${targetId}`);
    }
  }

  for (const npc of world.npcs) {
    assert.ok(npc.name.zh && npc.name.en);
    assert.ok(npc.gender === "male" || npc.gender === "female", `npc ${npc.id} gender`);
    assert.ok(world.roomsById[npc.room_id], `npc ${npc.id} room exists`);
    assert.equal(typeof npc.recruitable, "boolean", `npc ${npc.id} recruitable boolean`);
    assert.equal(typeof npc.capturable, "boolean", `npc ${npc.id} capturable boolean`);
    for (const itemId of npc.merchant_items) {
      assert.ok(world.itemsById[itemId], `merchant item ${itemId} exists`);
    }
    for (const itemId of npc.fav_items || []) {
      assert.ok(world.itemsById[itemId], `fav_item ${itemId} on ${npc.id} exists`);
    }
  }

  for (const quest of world.quests) {
    assert.ok(quest.name.zh && quest.name.en);
    assert.ok(world.npcsById[quest.giver], `quest ${quest.id} giver exists`);
    assert.ok(world.itemsById[quest.item_id], `quest ${quest.id} item exists`);
  }
});

test("Config defaults and RNG determinism under debugMode", () => {
  const cfg = loadConfig();
  assert.equal(cfg.default_language, "zh");
  assert.equal(cfg.enable_improvise_check, true);
  assert.equal(cfg.enable_sandbox_effects, true);
  assert.equal(cfg.sandbox_daily_caps.max_silver_gain, 20);
  assert.equal(cfg.memory_limit_per_entity, 6);
  assert.equal(cfg.max_pinned_memories_per_entity, 2);
  assert.equal(cfg.gm_hint_interval, 8);
  assert.equal(cfg.debug_mode, false);

  const r1 = createRng({ debugMode: true, seed: 42 });
  const r2 = createRng({ debugMode: true, seed: 42 });
  assert.deepEqual([r1.d20(), r1.d20(), r1.d20()], [r2.d20(), r2.d20(), r2.d20()]);
  assert.equal(r1.getTrace().length, 3);
});

test("Enums and 26 subcommands completeness", () => {
  assert.equal(Object.keys(COMMANDS).length, 26);
  assert.equal(Object.keys(ERROR_CODES).length, 41);
  assert.equal(Object.keys(EVENT_TYPES).length, 46);
});

test("CLI entrypoints: llmd.cmd works from both root and game_play CWD, llmd has LF endings", () => {
  const shContent = fs.readFileSync(LLMD_SH, "utf8");
  assert.equal(shContent.includes("\r\n"), false, "game_play/llmd must use LF line endings");

  for (const cwd of [ROOT_DIR, GAME_PLAY_DIR]) {
    const res = runCmd(["guide", "combat"], { cwd });
    assert.equal(res.status, 0, `exit code 0 from ${cwd}`);
    const lines = res.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, 1, "compact single-line JSON output");
    const json = JSON.parse(lines[0]);
    assert.equal(json.ok, true);
    assert.equal(json.active_slot, null);
    assert.equal(json.lang, "zh");
    assert.equal(json.hud, null);
    assert.equal(json.context, null);
    assert.equal(json.data.topic, "combat");
    assert.ok(json.data.title.includes("战斗"));
  }
});

test("Guide topics and soft error protocol (exit code 0)", () => {
  for (const topic of ["combat", "companion", "memory", "sandbox", "scroll"]) {
    const res = runCmd(["guide", topic]);
    assert.equal(res.status, 0);
    const json = JSON.parse(res.stdout.trim());
    assert.equal(json.ok, true);
    assert.equal(json.data.topic, topic);
  }

  const bad = runCmd(["guide", "invalid_topic"]);
  assert.equal(bad.status, 0, "soft error must exit with 0");
  const badJson = JSON.parse(bad.stdout.trim());
  assert.equal(badJson.ok, false);
  assert.equal(badJson.error.code, "INVALID_ARGS");
  assert.ok(badJson.error.usage_hint);
});

test("--help works globally and for all 26 subcommands", () => {
  const globalRes = runCmd(["--help"]);
  assert.equal(globalRes.status, 0);
  const globalJson = JSON.parse(globalRes.stdout.trim());
  assert.equal(globalJson.ok, true);
  assert.equal(globalJson.data.commands.length, 26);

  for (const cmd of Object.keys(COMMANDS)) {
    const res = runCmd([cmd, "--help"]);
    assert.equal(res.status, 0, `${cmd} --help exit 0`);
    const json = JSON.parse(res.stdout.trim());
    assert.equal(json.ok, true);
    assert.equal(json.data.command, cmd);
    assert.ok(json.data.usage);
  }
});

test("parseArgs and --stdin UTF-8 with special characters", () => {
  const parsed = parseArgs(["memory", "add", "--target", "npc:xiaoer", "--pin", "--stdin"]);
  assert.equal(parsed.command, "memory");
  assert.deepEqual(parsed.args, ["add"]);
  assert.equal(parsed.flags.target, "npc:xiaoer");
  assert.equal(parsed.flags.pin, true);
  assert.equal(parsed.flags.stdin, true);

  const payload = '曾赏给店小二"二两碎银" % & | ^ !';
  const res = runCmd(["guide", "memory", "--stdin"], { input: payload });
  assert.equal(res.status, 0);
  const json = JSON.parse(res.stdout.trim());
  assert.equal(json.ok, true);
  assert.equal(json.data.topic, "memory");
});
