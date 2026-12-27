const MAX_LEVEL = 10;

function computeProgress(totalExp) {
  let remaining = Math.max(0, Number(totalExp) || 0);
  let level = 1;
  let requirement = 100;
  while (level < MAX_LEVEL && remaining >= requirement) {
    remaining -= requirement;
    level += 1;
    requirement *= 2;
  }
  const unlocked = level >= MAX_LEVEL;
  return {
    totalExp: Math.max(0, Number(totalExp) || 0),
    level,
    expIntoCurrentLevel: unlocked ? 0 : remaining,
    expToNextLevel: unlocked ? 0 : requirement,
    discountUnlocked: unlocked
  };
}

module.exports = { computeProgress };
