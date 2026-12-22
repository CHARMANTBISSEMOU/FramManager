const test = require("node:test"),
  assert = require("node:assert/strict");
const { sizing } = require("./sizing.cjs"),
  { quote } = require("./engine.cjs");
const p = {
  capital: 140000,
  reserve: 10000,
  capacity: 150,
  weight: 2,
  fixed: 10000,
  equipment: 5000,
  depreciation: 1000,
  chick: 400,
  unit: 100,
  loss: 5,
  phases: [{ grams: 3000, pack: 50, amount: 10000 }],
};
test("100 places financées, achats par sac entier et amortissement séparé", () => {
  const r = sizing(p);
  assert.deepEqual(
    r.options.map((x) => x.count),
    [100, 90, 75],
  );
  assert.deepEqual(r.limits, ["budget"]);
  assert.equal(r.shortfall, 5500);
  const q = quote({ plan: p, price: 2000 });
  assert.equal(q.plan.out, 125000);
  assert.equal(q.plan.free, 5000);
  assert.equal(q.cost, 121000);
  assert.equal(q.margin, 69000);
  assert.equal(q.plan.sold, 95);
  assert.equal(r.estimate(90).detail[0].left, 30);
});
test("surface, places, marché, égalité et aucune place", () => {
  assert.equal(sizing({ ...p, capacity: 99 }).max, 99);
  assert.equal(
    sizing({ ...p, capacity: "", area: "12,5", density: 10 }).max,
    62,
  );
  assert.equal(sizing({ ...p, orders: 47 }).max, 50);
  assert.deepEqual(sizing({ ...p, capacity: 100 }).limits, [
    "places",
    "budget",
  ]);
  assert.deepEqual(sizing({ ...p, capital: 0 }).options, []);
  assert.equal(sizing({ ...p, capacity: 0 }).max, 0);
  for (const patch of [
    { capacity: "" },
    { area: 1 },
    { chick: "" },
    { unit: -1 },
    { loss: 101 },
    { capacity: 1.5 },
    { phases: [] },
  ])
    assert.throws(() => sizing({ ...p, ...patch }));
  assert.throws(() => quote({ plan: { ...p, selected: 101 } }));
});
test("recherche exacte sur plusieurs phases et budgets", () => {
  for (let capital = 0; capital < 200000; capital += 913) {
    const r = sizing({
      ...p,
      capital,
      phases: [...p.phases, { grams: 555, pack: "25,5", amount: 8300 }],
    });
    let best = 0;
    for (let i = 1; i <= 150; i++)
      if (
        15000 +
          i * 500 +
          Math.ceil((3 * i) / 50) * 10000 +
          Math.ceil((555 * i) / 25500) * 8300 +
          10000 <=
        capital
      )
        best = i;
    assert.equal(r.max, best);
  }
});
test("charge détaillée, seuil au kilo et vente au poids", () => {
  const plan = {
    ...p,
    charges: [{ name: "Transport trajet", qty: "2", price: "2500" }],
  };
  const q = quote({ plan, byKg: true, price: 1000 });
  assert.equal(q.plan.free, 0);
  assert.equal(q.revenue, 190000);
  assert.equal(q.floor, 126000 / 190);
  assert.equal(q.margin, 64000);
});
