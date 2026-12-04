import { EVENT_TYPES } from "./errors.js";
import { calcEffectiveLevel } from "./formulas.js";
import { writeMapSvg } from "./map.js";
import { addMemoryEntry } from "./memories.js";
import { advanceTime } from "./time.js";

export const STANCE_MODS = Object.freeze({
  normal: { pHit: 0, pDmg: 1.0, eDmg: 1.0, eHit: 0, flee: 0 },
  aggro: { pHit: 0.05, pDmg: 1.15, eDmg: 1.15, eHit: 0, flee: 0 },
  defend: { pHit: 0, pDmg: 0.8, eDmg: 0.75, eHit: -0.05, flee: 0 },
  evade: { pHit: -0.05, pDmg: 1.0, eDmg: 1.0, eHit: -0.12, flee: 0.1 },
});

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function getActiveAttackProfile(player, worldData = null) {
  const weaponTpl = player.equipped_weapon ? worldData?.itemsById?.[player.equipped_weapon] : null;
  const weaponAtk = weaponTpl?.atk ?? (player.equipped_weapon === "iron_sword" ? 12 : 0);
  const weaponType = weaponTpl?.weapon_type ?? (player.equipped_weapon === "iron_sword" ? "sword" : null);

  let atkSlot = "sword";
  let atkEff = Math.floor((player.skills?.basic_sword?.level ?? 0) / 2);
  let atkSkillTpl = null;

  if (weaponType === "staff") {
    atkSlot = "magic";
    atkEff = calcEffectiveLevel(player, "magic");
    atkSkillTpl = player.enabled?.magic ? worldData?.skillsById?.[player.enabled.magic] : null;
  } else if (weaponType === "sword") {
    atkSlot = "sword";
    atkEff = calcEffectiveLevel(player, "sword");
    atkSkillTpl = player.enabled?.sword ? worldData?.skillsById?.[player.enabled.sword] : null;
  } else if (player.enabled?.magic && !player.enabled?.sword) {
    atkSlot = "magic";
    atkEff = Math.floor((player.skills?.basic_magic?.level ?? 0) / 2);
  }

  return { atkSlot, atkEff, weaponAtk, atkSkillTpl };
}

export function getPlayerCombatStats(player, worldData = null) {
  const { atkEff, weaponAtk } = getActiveAttackProfile(player, worldData);
  const dodgeEff = calcEffectiveLevel(player, "dodge");
  return { atkEff, weaponAtk, dodgeEff };
}

export function getNpcCombatStats(npcTpl, activeCombat) {
  let eff = npcTpl.effective_level;
  if (activeCombat?.debuff?.type === "impaired" && (activeCombat.debuff.segments_left ?? 0) > 0) {
    eff = Math.max(1, eff - (activeCombat.debuff.penalty ?? 4));
  }
  const dmgMult = activeCombat?.debuff?.type === "unbalanced" ? 0.75 : 1.0;
  return { eff, dmgMult };
}

export function calcHitRate({
  atkEff,
  defEff,
  atkDex = 20,
  defDex = 20,
  stanceHitMod = 0,
  targetBusy = false,
  hungerPenalty = false,
}) {
  const raw =
    0.65 +
    (atkEff - defEff) * 0.03 +
    (atkDex - defDex) * 0.01 +
    stanceHitMod +
    (targetBusy ? 0.25 : 0) +
    (hungerPenalty ? -0.1 : 0);
  return clamp(raw, 0.15, 0.95);
}

export function resolvePlayerStrike({
  player,
  npcState,
  npcTpl,
  activeCombat,
  stance,
  rng,
  isPerform = false,
  worldData = null,
}) {
  const { atkEff, weaponAtk, atkSkillTpl } = getActiveAttackProfile(player, worldData);
  const { eff: npcEff } = getNpcCombatStats(npcTpl, activeCombat);
  const stanceMod = STANCE_MODS[stance] ?? STANCE_MODS.normal;

  const performCfg = isPerform ? atkSkillTpl?.perform : null;
  const performCost = performCfg?.neili_cost ?? 25;
  const performMult = performCfg?.dmg_multiplier ?? 1.8;
  const performBusy = performCfg?.busy_rounds ?? 1;

  if (isPerform) {
    player.stats.neili = Math.max(0, player.stats.neili - performCost);
  }
  const actualJiali = Math.min(player.jiali ?? 0, player.stats.neili);
  player.stats.neili -= actualJiali;

  const hunger = player.stats.food <= 0;
  const targetBusy = (activeCombat?.npc_busy ?? 0) > 0;
  const hitRate = calcHitRate({
    atkEff,
    defEff: npcEff,
    atkDex: player.attrs.dex,
    defDex: 20,
    stanceHitMod: stanceMod.pHit,
    targetBusy,
    hungerPenalty: hunger,
  });

  const hit = rng.next("player_hit") < hitRate;
  let damage = 0;

  if (hit) {
    const scaleAttr = atkSkillTpl?.scaling_attr ?? "str";
    const attrVal = player.attrs?.[scaleAttr] ?? player.attrs.str;
    const baseDmg =
      4 +
      Math.floor(atkEff * 0.8) +
      Math.floor((attrVal - 10) * 0.5) +
      weaponAtk +
      Math.floor(actualJiali * 0.8);
    const dmgMult = stanceMod.pDmg * (hunger ? 0.8 : 1.0) * (isPerform ? performMult : 1.0);
    const variance = rng.range(0.9, 1.1, "player_dmg_var");
    damage = Math.max(3, Math.floor((baseDmg - Math.floor(npcEff * 0.35)) * dmgMult * variance));
    npcState.hp = Math.max(0, npcState.hp - damage);
  }

  if (isPerform && activeCombat) {
    activeCombat.npc_busy = performBusy;
  }

  return {
    actor: "player",
    action: isPerform ? "perform" : "attack",
    hit,
    damage,
    jiali_used: actualJiali,
    npc_hp: npcState.hp,
  };
}

export function resolveNpcStrike({
  player,
  npcState,
  npcTpl,
  activeCombat,
  stance,
  rng,
  extraHitMod = 0,
  guardMitigation = false,
}) {
  const { dodgeEff } = getPlayerCombatStats(player);
  const { eff: npcEff, dmgMult: debuffDmgMult } = getNpcCombatStats(npcTpl, activeCombat);
  const stanceMod = STANCE_MODS[stance] ?? STANCE_MODS.normal;

  let bossSkill = null;
  let cleaveMult = 1.0;

  if (npcTpl.boss_skills && activeCombat) {
    const rec = npcTpl.boss_skills.recover;
    if (
      rec &&
      npcState.hp < npcState.hp_max * rec.hp_ratio_below &&
      !activeCombat.boss_recover_used &&
      npcState.neili >= rec.neili_cost &&
      rng.next("boss_recover") < rec.chance
    ) {
      npcState.neili -= rec.neili_cost;
      const before = npcState.hp;
      npcState.hp = Math.min(npcState.hp_max, npcState.hp + rec.heal_hp);
      activeCombat.boss_recover_used = true;
      return {
        actor: "npc",
        boss_skill: "recover",
        hit: false,
        damage: 0,
        heal: npcState.hp - before,
        jiali_used: 0,
        npc_hp: npcState.hp,
        player_hp: player.stats.hp,
      };
    }

    const clv = npcTpl.boss_skills.cleave;
    if (
      clv &&
      npcState.hp < npcState.hp_max * clv.hp_ratio_below &&
      !activeCombat.boss_cleave_used &&
      npcState.neili >= clv.neili_cost
    ) {
      npcState.neili -= clv.neili_cost;
      activeCombat.boss_cleave_used = true;
      bossSkill = "cleave";
      cleaveMult = clv.dmg_multiplier;
    }
  }

  const reserve = npcTpl.jiali_reserve_neili ?? 0;
  let actualJiali = 0;
  if ((npcTpl.default_jiali ?? 0) > 0 && npcState.neili > reserve) {
    actualJiali = Math.min(npcTpl.default_jiali, npcState.neili - reserve);
    npcState.neili -= actualJiali;
  }

  const hitRate = calcHitRate({
    atkEff: npcEff,
    defEff: dodgeEff,
    atkDex: 20,
    defDex: player.attrs.dex,
    stanceHitMod: stanceMod.eHit + extraHitMod,
    targetBusy: (activeCombat?.player_busy ?? 0) > 0,
    hungerPenalty: false,
  });

  const hit = rng.next("npc_hit") < hitRate;
  let damage = 0;
  let guardShared = 0;

  if (hit) {
    const baseDmg =
      4 +
      Math.floor(npcEff * 0.8) +
      Math.floor((20 - 10) * 0.5) +
      (npcTpl.weapon_atk ?? 0) +
      Math.floor(actualJiali * 0.8);
    const dmgMult = stanceMod.eDmg * debuffDmgMult * cleaveMult;
    const variance = rng.range(0.9, 1.1, "npc_dmg_var");
    const rawDamage = Math.max(3, Math.floor((baseDmg - Math.floor(dodgeEff * 0.35)) * dmgMult * variance));
    if (guardMitigation && rawDamage > 0) {
      guardShared = Math.floor(rawDamage * 0.25);
      damage = rawDamage - guardShared;
    } else {
      damage = rawDamage;
    }
    player.stats.hp = Math.max(0, player.stats.hp - damage);
  }

  return {
    actor: "npc",
    boss_skill: bossSkill,
    hit,
    damage,
    ...(guardShared > 0 ? { guard_shared: guardShared } : {}),
    jiali_used: actualJiali,
    npc_hp: npcState.hp,
    player_hp: player.stats.hp,
  };
}

export function resolveAllyStrike({
  allyState,
  allyTpl,
  npcState,
  npcTpl,
  activeCombat,
  rng,
}) {
  const allyEff = allyTpl?.effective_level ?? 0;
  const { eff: npcEff } = getNpcCombatStats(npcTpl, activeCombat);
  const actualJiali = Math.min(allyTpl?.default_jiali ?? 0, allyState.neili ?? 0);
  allyState.neili = Math.max(0, (allyState.neili ?? 0) - actualJiali);

  const hitRate = calcHitRate({
    atkEff: allyEff,
    defEff: npcEff,
    atkDex: 20,
    defDex: 20,
    targetBusy: (activeCombat?.npc_busy ?? 0) > 0,
  });

  const hit = rng.next("ally_hit") < hitRate;
  let damage = 0;
  if (hit) {
    const baseDmg =
      4 +
      Math.floor(allyEff * 0.8) +
      5 +
      (allyTpl?.weapon_atk ?? 0) +
      Math.floor(actualJiali * 0.8);
    const variance = rng.range(0.9, 1.1, "ally_dmg_var");
    damage = Math.max(3, Math.floor((baseDmg - Math.floor(npcEff * 0.35)) * 0.65 * variance));
    npcState.hp = Math.max(0, npcState.hp - damage);
  }

  return {
    hit,
    damage,
    jiali_used: actualJiali,
    npc_hp: npcState.hp,
  };
}

export function calcEnemySplashDamage({ allyTpl, npcTpl, activeCombat, rng }) {
  const { eff: npcEff, dmgMult: debuffDmgMult } = getNpcCombatStats(npcTpl, activeCombat);
  const allyEff = allyTpl?.effective_level ?? 0;
  const baseDmg = 4 + Math.floor(npcEff * 0.8) + 5 + (npcTpl?.weapon_atk ?? 0);
  const variance = rng.range(0.9, 1.1, "ally_splash_var");
  const single = Math.max(3, Math.floor((baseDmg - Math.floor(allyEff * 0.35)) * debuffDmgMult * variance));
  return Math.max(1, Math.floor(single * 0.5));
}

export function calcFleeRate({ player, npcTpl, activeCombat, stance }) {
  const { dodgeEff } = getPlayerCombatStats(player);
  const { eff: npcEff } = getNpcCombatStats(npcTpl, activeCombat);
  const stanceMod = STANCE_MODS[stance] ?? STANCE_MODS.normal;
  const raw =
    0.5 +
    (dodgeEff - npcEff) * 0.03 +
    (player.attrs.dex - 20) * 0.015 +
    stanceMod.flee +
    ((activeCombat?.npc_busy ?? 0) > 0 ? 0.25 : 0);
  return clamp(raw, 0.2, 0.9);
}

export function restoreNpcFull(npcState, npcTpl) {
  npcState.hp = npcTpl.hp_max;
  npcState.neili = npcTpl.neili_max;
}

export function grantMasterLinDailySpar(save, npcState, npcTpl) {
  if (!npcState.daily_spar_done && npcTpl.daily_spar_rewards) {
    npcState.daily_spar_done = true;
    const rewards = { ...npcTpl.daily_spar_rewards };
    save.player.exp += rewards.exp;
    save.player.potential += rewards.potential;
    return rewards;
  }
  return null;
}

export function handlePlayerDefeatedRescued({ save, npcState, npcTpl, worldData, config }) {
  const lang = save.meta.lang === "en" ? "en" : "zh";
  save.world.active_combat = null;
  restoreNpcFull(npcState, npcTpl);

  const currentRoom = worldData.roomsById[save.player.room_id];
  const currentRegionId = currentRoom?.region_id ?? save.meta.region_id ?? "pingan";
  const currentRegion = worldData.regionsById?.[currentRegionId];
  const rescueRoomId = currentRegion?.rescue_room ?? "home";
  const rescueRoom = worldData.roomsById[rescueRoomId];
  const rescueRoomName = rescueRoom ? (rescueRoom.name[lang] ?? rescueRoom.name.zh) : rescueRoomId;

  save.player.room_id = rescueRoomId;
  if (Array.isArray(save.player.explored_rooms) && !save.player.explored_rooms.includes(rescueRoomId)) {
    save.player.explored_rooms.push(rescueRoomId);
  }
  save.player.stats.hp = Math.max(1, Math.floor(save.player.stats.hp_max * 0.2));
  save.player.stats.neili = 0;
  for (const npc of Object.values(save.world.npcs || {})) {
    if (npc.membership === "party") {
      npc.hp = Math.max(npc.hp, Math.max(1, Math.floor(npc.hp_max * 0.2)));
    }
  }

  const silverLost = Math.floor(save.player.silver * 0.3);
  save.player.silver = Math.max(0, save.player.silver - silverLost);

  const timeRes = advanceTime(save.world, save.player, 16, { inCombat: false, worldData });

  const npcName = npcTpl.name[lang] ?? npcTpl.name.zh;
  const note =
    lang === "en"
      ? `Defeated by ${npcName}, rescued back to ${rescueRoomName} (-${silverLost} silver).`
      : `死斗败于${npcName}手下，重伤被抬回${rescueRoomName}（损失 ${silverLost} 银）。`;
  addMemoryEntry(save, "player", note, { pin: false, config, lang });
  addMemoryEntry(save, `npc:${npcTpl.id}`, note, { pin: false, config, lang });

  writeMapSvg(worldData, save.player.explored_rooms, save.player.room_id, lang);

  return [
    ...timeRes.events,
    {
      type: EVENT_TYPES.PLAYER_DEFEATED_RESCUED,
      npc_id: npcTpl.id,
      rescue_room: rescueRoomId,
      silver_lost: silverLost,
      detail: note,
    },
  ];
}
