import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  appendCliLog,
  formatCommandArgv,
  formatLocalDate,
  formatLocalTimestamp,
  formatLogLine,
} from "../src/logger.js";
import { GAME_PLAY_DIR, ROOT_DIR, resolveLogDir } from "../src/paths.js";

const LLMD_CMD = path.join(GAME_PLAY_DIR, "llmd.cmd");
const INDEX_JS = path.join(ROOT_DIR, "src", "index.js");
const TEST_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "llmd-log-"));

after(() => {
  fs.rmSync(TEST_TMP, { recursive: true, force: true });
});

function runCliCmd(args, envOverrides = {}) {
  return spawnSync("cmd.exe", ["/c", LLMD_CMD, ...args], {
    cwd: GAME_PLAY_DIR,
    encoding: "utf8",
    env: {
      ...process.env,
      ...envOverrides,
    },
  });
}

test("Logger formatting helpers and resolveLogDir behavior", () => {
  const sampleDate = new Date(2026, 11, 4, 9, 5, 7); // 2026-12-04 09:05:07 local
  assert.equal(formatLocalDate(sampleDate), "2026-12-04");
  assert.equal(formatLocalTimestamp(sampleDate), "2026-12-04 09:05:07");

  assert.equal(formatCommandArgv([]), "(no args)");
  assert.equal(formatCommandArgv(null), "(no args)");
  assert.equal(formatCommandArgv(["go", "north"]), "go north");
  assert.equal(
    formatCommandArgv(["memory", "add", "--target", "player", 'hello "world"\r\nline2']),
    'memory add --target player "hello \\"world\\"\\nline2"'
  );

  assert.equal(
    formatLogLine({
      timestamp: "2026-12-04 09:05:07",
      execMs: 4.24,
      totalMs: 142.86,
      ok: true,
      argv: ["go", "north"],
    }),
    "[2026-12-04 09:05:07] exec=4.2ms total=142.9ms ok=true | go north"
  );

  assert.equal(
    formatLogLine({
      timestamp: "2026-12-04 09:05:07",
      execMs: -5,
      totalMs: Number.NaN,
      ok: false,
      errorCode: "INVALID_ARGS",
      argv: ["unknown"],
    }),
    "[2026-12-04 09:05:07] exec=0.0ms total=0.0ms ok=false(INVALID_ARGS) | unknown"
  );

  assert.equal(resolveLogDir({}), path.join(ROOT_DIR, "log"));
  assert.equal(
    resolveLogDir({ LLMD_LLMD_DIR: path.join(TEST_TMP, "custom_llmd") }),
    path.join(TEST_TMP, "custom_llmd", "log")
  );
  assert.equal(
    resolveLogDir({
      LLMD_LLMD_DIR: path.join(TEST_TMP, "custom_llmd"),
      LLMD_LOG_DIR: path.join(TEST_TMP, "explicit_log"),
    }),
    path.join(TEST_TMP, "explicit_log")
  );
});

test("appendCliLog silently ignores unwritable logDir without throwing", () => {
  const blockingFile = path.join(TEST_TMP, "not-a-dir");
  fs.writeFileSync(blockingFile, "blocker", "utf8");
  assert.doesNotThrow(() => {
    appendCliLog({
      argv: ["--help"],
      execMs: 1.5,
      totalMs: 100.0,
      ok: true,
      logDir: path.join(blockingFile, "nested"),
    });
  });
});

test("CLI invocation logs dual timing, status, and single-line escaped args", () => {
  const llmdDir = path.join(TEST_TMP, "cli_llmd");
  const logDir = path.join(TEST_TMP, "cli_logs");
  const todayFile = `${formatLocalDate(new Date())}.log`;
  const logPath = path.join(logDir, todayFile);

  const resHelp = runCliCmd(["--help"], {
    LLMD_LLMD_DIR: llmdDir,
    LLMD_LOG_DIR: logDir,
  });
  assert.equal(resHelp.status, 0);
  const helpJson = JSON.parse(resHelp.stdout);
  assert.equal(helpJson.ok, true);

  const lines1 = fs.readFileSync(logPath, "utf8").trim().split(/\r?\n/);
  assert.equal(lines1.length, 1);
  const m1 = lines1[0].match(
    /^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] exec=(\d+\.\d+)ms total=(\d+\.\d+)ms ok=true \| --help$/
  );
  assert.ok(m1, `Unexpected log line 1: ${lines1[0]}`);
  const exec1 = Number(m1[1]);
  const total1 = Number(m1[2]);
  assert.ok(exec1 >= 0 && total1 >= exec1, `Expected total (${total1}) >= exec (${exec1}) >= 0`);

  const resErr = runCliCmd(["unknown_cmd"], {
    LLMD_LLMD_DIR: llmdDir,
    LLMD_LOG_DIR: logDir,
  });
  assert.equal(resErr.status, 0);
  const errJson = JSON.parse(resErr.stdout);
  assert.equal(errJson.ok, false);

  const lines2 = fs.readFileSync(logPath, "utf8").trim().split(/\r?\n/);
  assert.equal(lines2.length, 2);
  assert.match(
    lines2[1],
    /^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] exec=\d+\.\d+ms total=\d+\.\d+ms ok=false\(INVALID_ARGS\) \| unknown_cmd$/
  );

  // Invoke node directly for multiline argv because cmd.exe /c strips raw newlines from batch args.
  const resMultiline = spawnSync(process.execPath, [INDEX_JS, "memory", "add", "--target", "player", "line1\nline2"], {
    cwd: GAME_PLAY_DIR,
    encoding: "utf8",
    env: {
      ...process.env,
      LLMD_LLMD_DIR: llmdDir,
      LLMD_LOG_DIR: logDir,
    },
  });
  assert.equal(resMultiline.status, 0);
  const lines3 = fs.readFileSync(logPath, "utf8").trim().split(/\r?\n/);
  assert.equal(lines3.length, 3, "Multiline argument must be escaped to a single log line");
  assert.ok(lines3[2].includes('"line1\\nline2"'), `Expected escaped newline in: ${lines3[2]}`);
});

test("Test isolation via LLMD_LLMD_DIR redirects logs away from repo root and repo hygiene files exist", () => {
  const isolatedLlmdDir = path.join(TEST_TMP, "isolated_llmd");
  const env = { ...process.env, LLMD_LLMD_DIR: isolatedLlmdDir };
  delete env.LLMD_LOG_DIR;

  const res = spawnSync("cmd.exe", ["/c", LLMD_CMD, "--help"], {
    cwd: GAME_PLAY_DIR,
    encoding: "utf8",
    env,
  });
  assert.equal(res.status, 0);

  const todayFile = `${formatLocalDate(new Date())}.log`;
  const isolatedLogPath = path.join(isolatedLlmdDir, "log", todayFile);
  assert.ok(fs.existsSync(isolatedLogPath), `Expected isolated log at ${isolatedLogPath}`);

  assert.ok(fs.existsSync(path.join(ROOT_DIR, "log", ".gitkeep")), "log/.gitkeep must exist");
  const gitignore = fs.readFileSync(path.join(ROOT_DIR, ".gitignore"), "utf8");
  assert.ok(gitignore.includes("log/*"), ".gitignore must ignore log/*");
  assert.ok(gitignore.includes("!log/.gitkeep"), ".gitignore must negate !log/.gitkeep");
});
