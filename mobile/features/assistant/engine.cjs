const { stamp, addDays } = require("../reports/model.cjs");
const { getResult } = require("../sales/result.cjs");
const a = require("../access/model.cjs"),
  stock = require("../inventory/model.cjs");
const references = {
  economy:
    "FAO 2004 • Small-scale poultry production, ch. 8 • coûts payés et calculés • https://www.fao.org/4/Y5169E/y5169e09.htm",
  health:
    "OMSA 2024 • Code terrestre 7.10 • bien-être des poulets de chair • https://www.woah.org/fileadmin/Home/eng/Health_standards/tahc/2024/en_chapitre_aw_broiler_chicken.htm",
};
function context(state, orgId, farmId, vet) {
  if (
    state.cloudResetPending ||
    !state.session ||
    (state.localProfile && state.localProfile.id !== state.session)
  )
    return null;
  const org = a.orgOf(state, orgId),
    farm = org?.farms.find((x) => x.id === farmId);
  if (!a.canFarm(org, state.session, farm)) return null;
  const allowed = (r) => a.can(org, state.session, r);
  if (vet && !stock.canRead(state, orgId, farmId, "vet")) return null;
  const rights = vet
    ? ["band.reports"]
    : [
        "band.reports",
        "band.sales",
        "band.expenses",
        "band.result",
        "band.result.finance",
        "company.evolution",
      ];
  const bands = rights.every(allowed)
    ? farm.bands.filter((b) => a.canBand(org, state.session, farm, b))
    : [];
  return {
    bands,
    vetCategories: !vet && bands.length && stock.canRead(state, orgId, farmId, "vet")
      ? new Map((farm.inventory?.vet?.items ?? []).filter(x => x?.id && typeof x.category === "string").map(x => [x.id, x.category.trim()]))
      : null,
    tariffs: (date) =>
      require("./finance.cjs").tariffs(state, orgId, farmId, date),
    inventory: vet ? stock.list(state, orgId, farmId, "vet") : null,
    key: JSON.stringify([
      "poultry-v1",
      state.session,
      orgId,
      farmId,
      vet ? "vet" : "study",
    ]),
  };
}
const ratio = (x, y) => (x == null || !y ? null : x / y);
function numeric(raw, label, whole = false) {
  const s = String(raw ?? "")
    .trim()
    .replace(",", ".");
  if (!s) return null;
  if (
    !/^\d+(\.\d{1,3})?$/.test(s) ||
    +s > 1e9 ||
    (whole && !Number.isInteger(+s))
  )
    throw Error("Vérifiez " + label);
  return +s;
}
function mix(rows) {
  let kg = 0,
    cost = 0;
  for (const row of rows) {
    const used = numeric(row.used, "kg utilisés");
    if (used === null) return null;
    if (!used) continue;
    const pack = numeric(row.pack, "kg achetés"),
      price = numeric(row.price, "prix");
    if (!pack || price === null) return null;
    kg += used;
    cost += (used * price) / pack;
  }
  return ratio(cost * 50, kg);
}
function cash(events, capital = 0) {
  const days = new Map();
  for (const [day, amount] of events) {
    stamp(day);
    if (!Number.isSafeInteger(amount)) throw Error("Montant invalide");
    const flow=days.get(day)??{incoming:0,outgoing:0};
    if(amount>0)flow.incoming+=amount;
    else flow.outgoing-=amount;
    if(!Number.isSafeInteger(flow.incoming)||!Number.isSafeInteger(flow.outgoing))throw Error("Flux trop élevé");
    days.set(day,flow);
  }
  let need = 0,
    balance = capital;
  const schedule = [...days.keys()].sort().map((day) => {
    const {incoming,outgoing}=days.get(day);
    balance += incoming-outgoing;
    if (!Number.isSafeInteger(balance)) throw Error("Solde trop élevé");
    need = Math.max(need, -balance);
    return { day, balance,incoming,outgoing };
  });
  const minimum = schedule.reduce(
    (min, x) => (!min || x.balance < min.balance ? x : min),
    null,
  );
  return { need, schedule, minimum: minimum&&{day:minimum.day,balance:minimum.balance} };
}
const groups = [
  [
    "Projet",
    {
      start: "Début (AAAA-MM-JJ)",
      end: "Vente (AAAA-MM-JJ)",
      initial: "Poussins reçus vivants",
      sold: "Ventes prévues (têtes)",
      weight: "Poids moyen vendu (kg)",
    },
  ],
  [
    "Aliment",
    {
      feed: "Consommation totale (kg)",
      rate: "Prix par kg (FCFA)",
      other: "Autres charges imputées (FCFA)",
    },
  ],
  [
    "Vente et financement",
    {
      price: "Prix par tête (FCFA)",
      capital: "Capital disponible (FCFA)",
      out: "Décaissements totaux au début, achats compris (FCFA)",
      delay: "Délai de paiement après vente (jours)",
    },
  ],
];
function quote(form) {
  const plan = require("./sizing.cjs").resolvePlan(form);
  const blend =
    !plan && form.blend ? require("./formula.cjs").manual(form) : null;
  if (blend) form = { ...form, feed: blend.feed };
  if (plan) form = plan.values;
  const project = require("./project.cjs");
  const lots = project.batches(form);
  const extra = project.extras(form.project);
  if (lots) form = { ...form, sold: String(lots.heads) };
  const missing = [],
    v = {};
  for (const [, fields] of groups)
    for (const [key, label] of Object.entries(fields)) {
      if (lots && ["price", "delay", "weight"].includes(key)) continue;
      if ((plan || blend) && key === "rate") continue;
      const date = ["start", "end"].includes(key);
      const x = date
        ? form[key]?.trim() || null
        : numeric(form[key], label, !["feed", "weight", "rate"].includes(key));
      if (x === null) missing.push(label);
      else if (date) stamp(x);
      else if (!x && ["initial", "weight"].includes(key))
        throw Error("Valeur nulle • " + label);
      v[key] = x;
    }
  if (!plan && form.project?.include) {
    if (v.other != null) v.other += extra.total;
    if (v.out != null) v.out += extra.total;
  }
  if (lots) v.delay = 0;
  const {
    start,
    end,
    initial,
    sold,
    weight,
    feed,
    rate,
    other,
    price,
    capital,
    out,
    delay,
  } = v;
  if (start && end && end <= start)
    throw Error("Vente attendue après le début.");
  if (initial && sold > initial) throw Error("Ventes supérieures aux entrées.");
  if (delay > 3650) throw Error("Vérifiez le délai de paiement.");
  const food = blend
    ? blend.food
    : plan
      ? plan.row.food
      : feed != null && rate != null
        ? Math.round(feed * rate)
        : null;
  const cost = food != null && other != null ? food + other : null;
  const revenue = lots
    ? lots.revenue
    : sold == null || price == null
      ? null
      : form.byKg
        ? weight == null
          ? null
          : Number(
              (BigInt(sold) *
                BigInt(price) *
                BigInt(Math.round(weight * 1000)) +
                500n) /
                1000n,
            )
        : sold * price;
  const margin = cost != null && revenue != null ? revenue - cost : null;
  const kg = lots ? lots.kg : sold != null && weight ? sold * weight : null;
  if ([food, cost, revenue].some((x) => x != null && !Number.isSafeInteger(x)))
    throw Error("Montant trop élevé.");
  let timeline = null;
  if (start && end && [capital, out, delay, revenue].every((x) => x != null)) {
    const events = lots
      ? project.settle(lots, form, out)
      : require("./finance.cjs").split({ ...v, revenue }, form.installments);
    const reserve = plan
      ? numeric(form.plan.reserve, "réserve", true)
      : (numeric(form.reserve, "réserve", true) ?? 0);
    const flow = cash(events, capital);
    timeline = {
      ...flow,
      reserve,
      withReserve: Math.max(0, reserve - flow.minimum.balance),
      baseline: Math.max(0, out - capital),
      remainder: lots
        ? lots.rows.reduce((s, x) => s + x.balance, 0)
        : events.at(-1)[1],
      settlement: events.at(-1)[0],
    };
  }
  return {
    lots,
    extra,
    sold,
    initial,
    plan: plan?.row,
    blend,
    missing,
    days: start && end ? (stamp(end) - stamp(start)) / 86400000 + 1 : null,
    sacks: feed == null ? null : feed / 50,
    food,
    cost,
    revenue,
    margin,
    kg,
    ic: ratio(feed, kg),
    perKg: ratio(food, kg),
    byKg: lots ? false : !!form.byKg,
    floor: ratio(cost, !lots && form.byKg ? kg : sold),
    salesMargin: ratio(margin == null ? null : margin * 100, revenue),
    roi: ratio(margin == null ? null : margin * 100, cost),
    timeline,
  };
}
function age(b, now = new Date()) {
  const day = b.archived
    ? b.archivedAt?.slice(0, 10)
    : new Date(now - now.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 10);
  if (!day) return null;
  try {
    const count = (stamp(day) - stamp(b.arrivalDate)) / 86400000 + 1;
    return count > 0 ? count : null;
  } catch {
    return null;
  }
}
function actual(b) {
  const r = getResult(b),
    reports = Object.values(b.reports ?? {});
  const complete =
    reports.length === age(b) &&
    reports.every(
      (x) =>
        x.sacks != null &&
        x.date >= b.arrivalDate &&
        x.date <= addDays(b.arrivalDate, reports.length - 1),
    );
  const sold = b.received - b.deaths - b.consumed - b.live;
  return {
    sold,
    mortality: ratio(
      !reports.some((x) => x.deaths != null) || b.deaths == null
        ? null
        : 100 * b.deaths,
      b.received,
    ),
    kg: complete ? reports.reduce((sum, x) => sum + 50 * x.sacks, 0) : null,
    margin:
      complete && b.archived && !b.live && !r.chargesSansPrix
        ? r.resultat
        : null,
    revenue: r.recettes,
    coverage: reports.length,
  };
}
module.exports = {
  references,
  context,
  ratio,
  numeric,
  mix,
  cash,
  groups,
  quote,
  actual,
  age,
};
