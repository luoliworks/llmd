/**
 * Shared derived stat and progression formulas (GDD Appendix A.1 & Section 4.2).
 */

export function calcEffectiveLevel(player, slot) {
  const basicId = `basic_${slot}`;
  const basicLvl = player.skills?.[basicId]?.level ?? 0;
  const specialId = player.enabled?.[slot] ?? null;
  const specialLvl = specialId ? (player.skills?.[specialId]?.level ?? 0) : 0;
  return Math.floor(basicLvl / 2) + specialLvl;
}

export function calcMaxNeiliCap(player) {
  return Math.max(30, calcEffectiveLevel(player, "force") * 10);
}

export function calcHpMax(con, neiliMax) {
  return 45 + con * 2 + Math.floor(neiliMax / 2);
}

export function calcJingliMax(con) {
  return 60 + con;
}

export function calcMaxSkillLevel(exp) {
  return Math.min(60, Math.floor(Math.sqrt(exp / 2)) + 5);
}

export function calcPracticeCost(targetLevel, intAttr) {
  return Math.max(1, Math.floor((targetLevel * 10) / intAttr));
}
