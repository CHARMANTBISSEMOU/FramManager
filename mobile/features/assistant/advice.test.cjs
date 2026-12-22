const test = require("node:test"),
  assert = require("node:assert/strict");
const { orient, record, reminder, topicHint, answer } = require("./advice.cjs");
const b = { received: 20, arrivalDate: "2026-01-01" };
test("urgence même hors ligne, aucune dose et suivi", async () => {
  assert.equal(orient({}, b).urgent, false);
  assert.equal(record({ follow: "aggravation" }, b).assessment.urgent, true);
  assert.equal(
    orient({}, { ...b, reports: { x: { deaths: 1 } } }).urgent,
    true,
  );
  assert.throws(() => record({ affected: "25" }, b));
  assert.match(answer("quelle dose ?"), /vétérinaire/);
  assert.equal(await topicHint("budget"), null);
  assert.equal(
    await topicHint("budget", {
      suggest() {
        throw Error();
      },
    }),
    null,
  );
  assert.equal(
    await topicHint("marge", { suggest: () => "ordonner un produit" }),
    null,
  );
});
test("échéance attribuée seulement sur accord déclaré", () => {
  const plan = {
    event: "Visite",
    version: "1",
    origin: "plan fictif",
    due: "2026-01-10",
    approved: "2026-01-05",
    professional: "Exemple",
  };
  assert.throws(() => reminder(plan, b));
  assert.equal(reminder({ ...plan, agreement: true }, b).event, "Visite");
  assert.throws(() =>
    reminder({ ...plan, agreement: true, due: "2025-01-01" }, b),
  );
});
