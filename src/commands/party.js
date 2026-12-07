import { getNpcName, getNpcTemplate, isNpcInWorldRoom } from "../data.js";
import { buildSuccessEnvelope } from "../envelope.js";
import { ERROR_CODES, EVENT_TYPES, SoftError } from "../errors.js";
import { addMemoryEntry } from "../memories.js";
import {
  calcRecruitRequirement,
  clearCombatAllyIfInvalid,
  getMembersByZone,
  getPartyMembers,
  MAX_PARTY_SIZE,
  returnNpcToWorldOrGone,
} from "../party.js";
import { buildContext, buildHud, maybeGmHint } from "../presenter.js";
import { sanitizeSpotlight } from "../scroll.js";
import { persistSave } from "../storage.js";

const VALID_STANCES = new Set(["assist", "guard", "support"]);

function formatRosterEntry(id, state, world, worldData, lang) {
  const tpl = getNpcTemplate(world, id, worldData);
  return {
    id,
    name: getNpcName(state, tpl, lang),
    gender: tpl?.gender ?? "male",
    membership: state.membership ?? "world_room",
    hp: state.hp,
    hp_max: state.hp_max,
    neili: state.neili,
    neili_max: state.neili_max,
    effective_level: tpl?.effective_level ?? 0,
    trait: tpl?.trait ?? null,
    alignment_tag: tpl?.alignment_tag ?? "neutral",
    affinity: state.affinity ?? 0,
    obedience: state.obedience ?? null,
    personal_bond: Boolean(state.personal_bond),
  };
}

export function handleParty({ args, flags, save, worldData, config, activeSlot }) {
  const sub = args[0];
  const world = save.world;
  const player = save.player;
  const lang = save.meta.lang === "en" ? "en" : "zh";

  if (!["list", "recruit", "dismiss", "swap", "set-combat", "stance"].includes(sub)) {
    throw new SoftError(
      ERROR_CODES.INVALID_ARGS,
      `Invalid party subcommand: ${sub ?? "(none)"}`,
      "Use: party <list|recruit|dismiss|swap|set-combat|stance>"
    );
  }

  if (world.active_combat && sub !== "list" && sub !== "stance") {
    throw new SoftError(
      ERROR_CODES.IN_COMBAT,
      `Cannot run 'party ${sub}' while in combat.`,
      "Only 'party list' and 'party stance' are allowed during combat."
    );
  }

  if (world.active_scroll && sub === "recruit") {
    throw new SoftError(
      ERROR_CODES.IN_SCROLL,
      "Cannot recruit outside NPCs while inside the scroll.",
      "Use 'scroll close' first."
    );
  }

  if (!world.party) {
    world.party = { combat_ally_id: null, stance: "assist" };
  }

  const events = [];
  let data;

  if (sub === "list") {
    const party = getMembersByZone(world, "party").map(([id, st]) =>
      formatRosterEntry(id, st, world, worldData, lang)
    );
    const scrollGuests = getMembersByZone(world, "scroll_guest").map(([id, st]) =>
      formatRosterEntry(id, st, world, worldData, lang)
    );
    const scrollPrisoners = getMembersByZone(world, "scroll_prison").map(([id, st]) =>
      formatRosterEntry(id, st, world, worldData, lang)
    );
    return buildSuccessEnvelope({
      activeSlot,
      lang,
      hud: buildHud(save, worldData),
      context: buildContext(save, worldData),
      data: {
        combat_ally_id: world.party.combat_ally_id ?? null,
        stance: world.party.stance ?? "assist",
        party,
        scroll_guests: scrollGuests,
        scroll_prisoners: scrollPrisoners,
      },
    });
  } else if (sub === "recruit") {
    const npcId = args[1];
    if (!npcId) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Missing npc_id for 'party recruit'.", "Use: party recruit <npc_id>");
    }
    const npcState = world.npcs?.[npcId];
    const npcTpl = getNpcTemplate(world, npcId, worldData);
    if (npcState?.membership === "scroll_prison") {
      throw new SoftError(
        ERROR_CODES.NPC_NON_RECRUITABLE,
        `Prisoner '${getNpcName(npcState, npcTpl, lang)}' cannot be recruited directly.`,
        "Reform and release them inside the scroll with 'scroll release'."
      );
    }
    if (!isNpcInWorldRoom(npcState, player.room_id) || !npcTpl) {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `NPC '${npcId}' is not present here.`, "Run: look");
    }
    if (!npcTpl.recruitable) {
      throw new SoftError(
        ERROR_CODES.NPC_NON_RECRUITABLE,
        `${getNpcName(npcState, npcTpl, lang)} cannot be recruited.`,
        "Fixed townsfolk and hostile foes cannot be recruited directly."
      );
    }
    const req = calcRecruitRequirement(player, npcState, npcTpl);
    if (!req.allowed) {
      throw new SoftError(
        ERROR_CODES.ALIGNMENT_INCOMPATIBLE,
        `${getNpcName(npcState, npcTpl, lang)} refuses to join due to irreconcilable alignment.`,
        "Match your alignment or build a personal bond."
      );
    }
    if ((npcState.affinity ?? 0) < req.threshold) {
      throw new SoftError(
        ERROR_CODES.AFFINITY_TOO_LOW,
        `${getNpcName(npcState, npcTpl, lang)}'s affinity (${npcState.affinity ?? 0}) is below the required threshold (${req.threshold}).`,
        "Build affinity through talk or gifts first."
      );
    }

    const partyCount = getPartyMembers(world).length;
    const destination = partyCount < MAX_PARTY_SIZE ? "party" : "scroll_guest";
    npcState.membership = destination;
    const npcName = getNpcName(npcState, npcTpl, lang);
    const note =
      lang === "en"
        ? `${npcName} joined your company (${destination === "party" ? "active party" : "scroll guest quarters"}).`
        : `${npcName}应邀同行（${destination === "party" ? "随行小队" : "画卷客居区"}）。`;
    addMemoryEntry(save, `npc:${npcId}`, note, { pin: false, config, lang });
    events.push({
      type: EVENT_TYPES.PARTY_RECRUITED,
      npc_id: npcId,
      npc_name: npcName,
      destination,
    });
    data = { action: "recruit", npc_id: npcId, npc_name: npcName, destination };
  } else if (sub === "dismiss") {
    const npcId = args[1];
    if (!npcId) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Missing npc_id for 'party dismiss'.", "Use: party dismiss <npc_id> [--return]");
    }
    const npcState = world.npcs?.[npcId];
    const npcTpl = getNpcTemplate(world, npcId, worldData);
    const toReturn = Boolean(flags.return);
    const valid = toReturn
      ? Boolean(npcState && (npcState.membership === "party" || npcState.membership === "scroll_guest"))
      : Boolean(npcState && npcState.membership === "party");
    if (!valid || !npcTpl) {
      throw new SoftError(
        ERROR_CODES.ENTITY_NOT_FOUND,
        `NPC '${npcId}' is not in the eligible ${toReturn ? "party or guest quarters" : "party"}.`
      );
    }

    let destination;
    if (toReturn) {
      destination = returnNpcToWorldOrGone(npcId, npcState, npcTpl);
      sanitizeSpotlight(world, worldData, lang);
    } else {
      npcState.membership = "scroll_guest";
      destination = "scroll_guest";
    }
    clearCombatAllyIfInvalid(world, npcId);
    const npcName = getNpcName(npcState, npcTpl, lang);
    events.push({
      type: EVENT_TYPES.PARTY_DISMISSED,
      npc_id: npcId,
      npc_name: npcName,
      destination,
    });
    data = { action: "dismiss", npc_id: npcId, npc_name: npcName, destination };
  } else if (sub === "swap") {
    const guestId = args[1];
    const partyId = args[2] ?? null;
    if (!guestId) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Missing guest_id for 'party swap'.", "Use: party swap <guest_id> [party_id]");
    }
    const guestState = world.npcs?.[guestId];
    const guestTpl = getNpcTemplate(world, guestId, worldData);
    if (!guestState || !guestTpl || guestState.membership !== "scroll_guest") {
      throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `NPC '${guestId}' is not in scroll guest quarters.`);
    }
    const req = calcRecruitRequirement(player, guestState, guestTpl);
    if (!req.allowed) {
      throw new SoftError(
        ERROR_CODES.ALIGNMENT_INCOMPATIBLE,
        `${getNpcName(guestState, guestTpl, lang)} refuses to join the active party due to alignment mismatch.`
      );
    }

    if (!partyId) {
      if (getPartyMembers(world).length >= MAX_PARTY_SIZE) {
        throw new SoftError(
          ERROR_CODES.PARTY_FULL,
          "Active party is already full (3/3).",
          "Specify a party member to swap out: party swap <guest_id> <party_id>"
        );
      }
      guestState.membership = "party";
    } else {
      const partyState = world.npcs?.[partyId];
      if (!partyState || partyState.membership !== "party") {
        throw new SoftError(ERROR_CODES.ENTITY_NOT_FOUND, `NPC '${partyId}' is not in the active party.`);
      }
      partyState.membership = "scroll_guest";
      guestState.membership = "party";
      clearCombatAllyIfInvalid(world, partyId);
    }

    events.push({
      type: EVENT_TYPES.PARTY_SWAPPED,
      guest_id: guestId,
      party_id: partyId,
    });
    data = { action: "swap", guest_id: guestId, party_id: partyId };
  } else if (sub === "set-combat") {
    const targetId = args[1];
    if (!targetId) {
      throw new SoftError(ERROR_CODES.INVALID_ARGS, "Missing target for 'party set-combat'.", "Use: party set-combat <npc_id|none>");
    }
    if (targetId === "none") {
      world.party.combat_ally_id = null;
      data = { action: "set-combat", combat_ally_id: null };
    } else {
      const targetState = world.npcs?.[targetId];
      const m = targetState?.membership ?? "world_room";
      if (!targetState || (m !== "party" && m !== "scroll_prison")) {
        throw new SoftError(
          ERROR_CODES.ENTITY_NOT_FOUND,
          `NPC '${targetId}' must be in the active party or scroll containment to be set as combat ally.`
        );
      }
      world.party.combat_ally_id = targetId;
      data = { action: "set-combat", combat_ally_id: targetId };
    }
  } else if (sub === "stance") {
    const stance = args[1];
    if (!stance || !VALID_STANCES.has(stance)) {
      throw new SoftError(
        ERROR_CODES.INVALID_ARGS,
        `Invalid party stance '${stance ?? "(none)"}'.`,
        "Use: party stance <assist|guard|support>"
      );
    }
    world.party.stance = stance;
    data = { action: "stance", stance };
  }

  player.turn_count = (player.turn_count ?? 0) + 1;
  persistSave(activeSlot, save, ["meta", "player", "world", "memories"], worldData);

  return buildSuccessEnvelope({
    activeSlot,
    lang,
    hud: buildHud(save, worldData),
    context: buildContext(save, worldData),
    events,
    data,
    gmHint: maybeGmHint(player, config, { lang }),
  });
}
