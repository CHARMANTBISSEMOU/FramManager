const { numeric, groups } = require("./engine.cjs");
const { labels, phaseLabels } = require("./sizing.cjs");
const { stamp } = require("../reports/model.cjs");
const why = {
  start: "Les tarifs du Magasin dépendent de cette date.",
  end: "La durée permet de comparer des bandes vendues à des âges différents.",
  capital: "Indiquez uniquement les sommes déjà mobilisables.",
  reserve: "Cette somme reste disponible pour un imprévu.",
  capacity: "Comptez les places libres avant les pertes éventuelles.",
  loss: "Incluez les sujets qui ne procureront pas de recette.",
  grams: "Utilisez la consommation de toute la phase par poussin reçu.",
  out: "Incluez les achats restant en stock, mais excluez les amortissements.",
  delay:
    "Un délai de paiement peut créer un déficit malgré une marge positive.",
  sold: "Gardez une hypothèse réaliste pour les pertes et les invendus.",
  other: "Excluez l’aliment déjà chiffré pour éviter de le compter deux fois.",
};
function steps(form) {
  const list = [];
  function add(k, label, section = "form", index) {
    const data =
      section === "form"
        ? form
        : section === "plan"
          ? form.plan
          : form.plan.phases[index];
    const value = data[k];
    list.push({
      k,
      label,
      why: why[k],
      value,
      apply(raw) {
        const text = raw.trim();
        if (["start", "end"].includes(k)) {
          stamp(text);
          if (k === "end" && form.start && text <= form.start)
            throw Error("Choisissez une vente après le démarrage.");
          if (k === "start" && form.end && text >= form.end)
            throw Error("Vérifiez la date de vente.");
        } else {
          const n = numeric(
            text,
            label,
            !["weight", "rate", "feed", "pack", "loss"].includes(k),
          );
          if (
            n === null ||
            (!n && ["weight", "pack", "initial", "grams"].includes(k)) ||
            (k === "loss" && n > 100) ||
            (k === "delay" && n > 3650) ||
            (k === "sold" && n > Number(form.initial))
          )
            throw Error("Vérifiez " + label);
        }
        const next = { ...data, [k]: text };
        if (section === "form") return next;
        return {
          ...form,
          plan:
            section === "plan"
              ? next
              : {
                  ...form.plan,
                  phases: form.plan.phases.map((p, i) =>
                    i === index ? next : p,
                  ),
                },
        };
      },
    });
  }
  if (form.plan) {
    for (const [k, label] of Object.entries(labels)) {
      if (
        ["orders", "area", "density"].includes(k) ||
        (k === "capacity" && form.plan.area && form.plan.density)
      )
        continue;
      add(k, label, "plan");
    }
    form.plan.phases.forEach((phase, i) => {
      for (const [k, label] of Object.entries(phaseLabels))
        if (k === "grams" || !form.plan.recipe)
          add(
            k,
            (phase.name || "Phase " + (i + 1)) + " • " + label,
            "phase",
            i,
          );
    });
  }
  for (const [, fields] of groups)
    for (const [k, label] of Object.entries(fields)) {
      if (form.plan && !["start", "end", "price", "delay"].includes(k))
        continue;
      if (form.lots?.length && ["sold", "weight", "price", "delay"].includes(k))
        continue;
      if (form.blend && ["rate", "feed"].includes(k)) continue;
      add(k, k === "price" && form.byKg ? "Prix par kg vif (FCFA)" : label);
    }
  return list;
}
module.exports = { steps };
