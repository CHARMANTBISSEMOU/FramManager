const test = require("node:test"),
  assert = require("node:assert/strict"),
  { quote } = require("./engine.cjs"),
  { compare } = require("./dialogue.cjs");
const f = {
  start: "2026-01-01",
  end: "2026-02-10",
  initial: 100,
  feed: 300,
  rate: 300,
  other: 50000,
  out: 140000,
  capital: 160000,
  project: { quantity: "2,5", price: "1000", health: "5000", include: true },
  lots: [
    { date: "2026-02-01", heads: 40, price: 3000, weight: 2, delay: 10 },
    {
      date: "2026-02-10",
      heads: 55,
      weight: 2.1,
      price: 1500,
      byKg: true,
      delay: 0,
    },
  ],
  installments: [
    { date: "2026-01-20", amount: 30000, incoming: true, advance: true },
  ],
};
test("deux prix et échéances, acompte, frais du guide une seule fois", () => {
  const q = quote(f);
  assert.equal(q.sold, 95);
  assert.equal(q.revenue, 293250);
  assert.equal(q.cost, 147500);
  assert.equal(q.timeline.remainder, 263250);
  assert.equal(q.timeline.schedule.at(-1).balance, 305750);
  assert.equal(q.lots.rows[1].balance, 143250);
  assert.equal(q.kg, 195.5);
  assert.deepEqual(q.missing, []);
  assert.throws(() => quote({ ...f, initial: 80 }));
  assert.throws(() => quote({ ...f, end: "2026-02-02" }));
  assert.match(
    compare([
      { ...q, slot: "A" },
      { ...quote({ ...f, project: {} }), slot: "B" },
    ]),
    /B présente/,
  );
});
test("le stock initial évite les achats, pas le coût consommé", () => {
  const plan = {
    capital: 10000,
    reserve: 0,
    capacity: 10,
    weight: 2,
    fixed: 0,
    equipment: 0,
    depreciation: 0,
    chick: 1000,
    unit: 0,
    loss: 0,
    phases: [{ stock: 50, grams: 3000, pack: 50, amount: 15000 }],
  };
  const q = quote({ plan });
  assert.equal(q.plan.count, 10);
  assert.equal(q.food, 9000);
  assert.equal(q.plan.out, 10000);
  assert.equal(q.plan.detail[0].left, 20);
});
