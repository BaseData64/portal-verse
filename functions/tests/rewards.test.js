const test = require("node:test");
const assert = require("node:assert/strict");
const { computeProgress } = require("../rewards");

test("starts at level 1 with 100 EXP to level 2", () => {
  assert.deepEqual(computeProgress(0), { totalExp: 0, level: 1, expIntoCurrentLevel: 0, expToNextLevel: 100, discountUnlocked: false });
});

test("level thresholds double at every step", () => {
  assert.equal(computeProgress(100).level, 2);
  assert.equal(computeProgress(299).level, 2);
  assert.equal(computeProgress(300).level, 3);
  assert.equal(computeProgress(700).level, 4);
  assert.equal(computeProgress(1500).level, 5);
});

test("level 10 unlocks at exactly 51,100 EXP", () => {
  assert.equal(computeProgress(51099).level, 9);
  assert.equal(computeProgress(51099).discountUnlocked, false);
  assert.equal(computeProgress(51100).level, 10);
  assert.equal(computeProgress(51100).discountUnlocked, true);
  assert.equal(computeProgress(51100).expToNextLevel, 0);
});
