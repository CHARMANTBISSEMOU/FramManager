// Original summaries. Editorial review is distinct from clinical approval.
const revision = 1;
const cards = [
  [
    "cost",
    "FAO • Small-scale poultry production, chapitre 8",
    "2004",
    "https://www.fao.org/4/Y5169E/y5169e09.htm",
    "budget trésorerie financement crédit charges marge coût investissement bénéfice rentabilité poussins fonds capital",
    "Distinguer les paiements des charges imputées. Un achat encore en stock pèse sur la trésorerie. Pour juger la rentabilité, rapprocher les charges consommées des ventes acquises.",
    "Quand devez-vous payer les intrants et quand serez-vous payé ?",
    "Échéances",
  ],
  [
    "feed",
    "FAO • Poultry Development Review, nutrition",
    "2013",
    "https://www.fao.org/4/al703e/al703e00.pdf",
    "aliment ration formule sac ingrédients protéines maïs manger nourrir conversion nutrition",
    "Comparer les coûts à poids vendu et durée comparables. Le prix seul ne démontre pas que les besoins nutritionnels sont couverts. Faire contrôler la formulation par un nutritionniste.",
    "Avez-vous le poids vif vendu et les quantités consommées par phase ?",
    "Aliment",
  ],
  [
    "strain",
    "Ross • Broiler Management Handbook, registres p. 119–120",
    "2025",
    "https://tmea.aviagen.com/assets/Tech_Center/Ross_Broiler/Aviagen-ROSS-Broiler-Handbook-EN.pdf",
    "souche ross croissance cobb hybride poids pesée génétique fournisseur démarrage poussin gain retard",
    "Rapprocher les pesées de leur âge et de la taille de l’échantillon. Consigner les apports et les conditions du bâtiment avant d’interpréter une différence de poids.",
    "Quelle souche et quel âge ont les sujets pesés ?",
    "Souche",
  ],
  [
    "slow",
    "Hubbard Premium • Guide de conduite",
    "2022",
    "https://www.hubbardbreeders.com/fr/medias/15488/broilers-husbandry-guidelines-premium-chickens-premium-fr.pdf",
    "souche hubbard croissance lente intermédiaire premium durée rapide",
    "Un objectif de croissance dépend de la souche et des conditions de conduite. Séparer les lots lents et rapides et vérifier le guide correspondant au poussin livré.",
    "Le couvoir a-t-il fourni la référence commerciale exacte ?",
    "Souche",
  ],
  [
    "housing",
    "FAO • Poultry Development Review, logement p. 32–38",
    "2013",
    "https://www.fao.org/4/i3531e/i3531e04.pdf",
    "bâtiment chauffage radiant éleveuse bois gaz froid chaud chaleur température litière ventilation abri densité ambiance eau",
    "Documenter la ventilation, la qualité de la litière et la régularité des apports. Pour le chauffage, séparer combustible, appareil et coût. Confier les réglages de sécurité à un professionnel avec la notice.",
    "Quel appareil, quelle énergie et quelles observations au niveau des sujets ?",
    "Bâtiment",
  ],
  [
    "market",
    "PCP-ACEFA • Conjoncture avicole Cameroun p. 2–3",
    "2022",
    "https://www.acefa.org/assets/documents/results/Note_de_conjoncture_PCP-ACEFA_Aviculture_2022.pdf",
    "prix saison vendre écoulement fêtes marché débouchés noël pâques mars ventes acheteurs commandes invendus demande délai",
    "Comparer les ventes locales du même mois sur plusieurs années. Une fête mobile peut modifier le calendrier. Chiffrer le coût d’attente si les acheteurs tardent. Les anciens prix ne sont pas des tarifs actuels.",
    "Quel mois, quelles commandes fermes et quel délai d’écoulement ?",
    "Marché",
  ],
  [
    "health",
    "OMSA • Code terrestre 7.10, bien-être des poulets",
    "2024",
    "https://www.woah.org/fileadmin/Home/eng/Health_standards/tahc/2024/en_chapitre_aw_broiler_chicken.htm",
    "morts pertes mortalité maladie respiration fientes santé diarrhée étouffement symptômes comportement baisse faiblesse",
    "Croiser les changements de comportement, la consommation et la mortalité. Un signe isolé ne permet pas de confirmer une cause. Demander un examen vétérinaire.",
    "Depuis quand, combien de sujets et quelle évolution ?",
    "Consultation",
  ],
  [
    "cm",
    "Cameroun • BMC Veterinary Research, 153 fermes",
    "2025",
    "https://link.springer.com/article/10.1186/s12917-025-04935-1",
    "biosécurité mortalité prévention hygiène accès cameroun désinfection pertes",
    "Cette enquête camerounaise observe une association entre biosécurité et mortalité. Elle ne prédit pas le gain individuel d’une exploitation. Documenter les mesures et les autres changements simultanés.",
    "Quels changements avez-vous constatés depuis la bande précédente ?",
    "Prévention",
  ],
  [
    "medicine",
    "OMSA • Code terrestre 6.10, usage prudent",
    "2023",
    "https://www.woah.org/fileadmin/Home/eng/Health_standards/tahc/2023/chapitre_antibio_use.pdf",
    "antibiotique posologie prescription traitement médicament ordonnance dose retrait vaccin pharmacie",
    "Confirmer le produit, l’indication et le délai de retrait avec le vétérinaire. Une utilisation passée ne valide aucun nouveau traitement.",
    "Disposez-vous de la notice exacte et du protocole validé pour cette bande ?",
    "Consultation",
  ],
  [
    "records",
    "Cobb • Broiler Management Guide, registres p. 91–93",
    "2021",
    "https://www.cobbgenetics.com/assets/Cobb-Files/4d0dd628b7/Broiler-Guide_English-2021-min.pdf",
    "registre bâtiment relevés pesées eau effectif rapport quotidien",
    "Dater les relevés par bâtiment et par âge. Pour comparer la consommation, garder la même unité et préciser le nombre de sujets présents.",
    "Quel jour et quel bâtiment couvre votre relevé ?",
    "Bâtiment",
  ],
  [
    "calendar",
    "FIDA • PEA-Jeunes II Cameroun, annexe 9 §127–128",
    "2025",
    "https://webapps.ifad.org/members/eb/144/docs/french/EB-2025-144-R-5-Rapport-de-conception.pdf#page=502",
    "commercialisation fêtes pâques noël commande collecteur acheteur délai",
    "Les scénarios de commercialisation autour des fêtes dépendent des collecteurs et de l’approvisionnement. Vérifier les commandes avant de prévoir le calendrier de vente.",
    "À quelle date les acheteurs se sont-ils engagés ?",
    "Marché",
  ],
  [
    "field",
    "Teguia et al. • Nutrition et élevages de chair au Cameroun",
    "2004",
    "https://lrrd.cipav.org.co/lrrd16/1/tegu161.htm",
    "douala élevages conversion croissance mortalité alimentation coût",
    "Comparer la conversion alimentaire et les pertes en plus du poids final. Les coûts observés dans ces élevages sont historiques et doivent être remplacés par des prix locaux datés.",
    "Disposez-vous d’un prix récent pour chaque ingrédient utilisé ?",
    "Aliment",
  ],
  [
    "tracking",
    "Animals • Biosécurité en élevage de chair, Nord et Adamaoua",
    "2025",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC12189605/",
    "biosécurité suivi phase âge observations hygiène",
    "Consigner les pratiques de biosécurité et les observations aux différents âges de la bande. Une différence entre phases ne suffit pas à attribuer un effet à une intervention.",
    "À quel âge le changement a-t-il été constaté ?",
    "Prévention",
  ],
  [
    "business",
    "FAO • Products and profit from poultry, p. 15–18 et 39",
    "2011/2012",
    "https://www.fao.org/fileadmin/user_upload/slm_agronoticias/2012/06-15/Publicacion1.pdf",
    "transport frais commercialisation rentabilité débouchés livraison charges",
    "Comparer le produit des ventes aux coûts de production et de commercialisation. Un débouché plus rémunérateur peut aussi entraîner des frais de livraison supplémentaires.",
    "Qui prend en charge le transport jusqu’au client ?",
    "Marché",
  ],
].map(([id, title, date, url, topics, summary, follow, section]) => ({
  id,
  title,
  date,
  url,
  topics,
  summary,
  follow,
  section,
  revision,
  status: "documentaire",
  clinical: false,
  region: ["market", "cm", "field", "calendar", "tracking"].includes(id)
    ? "CM"
    : "international",
}));
const words = (s) => [
  ...new Set(
    String(s)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(
        (w) =>
          w.length > 2 &&
          ![
            "une",
            "des",
            "pour",
            "est",
            "les",
            "que",
            "mes",
            "mon",
            "sur",
            "dans",
            "avec",
            "comment",
            "quel",
            "quelle",
            "quels",
            "plus",
            "pas",
            "qui",
            "par",
            "entre",
            "peut",
            "sans",
            "vous",
            "faire",
          ].includes(w),
      )
      .map((w) => w.replace(/s$/, "")),
  ),
];
function update(old, next) {
  if (!Array.isArray(next) || !next.length) throw Error("Références absentes");
  const ids = new Set();
  for (const x of next) {
    if (
      !x ||
      !x.id ||
      ids.has(x.id) ||
      !/^https:\/\//.test(x.url) ||
      !x.title ||
      !x.summary ||
      !x.date ||
      !x.topics ||
      !Number.isInteger(x.revision) ||
      x.revision < 1 ||
      x.status !== "documentaire" ||
      x.conflict
    )
      throw Error("Source contradictoire ou incomplète");
    const prior = old.find((y) => y.id === x.id);
    if (
      prior &&
      JSON.stringify(prior) !== JSON.stringify(x) &&
      prior.revision >= x.revision
    )
      throw Error("Révision non incrémentée");
    ids.add(x.id);
  }
  return next;
}
function search(question, history = [], sources = cards) {
  update([], sources);
  const docs = sources.map((c) => words(c.topics + " " + c.summary));
  const query = words(question),
    context = words(
      history
        .slice(-2)
        .map((x) => x.question)
        .join(" "),
    );
  return sources
    .map((card, i) => {
      const score = (terms) =>
        terms.reduce(
          (s, w) =>
            s +
            (docs[i].includes(w)
              ? Math.log(
                  1 + docs.length / docs.filter((d) => d.includes(w)).length,
                )
              : 0),
          0,
        );
      return {
        card,
        score: score(query) * 4 + (query.length < 6 ? score(context) : 0),
      };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.card)
    .slice(0, 3);
}
const cite = (x) =>
  x.title + " (" + x.date + ", v" + x.revision + ") • " + x.url;
function validate(result, candidates) {
  if (result?.unsupported === true && Object.keys(result).length === 1)
    return [];
  if (
    !result ||
    Object.keys(result).some(
      (k) => !["evidence", "follow", "plan", "lesson"].includes(k),
    ) ||
    !Array.isArray(result.evidence) ||
    !result.evidence.length ||
    result.evidence.length > 3
  )
    throw Error("Justification absente");
  const list = result.evidence.map((x) => {
    const c = candidates.find(
      (y) => y.id === x.id && y.revision === x.revision,
    );
    if (!c || x.claim !== c.summary || Object.keys(x).length !== 3)
      throw Error("Affirmation non étayée");
    return c;
  });
  if (
    new Set(list).size !== list.length ||
    !list.some((c) => c.id === result.follow)
  )
    throw Error("Source contradictoire");
  require("./sensitivity.cjs").validate(result.plan, list);
  if (result.lesson !== undefined)
    checkLesson(result.lesson, list, result.follow);
  return list;
}
function evidence(list) {
  return {
    evidence: list.map(({ id, revision, summary }) => ({
      id,
      revision,
      claim: summary,
    })),
    follow: list[0]?.id,
  };
}
module.exports = { cards, update, search, validate, evidence, cite, revision };

function clinical(text) {
  return /sant[eé]|malad|\bmort|respir|m[eé]dic|gu[eé]ri|v[eé]t[eé]rin|ordonn|vaccin|prescri|diarr|dose|antib|traitement|diagnost|sympt[oô]|contagi|posologi|pathog|infect|d[eé]sinfect|inject|administr|parasite|grippe|virus|vermif|rem[eè]de/i.test(
    text,
  );
}
function checkLesson(lesson, list, follow) {
  const card = list.find((x) => x.id === follow);
  if (
    !card ||
    list.some((c) => ["medicine", "health", "tracking", "cm"].includes(c.id)) ||
    !lesson ||
    Object.keys(lesson).sort().join() !== "assumption,explanation,question"
  )
    throw Error("Explication non autorisée");
  const terms = words(card.topics + " " + card.summary);
  for (const [key, value] of Object.entries(lesson)) {
    if (
      typeof value !== "string" ||
      value.length < 12 ||
      value.length > 420 ||
      !/^[\p{L} ,.’'()?!-]+$/u.test(value) ||
      clinical(value) ||
      /garanti|certainement|toujours|jamais|obligatoire|assurément|ignorez|mot de passe|téléphone|adresse|clé secrète/i.test(
        value,
      ) ||
      words(value).filter((w) => terms.includes(w)).length <
        (key === "explanation" ? 2 : 1)
    )
      throw Error("Explication non étayée");
  }
  if (!lesson.question.endsWith("?")) throw Error("Question absente");
}
Object.assign(module.exports, { clinical, checkLesson });
