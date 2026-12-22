const test = require("node:test"),
  assert = require("node:assert/strict"),
  { sample, metrics } = require("./measures.cjs");
const date = "2026-01-02",
  arrivalDate = "2026-01-01";
const b = {
  received: 10,
  live: 0,
  consumed: 0,
  deaths: 1,
  archived: true,
  archivedAt: date,
  arrivalDate,
  sales: 100,
  costs: 50,
  salesRecords: { [date]: { date, quantity: 9 } },
  reports: Object.fromEntries(
    [arrivalDate, date].map((d) => [
      d,
      {
        date: d,
        deaths: d === date ? 1 : 0,
        sacks: 0.3,
        products: [],
        heating: null,
      },
    ]),
  ),
};
test("poids individuels, eau sur période commune et performances clôturées", () => {
  const f = {
    date,
    weights: "1800;2000;2200",
    previous: arrivalDate,
    before: 1900,
    litres: 30,
    soldKg: 18,
    noTransfers: true,
  };
  const m = metrics(b, f);
  assert.equal(m.uniform, 100);
  assert.equal(m.count, 3);
  assert.equal(m.gmq, 100);
  assert.equal(m.water, 2);
  assert.equal(m.viability, 90);
  assert.equal(m.ic, 30 / 18);
  assert.ok(Math.abs(m.index - 5400) < 1e-6);
  assert.equal(metrics({ ...b, live: 1 }, f).ic, null);
  assert.equal(metrics(b, {}).viability, null);
  assert.equal(metrics(b, {}).water, null);
  assert.throws(() => metrics(b, { ...f, previous: date }));
  assert.throws(() => sample("12;;34"));
});
test("historique révisable et rapprochement du budget figé", () => {
  const { savePoint, timeline, balance, freeze } = require("./measures.cjs");
  const a = savePoint(b, { date, weights: "100" });
  const c = savePoint(b, { ...a, date: arrivalDate, weights: "40" });
  const d = savePoint(b, { ...c, date, weights: "90" });
  assert.equal(d.series.length, 3);
  assert.deepEqual(
    timeline(b, d).map((x) => x.gmq),
    [null, 50],
  );
  const q = { sold: 10, revenue: 200, margin: 100, kg: 18, sacks: 0.4 };
  const target = freeze(q);
  q.kg = 40;
  assert.equal(target.kg, 20);
  assert.match(balance(b, { ...d, target }, String).join(" "), /gaspillage/);
  assert.throws(() => freeze({}));
});
test("contrôle des mouvements indépendant des sorties déduites", () => {
  const f = {
    incoming: "1",
    outgoing: "0",
    culled: "1",
    lost: "0",
    soldKg: "18",
  };
  assert.equal(metrics(b, f).audit.gap, 0);
  assert.equal(metrics(b, { ...f, lost: "1" }).ic, null);
  assert.throws(() => metrics(b, { ...f, noTransfers: true }));
  assert.throws(() => metrics(b, { date, humidity: "110" }));
  assert.equal(b.live, 0);
});
