const test = require("node:test");
const assert = require("node:assert/strict");
require("tsx/cjs");
const { ProgramModel } = require("../lib/program-model.ts");
const { currentProgramDefinition } = require("../lib/program-format/current.ts");
const { exerciseEstimate, tonnage, contactsDone, adjustedPlan, weeklyPlan, sessionLoad } = require("../lib/metrics.ts");
const program = new ProgramModel("training", currentProgramDefinition(), "2026-12-14");
function set(order, weightKg, reps) {
  const exerciseKey = "w1-A-" + order;
  return { exerciseKey, exerciseName: program.exerciseByKey(exerciseKey).name, weightKg, reps, rpe: 10, done: true };
}

test("strength, complex, unilateral volume and added weight keep distinct units", () => {
  assert.equal(exerciseEstimate(program, set("7a", 100, "1"), 75), 100);
  const complex = set("6", 50, "1+1+1");
  assert.equal(exerciseEstimate(program, { ...complex, rpe: 7 }, 75), 50);
  assert.equal(tonnage([complex]), 150);
  assert.equal(exerciseEstimate(program, set("7a", 60, "8/side"), null), 76);
  assert.equal(tonnage([set("7a", 60, "8/side")]), 960);
  assert.equal(exerciseEstimate(program, set("8c", 20, "3"), 80), 30);
  assert.equal(exerciseEstimate(program, set("8c", 20, "3"), null), null);
  assert.equal(exerciseEstimate(program, { ...complex, done: false }, 75), null);
  assert.equal(sessionLoad({ durationMin: 45, sessionRpe: "7.5" }), 337.5);
});

test("jump targets use readiness, actual contacts use the logged reps and substitute", () => {
  const day = program.dayExercises(1, "A");
  assert.equal(adjustedPlan(day, "green").contacts, 60);
  assert.equal(adjustedPlan(day, "amber").contacts, 35);
  assert.equal(adjustedPlan(day, "red").contacts, 0);
  assert.equal(
    weeklyPlan(program, 1, []).contacts - weeklyPlan(program, 1, [{ kind: "strength", day: "A", readiness: "red" }]).contacts,
    60,
  );
  const jump = set("7b", null, "2");
  assert.equal(program.catalog().find((e) => e.name === jump.exerciseName).contactsPerSet, 5);
  assert.equal(contactsDone([jump, { ...jump, done: false }], program), 2);
  assert.equal(contactsDone([{ ...jump, exerciseName: "Dumbbell Bench" }], program), 0);
});
