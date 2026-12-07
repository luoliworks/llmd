import fs from "node:fs";
import path from "node:path";
import { resolveLogDir } from "./paths.js";

function pad2(n) {
  return String(n).padStart(2, "0");
}

export function formatLocalDate(date = new Date()) {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

export function formatLocalTimestamp(date = new Date()) {
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());
  return `${formatLocalDate(date)} ${hours}:${minutes}:${seconds}`;
}

export function formatCommandArgv(argv) {
  if (!Array.isArray(argv) || argv.length === 0) {
    return "(no args)";
  }
  return argv
    .map((raw) => {
      const str = String(raw);
      if (str === "" || /[\s"'\\]/.test(str)) {
        const escaped = str
          .replace(/\\/g, "\\\\")
          .replace(/"/g, '\\"')
          .replace(/\r\n|\r|\n/g, "\\n");
        return `"${escaped}"`;
      }
      return str;
    })
    .join(" ");
}

function formatMs(value) {
  const num = Number(value);
  const clamped = Number.isFinite(num) ? Math.max(0, num) : 0;
  return clamped.toFixed(1);
}

export function formatLogLine({ timestamp, execMs, totalMs, ok, errorCode = null, argv }) {
  const execStr = formatMs(execMs);
  const totalStr = formatMs(totalMs);
  const status = ok ? "ok=true" : (errorCode ? `ok=false(${errorCode})` : "ok=false");
  return `[${timestamp}] exec=${execStr}ms total=${totalStr}ms ${status} | ${formatCommandArgv(argv)}`;
}

export function appendCliLog({
  argv,
  execMs,
  totalMs,
  ok,
  errorCode = null,
  now = new Date(),
  logDir = resolveLogDir(),
}) {
  try {
    fs.mkdirSync(logDir, { recursive: true });
    const filePath = path.join(logDir, `${formatLocalDate(now)}.log`);
    const line = formatLogLine({
      timestamp: formatLocalTimestamp(now),
      execMs,
      totalMs,
      ok,
      errorCode,
      argv,
    });
    fs.appendFileSync(filePath, `${line}\n`, "utf8");
  } catch {
    // Silent fallback: logging must never throw or pollute stdout/stderr.
  }
}
