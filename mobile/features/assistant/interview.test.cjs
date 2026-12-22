const test = require("node:test"),
  assert = require("node:assert/strict");
const { steps } = require("./interview.cjs"),
  { quote } = require("./engine.cjs");
test("devis par réponses confirmées, reprise et validation", () => {
  let f = {};
  for (const v of [
    "2026-01-01",
    "2026-02-10",
    "1000",
    "950",
    "2",
    "3300",
    "350",
    "1250000",
    "3300",
    "2100000",
    "2405000",
    "0",
  ]) {
    const step = steps(f).find((s) => !s.value);
    if (step.k === "sold") assert.throws(() => step.apply("1001"));
    const next = step.apply(v);
    assert.equal(f[step.k], undefined);
    f = JSON.parse(JSON.stringify(next));
  }
  assert.equal(quote(f).margin, 730000);
  assert.equal(quote(f).timeline.need, 305000);
});
test("entretien budget, capacité et phases via le même moteur", () => {
  let form = { plan: { phases: [{}] } };
  const values = {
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
    grams: 3000,
    pack: 50,
    amount: 10000,
    start: "2026-01-01",
    end: "2026-02-10",
    price: 2000,
    delay: 0,
  };
  for (const k of Object.keys(values)) {
    const step = steps(form).find((s) => !s.value);
    assert.equal(step.k, k);
    form = step.apply(String(values[k]));
  }
  assert.equal(quote(form).initial, 100);
  assert.equal(quote(form).margin, 69000);
});
