const test = require("node:test"),
  assert = require("node:assert/strict");
const { compareBand } = require("./learning.cjs");
const { context } = require("./engine.cjs");
const { prior } = require("./prior.fixture.cjs");
const project = {
  initial: 900,
  days: 41,
  sold: 864,
  kg: 1728,
  sacks: 57.6,
  cost: 1865600,
  revenue: 2764800,
  margin: 899200,
};
const read = (b, fields = {}, q = project, labels = null) =>
  compareBand(b, fields, q, labels, (x) => (x == null ? "—" : String(x))).join(
    "\n",
  );
test("Mesure manquante, historique incomplet ou durée différente", () => {
  const b = prior();
  assert.match(read(b), /Recettes par kg vif \(FCFA\) • — → 1600/);
  assert.match(read(b, { soldKg: "192" }), /Marge par kg vif \(FCFA\) • 500 →/);
  assert.doesNotMatch(read(b, {}, { ...project, days: 42 }), /il faudrait/);
  b.reports[b.arrivalDate].deaths = null;
  assert.match(read(b), /relevés incomplets/);
  assert.doesNotMatch(read(b), /il faudrait/);
  delete b.reports[b.arrivalDate];
  assert.match(read(b), /Marge par vendu \(FCFA\) • —/);
  assert.doesNotMatch(read(b), /il faudrait/);
});
test("Ventes, mouvements et charges incomplets ne forment pas un modèle", () => {
  const b = prior();
  assert.doesNotMatch(read({ ...b, archived: false }), /Marge par/);
  assert.match(read(b, { lost: "2" }), /suspendue/);
  assert.match(read({ ...b, salesRecords: {} }), /suspendue/);
  assert.match(
    read({ ...b, manualExpenses: [] }),
    /Charges par vendu \(FCFA\) • —/,
  );
  const labels = new Map([["veta", "Famille libre fictive"]]);
  b.reports["2025-01-06"].products[0].price = null;
  const result = read(b, {}, project, labels);
  assert.match(result, /Famille libre fictive • coût incomplet/);
  assert.match(result, /Marge par vendu \(FCFA\) • —/);
  assert.doesNotMatch(read(b), /Pharmacie/);
});
test("Périmètre de la pharmacie distinct des droits financiers, même identifiant ailleurs", () => {
  const b = prior(),
    farm = (id, category) => ({
      id,
      bands: [b, { ...b, id: "hidden" }],
      inventory: { vet: { items: [{ id: "veta", category }] } },
    });
  const rights = [
    "band.reports",
    "band.sales",
    "band.expenses",
    "band.result",
    "band.result.finance",
    "company.evolution",
  ];
  const org = {
    id: "o",
    members: [
      { id: "s", active: true, role: "r", farms: ["f"], bands: [b.id] },
    ],
    roles: [{ id: "r", rights }],
    stockModules: { vet: true },
    farms: [farm("f", "Locale"), farm("foreign", "Autre")],
  };
  const state = {
    session: "s",
    organisations: [
      org,
      { id: "other", members: [], farms: [farm("f", "Autre")] },
    ],
  };
  const scope = () => context(state, "o", "f");
  assert.deepEqual(scope().bands, [b]);
  assert.equal(scope().vetCategories, null);
  rights.push("farm.inventory.view");
  assert.deepEqual([...scope().vetCategories], [["veta", "Locale"]]);
  assert.equal(context(state, "o", "foreign"), null);
  assert.equal(context(state, "other", "f"), null);
  rights.splice(0, 1);
  assert.equal(scope().vetCategories, null);
});

test("Écart comptable de marge décomposé sans double compte", () => {
  const text = read(prior(), { soldKg: 192 });
  // 768 ventes supplémentaires, 200 FCFA de plus par vente et hausse des charges unitaires.
  assert.match(
    text,
    /volume représente 768000 FCFA.*représente 172800 FCFA.*vendu -137600 FCFA/,
  );
  assert.match(text, /Marge totale .*écart \+803200/);
  assert.doesNotMatch(
    read(prior(), {}, { ...project, sold: 0 }),
    /trois contributions/,
  );
});
