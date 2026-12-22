const test = require("node:test"),
  assert = require("node:assert/strict"),
  { profile, revise } = require("./profile.cjs");
test("les notices restent distinctes des contenances et des prix", () => {
  const old = { packaging: { capacity: 20 }, prices: [{ amount: 900 }] };
  assert.equal(profile(old).category, "Non classé");
  const first = {
    ...old,
    ...revise(old, { category: "Vitamines", composition: "A" }, "t1"),
  };
  const second = { ...first, ...revise(first, { composition: "B" }, "t2") };
  assert.equal(second.vetVersions[0].composition, "A");
  assert.equal(profile(second).composition, "B");
  assert.equal(profile(second).notice, "");
  assert.equal(second.prices, old.prices);
  assert.equal(second.packaging, old.packaging);
});
