import { ERROR_CODES, SoftError } from "./errors.js";

const BOOLEAN_FLAGS = new Set(["help", "h", "stdin", "pin", "confirm", "refill", "carriage", "return"]);

export const COMMANDS = Object.freeze({
  save: {
    group: "save_lang",
    usage: "save <list|new|load|copy|delete|reset> [args]",
    description: "Manage save slots (list, create, load, snapshot copy, delete, reset).",
    options: ["--name <name>", "--gender <male|female>", "--attrs <str,int,con,dex>", "--lang <zh|en>", "--stdin", "--confirm"],
  },
  lang: {
    group: "save_lang",
    usage: "lang <zh|en>",
    description: "Switch active save language and redraw map.svg / world_map.svg / ascii_map.",
    options: [],
  },
  timefmt: {
    group: "save_lang",
    usage: "timefmt <shichen|clock|auto>",
    description: "Switch virtual time calendar display format (0 Ke, allowed in combat).",
    options: [],
  },
  look: {
    group: "perception_move",
    usage: "look [target_id]",
    description: "Inspect current room, exits, NPCs, ground items, or a specific target.",
    options: [],
  },
  go: {
    group: "perception_move",
    usage: "go <north|south|east|west>",
    description: "Move to an adjacent room (advances 1 Ke, costs 1 Food and 1 Jingli).",
    options: [],
  },
  world: {
    group: "perception_move",
    usage: "world",
    description: "Inspect five-city Silk Road status, adjacent-fog world_ascii_map, and refresh world_map.svg.",
    options: [],
  },
  travel: {
    group: "perception_move",
    usage: "travel <region_id> [--carriage]",
    description: "Travel from a city gate/post road to an adjacent region on foot or by hired carriage.",
    options: ["--carriage"],
  },
  status: {
    group: "perception_move",
    usage: "status",
    description: "Show attributes, dynamic stats, skills, enabled slots, jiali, and player memories.",
    options: [],
  },
  bag: {
    group: "perception_move",
    usage: "bag",
    description: "Show silver, equipped weapon, regular items, flask charges, and quest items.",
    options: [],
  },
  train: {
    group: "cultivation",
    usage: "train <meditate|practice> [--skill <skill_id>] [--shichen <1-6>]",
    description: "Meditate to raise/refill Neili or practice skills with potential in can_train rooms.",
    options: ["--skill <skill_id>", "--shichen <1-6>"],
  },
  enable: {
    group: "cultivation",
    usage: "enable <force|sword|dodge|magic> <skill_id|none>",
    description: "Enable or clear a special martial art or spell in a slot; clamps jiali on force change.",
    options: [],
  },
  jiali: {
    group: "cultivation",
    usage: "jiali <value>",
    description: "Set Neili infusion per active strike (0 to effective Neigong level).",
    options: [],
  },
  rest: {
    group: "cultivation",
    usage: "rest",
    description: "Rest for 2 shichen (16 Ke): 3 taels full restore at Inn, or free nap where allowed.",
    options: [],
  },
  exert: {
    group: "cultivation",
    usage: "exert recover",
    description: "Circulate Qi outside combat to heal 35 HP for 15 Neili (requires tuna_force enabled).",
    options: [],
  },
  use: {
    group: "interaction_combat",
    usage: "use <item_id> [--refill]",
    description: "Equip weapon, consume medicine/rations, drink from flask, or refill flask.",
    options: ["--refill"],
  },
  take: {
    group: "interaction_combat",
    usage: "take <item_id>",
    description: "Pick up a ground item or draw well water (take water_bucket at well).",
    options: [],
  },
  trade: {
    group: "interaction_combat",
    usage: "trade <list|buy|sell> [item_id] [qty]",
    description: "Inspect merchant inventory or buy/sell items in the current room.",
    options: [],
  },
  talk: {
    group: "interaction_combat",
    usage: "talk <npc_id> [quest [quest_id]] [--affinity <-3..+3>]",
    description: "Converse with an NPC, adjust conversational affinity, learn arts, trigger perks, or accept/turn in quests.",
    options: ["--affinity <-3..+3>"],
  },
  gift: {
    group: "interaction_combat",
    usage: "gift <npc_id> <item_id>",
    description: "Give a consumable or item to an NPC or companion to raise affinity/obedience or heal injuries.",
    options: [],
  },
  party: {
    group: "interaction_combat",
    usage: "party <list|recruit|dismiss|swap|set-combat|stance> [args]",
    description: "Manage your 3-member companion party, guest transfers, combat ally, and synergy stance.",
    options: ["--return"],
  },
  scroll: {
    group: "interaction_combat",
    usage: "scroll <open|close|focus|capture|spar|release> [args]",
    description: "Enter/exit the Scroll of Myriad Spirits, capture NPCs, tame prisoners, or release bonds.",
    options: ["--focus <npc_id>", "--to <guest|party|world>"],
  },
  fight: {
    group: "interaction_combat",
    usage: "fight <npc_id> [--mode <spar|kill>] [--stance <aggro|defend|evade>] [--action <attack|perform|exert|flee>]",
    description: "Start or continue segmented combat (3-5 exchanges per segment).",
    options: ["--mode <spar|kill>", "--stance <aggro|defend|evade>", "--action <attack|perform|exert|flee>"],
  },
  check: {
    group: "sandbox_aux",
    usage: "check --skill <attr|skill_id> --diff <easy|normal|hard> [--target <npc_id> --tactic <ambush|impaired|unbalanced>] [--cost <neili:n|jingli:n>]",
    description: "Execute a TRPG d20 check or tactical outsmarting maneuver against an eligible NPC.",
    options: ["--skill <attr|skill>", "--diff <easy|normal|hard>", "--target <npc_id>", "--tactic <ambush|impaired|unbalanced>", "--cost <neili:n|jingli:n>"],
  },
  "event-effect": {
    group: "sandbox_aux",
    usage: "event-effect [--silver <n>] [--hp <n>] [--neili <n>] [--affinity <npc:n>] [--flag <k=v>]",
    description: "Apply capped sandbox rewards/penalties and sb_-prefixed story flags.",
    options: ["--silver <n>", "--hp <n>", "--neili <n>", "--affinity <npc:n>", "--flag <k=v>"],
  },
  memory: {
    group: "sandbox_aux",
    usage: "memory add --target <entity_id> [--pin] [--stdin] <text>",
    description: "Record a concise Jianghu chronicle entry for player, npc:<id>, or room:<id>.",
    options: ["--target <id>", "--pin", "--stdin"],
  },
  guide: {
    group: "sandbox_aux",
    usage: "guide <combat|sandbox|memory>",
    description: "Read detailed rules module for combat, sandbox checks, or memory management.",
    options: [],
  },
});

/**
 * Parse CLI arguments into { command, positional, flags }.
 */
export function parseArgs(argv) {
  const tokens = Array.from(argv);
  const positional = [];
  const flags = Object.create(null);

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === "-h" || token === "--help") {
      flags.help = true;
      continue;
    }
    if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        const val = token.slice(eqIdx + 1);
        flags[key] = BOOLEAN_FLAGS.has(key) ? val !== "false" : val;
        continue;
      }
      const key = token.slice(2);
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
        continue;
      }
      const next = tokens[i + 1];
      if (next === undefined || next.startsWith("--")) {
        throw new SoftError(
          ERROR_CODES.INVALID_ARGS,
          `Missing value for option --${key}.`,
          `Provide a value after --${key}.`
        );
      }
      flags[key] = next;
      i += 1;
      continue;
    }
    positional.push(token);
  }

  const command = positional.length > 0 ? positional[0] : null;
  const args = positional.slice(1);
  return { command, args, flags };
}

/**
 * Read complete UTF-8 text from standard input (used by --stdin).
 */
export async function readStdinUtf8() {
  if (process.stdin.isTTY) {
    return "";
  }
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk);
  }
  return Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
}
