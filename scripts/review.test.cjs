const { test } = require("node:test");
const assert = require("node:assert/strict");
const { localDatabase } = require("./local-db.cjs");
const { getActiveProgram } = require("../lib/active-program.ts");
const { getSettings, getLastPerformance, priorReviews, getReview } = require("../lib/data.ts");
const { previewWeeklyReview, generateWeeklyReview, missingSections, systemPrompt } = require("../lib/review.ts");
const { completeWithFallback } = require("../lib/groq.ts");
const { buildProgression } = require("../lib/program-format/progression.ts");
const headings = [
  "Summary",
  "Compliance",
  "Strength & weightlifting",
  "Jumps & power",
  "Conditioning & mat load",
  "Readiness & fatigue",
  "Your notes",
  "Next week",
];
const complete = headings.map((x) => "## " + x + "\nReviewed").join("\n\n");

test("all eight sections must be complete and in order", () => {
  assert.deepEqual(missingSections(complete), []);
  for (const malformed of [
    complete.replace("Compliance", "Compliance extras"),
    complete + "\n## Summary\nAgain",
    complete.slice(0, -8),
    complete.replace("Summary", "Next week"),
  ]) {
    assert.ok(missingSections(malformed).length);
  }
});

test("settings snapshots, redaction, wrong program, provider fallback and previous review recovery", async (t) => {
  process.env.GROQ_API_KEY = "test";
  const answers = [];
  const requests = [];
  const db = await localDatabase(t, async (body) => {
    requests.push(body);
    const content = answers.shift() ?? "";
    return Response.json({ model: body.model, choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }] });
  });
  await db.exec(
    "UPDATE programs SET start_date='2020-01-06'; UPDATE training_settings_history SET recorded_at='2020-01-05T12:00:00Z';",
  );
  const program = await getActiveProgram();
  const programId = program.id;
  const earlier = await getSettings({ beforeWeek: 1 }, program);
  assert.equal(earlier.oneRms.squat, 120);
  assert.equal(earlier.historicalBasis, "recorded");
  await db.exec(
    "UPDATE one_rms SET manual=105, since=now() WHERE key='squat';UPDATE settings SET bodyweight=70,max_hr=185 WHERE id=1;",
  );
  assert.equal((await getSettings({}, program)).oneRms.squat, 105);
  const historic = await getSettings({ untilWeek: 1 }, program);
  assert.deepEqual([historic.oneRms.squat, historic.bodyweight, historic.maxHr], [120, 79, 189]);
  await db.query("UPDATE training_settings_history SET recorded_at='2020-01-06T14:00:00Z' WHERE id=1");
  assert.equal((await getSettings({ beforeWeek: 1 }, program)).historicalBasis, "approximate");
  const session = crypto.randomUUID();
  await db.query(
    "INSERT INTO sessions(id,program_id,kind,day,week,date,notes,readiness) VALUES($1,$2,'strength','A',1,'2020-01-07','secret-note','green'),(gen_random_uuid(),$2,'mat',NULL,2,'2020-01-14','future-note',NULL)",
    [session, programId],
  );
  const ex = program.exerciseByKey("w1-A-6");
  await db.query(
    "INSERT INTO set_logs(session_id,exercise_key,exercise_name,set_number,weight_kg,reps,rpe,done) values($1,$2,$3,1,50,'1+1+1',8,true)",
    [session, ex.key, ex.name],
  );
  await db.query("INSERT INTO exercise_notes(session_id,exercise_key,note) VALUES($1,$2,'exercise-secret')", [session, ex.key]);
  assert.equal((await getLastPerformance("all"))[ex.name].sets[0].weightKg, 50);
  const preview = await previewWeeklyReview(1, programId, false);
  assert.doesNotMatch(preview.summary, /secret|future-note/);
  assert.match(preview.summary, /W1 50 kg/);
  assert.match(preview.summary, /approximate/);
  const withNotes = await previewWeeklyReview(1, programId, true);
  for (const word of ["secret-note", "exercise-secret"]) assert.equal(withNotes.summary.split(word).length, 2);
  assert.doesNotMatch(withNotes.summary, /future-note/);
  assert.ok(!systemPrompt().includes(ex.name));
  assert.ok((await buildProgression(program)).weekly.length);
  const manual = { source: "manual", programId, includeNotes: false, digest: preview.digest };
  await assert.rejects(generateWeeklyReview(1, { ...manual, includeNotes: true }), /changed/);
  await assert.rejects(previewWeeklyReview(0, programId, false), /program or week/);
  await assert.rejects(previewWeeklyReview(1, "wrong", false), /program or week/);
  await assert.rejects(completeWithFallback("test", "test", Date.now() - 1), /budget/);
  assert.equal(requests.length, 0);
  answers.push("", complete);
  const saved = await generateWeeklyReview(1, manual);
  assert.equal(saved.content, complete);
  assert.equal(requests.length, 2);
  assert.notEqual(requests[0].model, requests[1].model);
  assert.equal(requests[0].messages[1].content, preview.summary);
  assert.equal(requests[0].messages[0].content, systemPrompt());
  answers.push("## Summary\nOne", "## Summary\nTwo");
  await assert.rejects(generateWeeklyReview(1, manual), /incomplete/);
  assert.equal((await getReview(1, programId)).content, complete);
  assert.equal((await priorReviews(programId)).length, 0);
  answers.push(complete + " again");
  await generateWeeklyReview(1, manual);
  const archived = await priorReviews(programId);
  assert.equal(archived[0].content, complete);
  await db.exec("UPDATE review_preferences SET scheduled=false");
  await assert.rejects(generateWeeklyReview(1, { source: "schedule", programId }), /disabled/);
});
