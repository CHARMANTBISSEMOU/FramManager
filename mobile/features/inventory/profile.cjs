const categories = [
  "Non classé",
  "Vitamines",
  "Électrolytes",
  "Vaccins",
  "Vermifuges",
  "Anticoccidiens",
  "Antibiotiques",
  "Désinfectants",
  "Autres",
];
const fields = {
  composition: "Composition, concentration et unité",
  notice: "Posologie de la notice (texte original)",
  uses: "Indications et précautions",
  withdrawal: "Délai de retrait documenté",
  expiry: "Péremption déclarée (AAAA-MM-JJ)",
  source: "Fabricant, référence de notice et date de contrôle",
};
function profile(item) {
  const last = item.vetVersions?.at(-1);
  return {
    category: item.category?.trim() || categories[0],
    ...Object.fromEntries(Object.keys(fields).map((k) => [k, last?.[k] ?? ""])),
  };
}
function revise(item, input, at) {
  const before = profile(item),
    next = { ...before };
  if (input.category !== undefined)
    next.category =
      require("./categories.cjs").category(input.category) || categories[0];
  for (const k of Object.keys(fields))
    if (typeof input[k] === "string") next[k] = input[k].trim().slice(0, 600);
  if (JSON.stringify(before) === JSON.stringify(next))
    return { category: next.category };
  return {
    category: next.category,
    vetVersions: [
      ...(item.vetVersions ?? []),
      { ...next, at, status: "Déclaration non vérifiée" },
    ],
  };
}
module.exports = { fields, profile, revise, categories };
