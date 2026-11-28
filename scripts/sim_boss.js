import { loadWorldData } from "../src/data.js";
import { calcHpMax } from "../src/formulas.js";
import { createRng } from "../src/rng.js";
import { resolveNpcStrike, resolvePlayerStrike } from "../src/combat.js";

const worldData = loadWorldData();
const bossTpl = worldData.npcsById.bandit_boss;

function simulateOnce({ skillLevel, potions, tactical, usePerform, rng }) {
  const effForce = Math.floor(skillLevel / 2) + skillLevel;
  const neiliMax = effForce * 10;
  const hpMax = calcHpMax(20, neiliMax);

  const player = {
    attrs: { str: 20, int: 20, con: 20, dex: 20 },
    stats: {
      hp: hpMax,
      hp_max: hpMax,
      neili: neiliMax,
      neili_max: neiliMax,
      jingli: 80,
      jingli_max: 80,
      food: 80,
    },
    skills: {
      basic_force: { level: skillLevel },
      basic_sword: { level: skillLevel },
      basic_dodge: { level: skillLevel },
      tuna_force: { level: skillLevel },
      qingyun_sword: { level: skillLevel },
      caoshangfei_dodge: { level: skillLevel },
    },
    enabled: { force: "tuna_force", sword: "qingyun_sword", dodge: "caoshangfei_dodge" },
    jiali: Math.min(effForce, 5),
    equipped_weapon: "iron_sword",
  };

  const npcState = {
    hp: bossTpl.hp_max,
    hp_max: bossTpl.hp_max,
    neili: bossTpl.neili_max,
    neili_max: bossTpl.neili_max,
  };

  const activeCombat = {
    npc_id: bossTpl.id,
    mode: "kill",
    round: 0,
    player_busy: 0,
    npc_busy: 0,
    boss_cleave_used: false,
    boss_recover_used: false,
    debuff: null,
  };

  if (tactical) {
    // Typical tactical ambush + impaired or ambush upfront
    const dmg = Math.floor(npcState.hp_max * 0.2);
    npcState.hp -= dmg;
    activeCombat.npc_busy = 1;
    activeCombat.debuff = { type: "impaired", penalty: 4, segments_left: 2 };
  }

  let potsLeft = potions;
  let rounds = 0;

  while (player.stats.hp > 0 && npcState.hp > 0 && rounds < 100) {
    rounds += 1;

    // Smart heal when HP < 45%
    if (player.stats.hp < player.stats.hp_max * 0.45 && potsLeft > 0) {
      potsLeft -= 1;
      player.stats.hp = Math.min(player.stats.hp_max, player.stats.hp + 60);
      if (activeCombat.npc_busy > 0) {
        activeCombat.npc_busy -= 1;
      } else {
        resolveNpcStrike({ player, npcState, npcTpl: bossTpl, activeCombat, stance: "normal", rng });
      }
      if (player.stats.hp <= 0) break;
      continue;
    }

    const doPerform = usePerform && skillLevel >= 15 && player.stats.neili >= 25 && activeCombat.npc_busy === 0 && rounds % 3 === 1;
    resolvePlayerStrike({
      player,
      npcState,
      npcTpl: bossTpl,
      activeCombat,
      stance: "normal",
      rng,
      isPerform: doPerform,
    });
    if (npcState.hp <= 0) break;

    if (activeCombat.npc_busy > 0) {
      activeCombat.npc_busy -= 1;
    } else {
      resolveNpcStrike({ player, npcState, npcTpl: bossTpl, activeCombat, stance: "normal", rng });
    }

    if (activeCombat.debuff?.type === "impaired" && rounds % 4 === 0) {
      activeCombat.debuff.segments_left = Math.max(0, activeCombat.debuff.segments_left - 1);
    }
  }

  return { win: npcState.hp <= 0, rounds };
}

function runBenchmark(label, opts, runs = 1000) {
  const rng = createRng({ debugMode: true, seed: 20261128 });
  let wins = 0;
  let totalRounds = 0;
  for (let i = 0; i < runs; i += 1) {
    const res = simulateOnce({ ...opts, rng });
    if (res.win) wins += 1;
    totalRounds += res.rounds;
  }
  const winRate = ((wins / runs) * 100).toFixed(1);
  const avgRounds = (totalRounds / runs).toFixed(1);
  console.log(`${label}: winRate=${winRate}% (${wins}/${runs}), avgRounds=${avgRounds}`);
}

console.log("=== LLMD v0.5.1 Monte Carlo Boss Balance (1000 runs each) ===");
runBenchmark("Lv10 Direct (eff 15, 0 pots)", { skillLevel: 10, potions: 0, tactical: false, usePerform: false });
runBenchmark("Lv12 Tactical + 3 Potions (eff 18)", { skillLevel: 12, potions: 3, tactical: true, usePerform: false });
runBenchmark("Lv15 Direct + Perform + 3 Potions (eff 22)", { skillLevel: 15, potions: 3, tactical: false, usePerform: true });
