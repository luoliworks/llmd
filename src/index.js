import { performance } from "node:perf_hooks";
import { loadConfig } from "./config.js";
import { appendCliLog } from "./logger.js";
import { loadWorldData } from "./data.js";
import { COMMANDS, parseArgs, readStdinUtf8 } from "./cli.js";
import { handleCheck } from "./commands/check.js";
import {
  handleEnable,
  handleExert,
  handleJiali,
  handleRest,
  handleTrain,
} from "./commands/cultivation.js";
import { handleEventEffect } from "./commands/event_effect.js";
import { handleBag, handleGo, handleLook, handleStatus } from "./commands/explore.js";
import { handleFight } from "./commands/fight.js";
import { handleGift } from "./commands/gift.js";
import { handleTake, handleTrade, handleUse } from "./commands/items.js";
import { handleLang } from "./commands/lang.js";
import { handleMemory } from "./commands/memory.js";
import { handleParty } from "./commands/party.js";
import { handleSave } from "./commands/save.js";
import { handleScroll } from "./commands/scroll.js";
import { handleTalk } from "./commands/talk.js";
import { handleTimefmt, handleTravel, handleWorld } from "./commands/world.js";
import { buildErrorEnvelope, buildSuccessEnvelope, writeEnvelope } from "./envelope.js";
import { ERROR_CODES, SoftError } from "./errors.js";
import { buildContext, buildHud } from "./presenter.js";
import { createRng } from "./rng.js";
import { CURRENT_SCHEMA_VERSION, loadSave, readActiveSlot, readSaveMeta, saveExists } from "./storage.js";

function buildHelpData(command) {
  if (!command) {
    return {
      overview: "LLMD CLI v0.7.5 (26 subcommands)",
      commands: Object.entries(COMMANDS).map(([name, meta]) => ({
        name,
        group: meta.group,
        usage: meta.usage,
        description: meta.description,
      })),
    };
  }
  const meta = COMMANDS[command];
  if (!meta) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Unknown command: ${command}`,
      "Run --help to list all 26 available subcommands."
    );
  }
  return {
    command,
    ...meta,
  };
}

function getActiveContextMeta(config, worldData = null) {
  const activeSlot = readActiveSlot();
  if (activeSlot && saveExists(activeSlot)) {
    const metaInfo = readSaveMeta(activeSlot);
    if (!metaInfo?.compatible) {
      return {
        activeSlot,
        save: null,
        incompatible: true,
        schemaVersion: metaInfo?.meta?.schema_version ?? "unknown",
        lang: metaInfo?.meta?.lang === "en" ? "en" : (config.default_language === "en" ? "en" : "zh"),
      };
    }
    const save = loadSave(activeSlot, { worldData, config });
    return {
      activeSlot,
      save,
      incompatible: false,
      lang: save.meta.lang === "en" ? "en" : "zh",
    };
  }
  return {
    activeSlot: null,
    save: null,
    incompatible: false,
    lang: config.default_language === "en" ? "en" : "zh",
  };
}

function handleGuide({ args, config, worldData }) {
  const topic = args[0];
  const validTopics = Object.keys(worldData.guides);
  if (!topic || !validTopics.includes(topic)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid or missing guide topic: ${topic ?? "(none)"}`,
      `Use one of: ${validTopics.map((t) => `guide ${t}`).join(", ")}`
    );
  }
  const { activeSlot, save, lang } = getActiveContextMeta(config, worldData);
  const entry = worldData.guides[topic];
  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: save ? buildHud(save, worldData) : null,
    context: save ? buildContext(save, worldData) : null,
    data: {
      topic,
      title: entry.title[lang],
      content: entry.content[lang],
    },
  });
}

export async function runCli(argv = process.argv.slice(2)) {
  const execStart = performance.now();
  let logOk = false;
  let logErrorCode = null;

  try {
    const config = loadConfig();
    const worldData = loadWorldData();

    let activeMeta = {
      activeSlot: null,
      save: null,
      lang: config.default_language === "en" ? "en" : "zh",
    };

    try {
      activeMeta = getActiveContextMeta(config, worldData);
      const parsed = parseArgs(argv);
      const { command, args, flags } = parsed;

      const seed = config.debug_mode && flags.seed !== undefined ? Number(flags.seed) : null;
      if (config.debug_mode && flags.seed !== undefined && !Number.isFinite(seed)) {
        throw new SoftError(
          ERROR_CODES.INVALID_ARGS,
          `Invalid --seed value: ${flags.seed}`,
          "Provide an integer seed when debug_mode is true."
        );
      }
      const rng = createRng({ debugMode: config.debug_mode, seed });

      if (flags.help || !command) {
        const helpData = buildHelpData(command);
        const env = buildSuccessEnvelope({
          activeSlot: null,
          lang: activeMeta.lang,
          hud: null,
          context: null,
          data: helpData,
          debug: config.debug_mode ? { rng_seeded: rng.seeded, seed: rng.seed } : null,
        });
        writeEnvelope(env);
        logOk = true;
        return;
      }

      if (!COMMANDS[command]) {
        throw new SoftError(
          ERROR_CODES.INVALID_ARGS,
          `Unknown subcommand: ${command}`,
          "Run --help to list all 26 available subcommands."
        );
      }

      if (flags.stdin) {
        flags._stdinText = await readStdinUtf8();
      }

      let env;
      if (command === "guide") {
        env = handleGuide({ args, config, worldData });
      } else if (command === "save") {
        env = handleSave({ args, flags, config, worldData });
      } else if (activeMeta.incompatible) {
        throw new SoftError(
          ERROR_CODES.SAVE_VERSION_INCOMPATIBLE,
          `Active save slot '${activeMeta.activeSlot}' uses incompatible schema version '${activeMeta.schemaVersion}' (requires ${CURRENT_SCHEMA_VERSION}).`,
          "Create a new save with: save new [slot_id] --name \"<name>\" or delete the old slot with: save delete <slot_id> --confirm"
        );
      } else if (command === "lang") {
        env = handleLang({ args, config, worldData });
      } else if (!activeMeta.save) {
        throw new SoftError(
          ERROR_CODES.NO_ACTIVE_SAVE,
          "No active save slot selected. Create or load a save first.",
          "Run: save list or save new [slot_id] --name \"<name>\""
        );
      } else {
        const ctx = {
          args,
          flags,
          save: activeMeta.save,
          activeSlot: activeMeta.activeSlot,
          worldData,
          config,
          rng,
        };
        switch (command) {
          case "look":
            env = handleLook(ctx);
            break;
          case "go":
            env = handleGo(ctx);
            break;
          case "world":
            env = handleWorld(ctx);
            break;
          case "travel":
            env = handleTravel(ctx);
            break;
          case "timefmt":
            env = handleTimefmt(ctx);
            break;
          case "status":
            env = handleStatus(ctx);
            break;
          case "bag":
            env = handleBag(ctx);
            break;
          case "use":
            env = handleUse(ctx);
            break;
          case "take":
            env = handleTake(ctx);
            break;
          case "trade":
            env = handleTrade(ctx);
            break;
          case "talk":
            env = handleTalk(ctx);
            break;
          case "gift":
            env = handleGift(ctx);
            break;
          case "party":
            env = handleParty(ctx);
            break;
          case "scroll":
            env = handleScroll(ctx);
            break;
          case "enable":
            env = handleEnable(ctx);
            break;
          case "jiali":
            env = handleJiali(ctx);
            break;
          case "rest":
            env = handleRest(ctx);
            break;
          case "exert":
            env = handleExert(ctx);
            break;
          case "train":
            env = handleTrain(ctx);
            break;
          case "fight":
            env = handleFight(ctx);
            break;
          case "check":
            env = handleCheck(ctx);
            break;
          case "event-effect":
            env = handleEventEffect(ctx);
            break;
          case "memory":
            env = handleMemory(ctx);
            break;
          default:
            throw new SoftError(
              ERROR_CODES.INVALID_ARGS,
              `Subcommand '${command}' will be implemented in an upcoming stage.`,
              COMMANDS[command].usage
            );
        }
      }

      if (config.debug_mode) {
        env.debug = {
          ...(env.debug || {}),
          rng_seeded: rng.seeded,
          seed: rng.seed,
          trace: rng.getTrace(),
        };
      }
      writeEnvelope(env);
      logOk = Boolean(env?.ok);
      logErrorCode = env?.ok ? null : (env?.error?.code ?? null);
    } catch (err) {
      if (err instanceof SoftError) {
        writeEnvelope(
          buildErrorEnvelope(err, {
            activeSlot: activeMeta.activeSlot,
            lang: activeMeta.lang,
            hud: activeMeta.save ? buildHud(activeMeta.save, worldData) : null,
            context: activeMeta.save ? buildContext(activeMeta.save, worldData) : null,
          })
        );
        logOk = false;
        logErrorCode = err.code ?? "SOFT_ERROR";
        process.exitCode = 0;
        return;
      }
      logOk = false;
      logErrorCode = "UNEXPECTED_ERROR";
      process.stderr.write(`${err?.stack || err}\n`);
      process.exitCode = 1;
    }
  } finally {
    const endNow = performance.now();
    appendCliLog({
      argv,
      execMs: endNow - execStart,
      totalMs: endNow,
      ok: logOk,
      errorCode: logErrorCode,
    });
  }
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith("index.js") || process.argv[1].endsWith("index.mjs"));

if (isDirectRun) {
  await runCli();
}
