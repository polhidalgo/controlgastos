// Local SQL integration test. No network, credentials or external database.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { PGlite } = require("@electric-sql/pglite");
require("tsx/cjs");
require.cache[require.resolve("server-only")] = { exports: {} };
process.env.SC_DATABASE_URL = "postgresql://test:test@ep-memory.test.invalid/test";

async function localDatabase(t, groq) {
  const db = new PGlite();
  t.after(() => db.close());
  for (const file of fs
    .readdirSync("db/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(fs.readFileSync("db/migrations/" + file, "utf8"));
  // Provide Neon's wire shape; let the real driver and Drizzle decode rows.
  const parsers = Object.fromEntries(
    [16, 17, 20, 21, 23, 25, 26, 114, 700, 701, 1043, 1082, 1114, 1184, 1231, 1700, 2950, 3802].map((id) => [id, (x) => x]),
  );
  async function execute(conn, { query, params }) {
    const result = await conn.query(query, params, { rowMode: "array", parsers });
    return { ...result, command: query.trim().split(" ")[0].toUpperCase(), rowCount: result.affectedRows || result.rows.length };
  }
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (input, opts) => {
    if (["localhost", "127.0.0.1"].includes(new URL(input.url || input).hostname)) return originalFetch(input, opts);
    if (groq && new URL(input.url || input).hostname === "api.groq.com")
      return groq(JSON.parse(opts?.body || (await input.text())), opts);
    assert.equal(new URL(input.url || input).hostname, "api.test.invalid");
    const message = JSON.parse(opts?.body || (await input.text()));
    if (!message.queries) return Response.json(await execute(db, message));
    return db.transaction(async (tx) => {
      const results = [];
      for (const stmt of message.queries) results.push(await execute(tx, stmt));
      return Response.json({ results });
    });
  });
  return db;
}

module.exports = { localDatabase };
