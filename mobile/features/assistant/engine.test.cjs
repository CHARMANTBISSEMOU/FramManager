const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { quote, mix, cash, context } = require("./engine.cjs");
const A = {
  start: "2026-01-01",
  end: "2026-02-10",
  initial: 1000,
  sold: 950,
  weight: 2,
  feed: 3300,
  rate: 350,
  other: 1250000,
  price: 3300,
  capital: 500000,
  out: 2405000,
  delay: 20,
};
test("devis comparables et crédit", () => {
  const q = quote(A);
  assert.equal(q.margin, 730000);
  assert.equal(q.timeline.need, 1905000);
  assert.equal(q.timeline.schedule.at(-1).day, "2026-03-02");
  assert.equal(
    quote({ ...A, sold: 930, feed: 3500, rate: 315 }).margin,
    716500,
  );
  assert.equal(
    cash([
      ["2026-02-01", 100],
      ["2026-01-01", -80],
    ]).need,
    80,
  );
});
test("inconnues, unités et limites", () => {
  assert.equal(mix([{ used: 20, pack: 40, price: 4500 }, { used: 0 }]), 5625);
  assert.equal(mix([{ used: 10, pack: 20 }]), null);
  assert.equal(quote({ ...A, rate: "" }).margin, null);
  assert.equal(quote({ ...A, sold: 0 }).floor, null);
  for (const patch of [
    { sold: 1001 },
    { weight: -2 },
    { initial: 10.2 },
    { end: "2026-02-30" },
    { price: 1e9, sold: 1e9, initial: 1e9 },
  ])
    assert.throws(() => quote({ ...A, ...patch }));
});
test("droits et corbeille", () => {
  const org = {
    id: "o",
    owner: "s",
    members: [{ id: "s", active: true }],
    farms: [{ id: "f", bands: [], trashedBands: [{ band: { id: "b" } }] }],
  };
  const state = { session: "s", organisations: [org] };
  assert.deepEqual(context(state, "o", "f").bands, []);
  assert.equal(context(state, "other", "f"), null);
  assert.equal(context({ ...state, session: "x" }, "o", "f"), null);
  assert.equal(context(state, "o", "f", true), null);
});
const { market, html } = require("./period.cjs");
test("mois comparable, sans extrapolation de données trop rares", () => {
  const sale = (date, net) => ({
    type: "Poulets de chair",
    archived: true,
    live: 0,
    salesRecords: { day: { date, net, quantity: 10 } },
  });
  const bands = [
    sale("2024-02-01", 30000),
    sale("2025-02-02", 34000),
    sale("2025-02-03", 36000),
    sale("2025-01-01", 10),
    { ...sale("2024-02-02", 1000), live: 1 },
  ];
  assert.deepEqual(market(bands, "2026-02-12"), {
    count: 3,
    years: 2,
    median: 3400,
    low: 3000,
    high: 3600,
    volume: 10,
  });
  assert.equal(market(bands.slice(1), "2026-02-12").median, null);
  assert.doesNotMatch(html("<img>", ["<script>"]), /<img|<script/);
});
test("âge recalculé, inventaire restant et rapport manquant", () => {
  const { actual, age } = require("./engine.cjs");
  const b = {
    arrivalDate: "2026-01-01",
    archivedAt: "2026-01-02",
    archived: true,
    day: 1,
    live: 0,
    received: 10,
    deaths: 0,
    consumed: 0,
    costs: 100,
    sales: 500,
    reports: {},
  };
  assert.equal(age(b), 2);
  assert.equal(actual(b).mortality, null);
  assert.equal(actual(b).margin, null);
  for (const date of ["2026-01-01", "2026-01-02"])
    b.reports[date] = { date, sacks: 0, deaths: 0, products: [] };
  assert.equal(actual(b).kg, 0);
  assert.equal(actual(b).margin, 400);
  assert.equal(actual({ ...b, live: 1 }).margin, null);
});
test("tranches déduites une seule fois et réduction du déficit", () => {
  const installments = [
    { date: "2026-02-11", amount: 500000 },
    { date: A.end, amount: 800000, incoming: true },
  ];
  const q = quote({ ...A, installments });
  assert.equal(q.timeline.need, 1405000);
  assert.equal(q.timeline.schedule.at(-1).balance, 1230000);
  assert.equal(q.margin, quote(A).margin);
  assert.throws(() =>
    quote({
      ...A,
      installments: [{ date: A.start, incoming: true, amount: 1 }],
    }),
  );
  assert.throws(() =>
    quote({ ...A, installments: [{ date: A.end, amount: A.out + 1 }] }),
  );
});
test("seules les formules personnelles à la date choisie sont proposées", () => {
  const { tariffs } = require("./finance.cjs");
  const store = {
    owner: "a",
    name: "M",
    formulas: [
      {
        id: "x",
        name: "F",
        versions: [{ effectiveDate: A.start, direct: 3000 }],
      },
    ],
  };
  const state = {
    session: "a",
    organisations: [],
    feedStores: [store, { ...store, owner: "b" }],
  };
  assert.equal(tariffs(state, "o", "f", A.end).length, 1);
  assert.deepEqual(tariffs(state, "o", "f", "2025-12-31"), []);
});
test("marge et trésorerie A/B, acompte explicite et annulation", () => {
  const base = { ...A, capital: 2100000, delay: 10 };
  const a = quote({
    ...base,
    installments: [
      { date: "2026-01-20", amount: 405000 },
      { date: A.end, incoming: true, amount: 2200000 },
    ],
  });
  assert.deepEqual(
    [a.margin, a.timeline.need, a.timeline.remainder],
    [730000, 305000, 935000],
  );
  const expense = { date: "2026-01-20", amount: 352500 };
  const advance = {
    date: "2026-01-19",
    amount: 300000,
    incoming: true,
    advance: true,
  };
  const b = {
    ...base,
    out: 2352500,
    sold: 930,
    feed: 3500,
    rate: 315,
    reserve: 50000,
  };
  const q = quote({ ...b, installments: [advance, expense] });
  assert.deepEqual(q.timeline.minimum, { day: expense.date, balance: 47500 });
  assert.deepEqual(
    [
      q.margin,
      q.timeline.remainder,
      q.timeline.need,
      q.timeline.withReserve,
      q.timeline.schedule.at(-1).balance,
    ],
    [716500, 2769000, 0, 2500, 2816500],
  );
  assert.equal(quote({ ...b, installments: [expense] }).timeline.need, 252500);
  for (const patch of [
    { amount: 1.1 },
    { amount: 3069001 },
    { date: A.end },
    { advance: false },
  ])
    assert.throws(() =>
      quote({ ...b, installments: [{ ...advance, ...patch }] }),
    );
});
