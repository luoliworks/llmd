import { loadConfig } from "./config.js";
import { loadWorldData } from "./data.js";
import { COMMANDS, parseArgs, readStdinUtf8 } from "./cli.js";
import { buildErrorEnvelope, buildSuccessEnvelope, writeEnvelope } from "./envelope.js";
import { ERROR_CODES, SoftError } from "./errors.js";
import { createRng } from "./rng.js";

const STAGE1_UNIMPLEMENTED_SAVE_OR_LANG = new Set(["save", "lang"]);

function buildHelpData(command) {
  if (!command) {
    return {
      overview: "LLMD CLI v0.5.1 (20 subcommands)",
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
      "Run --help to list all 20 available subcommands."
    );
  }
  return {
    command,
    ...meta,
  };
}

function handleGuide({ args, config, world }) {
  const topic = args[0];
  const validTopics = Object.keys(world.guides);
  if (!topic || !validTopics.includes(topic)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid or missing guide topic: ${topic ?? "(none)"}`,
      `Use one of: ${validTopics.map((t) => `guide ${t}`).join(", ")}`
    );
  }
  const entry = world.guides[topic];
  const lang = config.default_language === "en" ? "en" : "zh";
  return buildSuccessEnvelope({
    activeSlot: null,
    lang,
    hud: null,
    context: null,
    data: {
      topic,
      title: entry.title[lang],
      content: entry.content[lang],
      bilingual: entry,
    },
  });
}

export async function runCli(argv = process.argv.slice(2)) {
  const config = loadConfig();
  const world = loadWorldData();
  const lang = config.default_language === "en" ? "en" : "zh";

  let parsed;
  try {
    parsed = parseArgs(argv);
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
        lang,
        hud: null,
        context: null,
        data: helpData,
        debug: config.debug_mode ? { rng_seeded: rng.seeded, seed: rng.seed } : null,
      });
      writeEnvelope(env);
      return;
    }

    if (!COMMANDS[command]) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Unknown subcommand: ${command}`,
        "Run --help to list all 20 subcommands."
      );
    }

    if (flags.stdin) {
      const stdinText = await readStdinUtf8();
      flags._stdinText = stdinText;
    }

    if (command === "guide") {
      const env = handleGuide({ args, config, world });
      if (config.debug_mode) {
        env.debug = { rng_seeded: rng.seeded, seed: rng.seed, trace: rng.getTrace() };
      }
      writeEnvelope(env);
      return;
    }

    if (STAGE1_UNIMPLEMENTED_SAVE_OR_LANG.has(command)) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Subcommand '${command}' will be implemented in Stage 2.`,
        COMMANDS[command].usage
      );
    }

    throw new SoftError(
      ERROR_CODES.NO_ACTIVE_SAVE,
      "No active save slot selected. Create or load a save first.",
      "Run: save list or save new [slot_id] --name \"<name>\""
    );
  } catch (err) {
    if (err instanceof SoftError) {
      writeEnvelope(buildErrorEnvelope(err, { activeSlot: null, lang }));
      process.exitCode = 0;
      return;
    }
    process.stderr.write(`${err?.stack || err}\n`);
    process.exitCode = 1;
  }
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith("index.js") || process.argv[1].endsWith("index.mjs"));

if (isDirectRun) {
  await runCli();
}
