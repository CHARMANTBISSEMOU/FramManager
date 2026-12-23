const React = require("node:module").createRequire(
    require.resolve("react-test-renderer"),
  )("react"),
  renderer = require("react-test-renderer"),
  { act } = React;
const { DatabaseSync } = require("node:sqlite"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { createRequire } = require("node:module");
global.IS_REACT_ACT_ENVIRONMENT = true;
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE kv(k TEXT PRIMARY KEY,v TEXT)");
const storage = {
  getItem: async (k) => db.prepare("select v from kv where k=?").get(k)?.v,
  setItem: async (k, v) =>
    db.prepare("insert or replace into kv values(?,?)").run(k, v),
};
let printed,
  shared = 0, sharedUri;
function load(file) {
  const filename = path.resolve(__dirname, file + ".js"),
    local = createRequire(filename);
  const code = require("esbuild").transformSync(
    fs.readFileSync(filename, "utf8"),
    { loader: "jsx", format: "cjs" },
  ).code;
  const mod = {};
  function resolve(id) {
    if (id === "expo-image-picker")
      return {
        launchImageLibraryAsync: async () => ({
          assets: [{ uri: "file:///fixture.jpg" }],
        }),
      };
    if (id === "expo-print")
      return {
        printToFileAsync: async ({ html }) => {
          printed = html;
          return { uri: "test" };
        },
      };
    if (id === "expo-file-system")
      return {Paths:{cache:"file:///cache"},Directory:class{constructor(base,name){this.uri=base+"/"+name;}create(){}},File:class{constructor(base,name){this.uri=name?base.uri+"/"+name:base;}copy(dest){assert.ok(dest.uri.endsWith(".pdf"));}}};
    if (id === "expo-sharing")
      return {
        isAvailableAsync: async () => true,
        shareAsync: async (uri) => {shared++;sharedUri=uri;},
      };
    if (id.endsWith("cloudBackup/services"))
      return {
        cloudServices: {
          auth: {
            getSessionVersion: () => 1,
            getCurrentUser: () => ({ emailVerified: true }),
            getIdToken: async () => "fiction",
          },
        },
      };
    if (id === "react") return React;
    if (id === "expo-sqlite/kv-store") return storage;
    if (id.endsWith(".cjs")) return local(id);
    if (["./Conversation", "./Guide", "./Evolution", "./Clinic"].includes(id))
      return load(id.slice(2));
    if (id.endsWith("/Assistant")) return load("Assistant");
    if (id.endsWith("/VetProductFields"))
      return load("../inventory/VetProductFields");
    if (id.endsWith("/PeriodFields")) return { Choice: "Choice" };
    if (id.endsWith("chrome"))
      return {
        Action: "Action",
        Field: "Field",
        Tile: "Tile",
        Section: "Section",
        Intro: "Intro",
        ui: {},
      };
    if (id.endsWith("AppText")) return { Text: "Text" };
    if (id === "react-native") return { View: "View", Image: "Image" };
    return {};
  }
  new Function("module", "require", code)(mod, resolve);
  return mod.exports;
}
const band = {
  id: "b",
  name: "Lot fictif",
  day: 3,
  received: 10,
  live: 10,
  deaths: 0,
  consumed: 0,
  costs: 0,
  sales: 0,
  arrivalDate: "2026-01-01",
  archived: true,
  archivedAt: "2026-01-03",
};
const farm = { id: "f", name: "Essai", preferences: {}, bands: [band] };
let state = {
  session: "s",
  organisations: [
    {
      id: "o",
      owner: "s",
      roles: [],
      members: [{ id: "s", active: true }],
      stockModules: { vet: true },
      farms: [farm],
    },
  ],
};
let root;
async function mount(file, name) {
  const component = load(file).default;
  await act(async () => {
    root?.unmount();
    root = renderer.create(
      React.createElement(component, {
        state,
        commit: async (update) => {
          const next = update(state);
          await storage.setItem("business", JSON.stringify(next));
          Object.assign(state, JSON.parse(await storage.getItem("business")));
          return state;
        },
        route: { orgId: "o", farmId: "f", kind: "vet", name },
      }),
    );
  });
}
const control = (type, label) =>
  root.root.findAllByType(type).find((x) => x.props.label === label)?.props;
const press = (label) =>
  act(async () => {
    const p = control("Action", label);
    assert.ok(p && !p.disabled, label);
    await p.onPress();
  });
const fill = (label, value) =>
  act(async () => control("Field", label).onChangeText(value));
async function run() {
  await mount("../access/AccessScreens", "farm");
  await press("Assistant expert avicole");
  await press("Discuter de Lot fictif");
  await fill(
    "Votre message",
    "Pourquoi la croissance est-elle lente pour une souche Hubbard ?",
  );
  await press("Envoyer et enregistrer hors ligne");
  assert.match(JSON.stringify(root.toJSON()), /Hubbard Premium/);
  await press("Projet sans bande");
  assert.doesNotMatch(JSON.stringify(root.toJSON()), /Hubbard Premium/);
  await press("Discuter de Lot fictif");
  assert.match(JSON.stringify(root.toJSON()), /Hubbard Premium/);
  await press("Mesures et bilan • Lot fictif");
  await fill("Souche", "Exemple");
  await fill("Date de pesée (AAAA-MM-JJ)", "2026-01-02");
  await fill("Poids individuels (g, séparés par ;)", "60;70");
  await fill("Température mesurée (°C)", "28");
  await press("Enregistrer les mesures");
  await press("Fermer les mesures • Lot fictif");
  await press("Préparer le projet pas à pas");
  await press("Hubbard Premium");
  await press("Continuer le guide");
  await press("Passer cette question");
  await press("Fermer le guide du projet");
  await press("Scénario B");
  await press("Calculer l’effectif selon mon budget");
  const { labels, phaseLabels } = require("./sizing.cjs");
  for (const [key, val] of Object.entries({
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
  }))
    await fill(labels[key], String(val));
  await press("Étape suivante");
  for (const [key, val] of Object.entries({
    grams: 3000,
    pack: 50,
    amount: 10000,
  }))
    await fill(phaseLabels[key], String(val));
  await press("Retenir 90 sujets • solde libre 10 000 FCFA");
  await press("Enregistrer les scénarios");
  await press("Fermer • Assistant expert avicole");
  await press("Assistant expert avicole");
  await press("Scénario B");
  assert.equal(
    control("Field", "Effectif retenu (vide pour le maximum)").value,
    "90",
  );
  await fill(labels.capacity, "80");
  assert.match(JSON.stringify(root.toJSON()), /Effectif indisponible/);
  await fill("Effectif retenu (vide pour le maximum)", "");
  await press("Combien de poussins ?");
  assert.match(JSON.stringify(root.toJSON()), /80 poussins retenus/);
  await fill("Début (AAAA-MM-JJ)", "2026-01-01");
  await fill("Vente (AAAA-MM-JJ)", "2026-02-10");
  await press("Étape suivante");
  await press("Étape suivante");
  await press("Vendre au kg vif");
  await fill("Prix par kg vif (FCFA)", "1000");
  await fill("Délai de paiement après vente (jours)", "10");
  await press("Ajouter un acompte client");
  await fill("Date de tranche (AAAA-MM-JJ)", "2026-01-15");
  await fill("Montant de tranche (FCFA)", "10000");
  assert.match(
    JSON.stringify(root.toJSON()).replace(/\s/g, ""),
    /Reliquat.*142000FCFA/,
  );
  await press("Retirer cette tranche");
  assert.match(
    JSON.stringify(root.toJSON()).replace(/\s/g, ""),
    /Reliquat.*152000FCFA/,
  );
  await press("Ajouter un acompte client");
  await fill("Date de tranche (AAAA-MM-JJ)", "2026-01-15");
  await fill("Montant de tranche (FCFA)", "10000");
  await press("Partager le PDF • Devis prévisionnel");
  assert.match(printed, /Acompte • 2026-01-15 • 10000 FCFA/);
  assert.match(printed.replace(/\s/g, ""), /142000FCFA/);
  await press("Retirer cette tranche");
  await press("Fractionner les encaissements");
  await fill("Date de tranche (AAAA-MM-JJ)", "2026-02-10");
  await fill("Montant de tranche (FCFA)", "50000");
  const compact = () => JSON.stringify(root.toJSON()).replace(/\s/g, "");
  assert.match(compact(), /marge53000FCFA/);
  assert.match(compact(), /2026-02-20•solde187000FCFA/);
  await press("Retirer cette tranche");
  await press("Ajouter un lot de vente");
  await fill("Date de vente (AAAA-MM-JJ)", "2026-02-10");
  await fill("Têtes du lot", "76");
  await fill("Poids moyen du lot (kg)", "2");
  await fill("FCFA par tête du lot", "2000");
  await fill("Délai du lot (jours)", "10");
  assert.match(compact(), /marge53000FCFA/);
  await press("Retirer le lot 1");
  await press("Fractionner les encaissements");
  await fill("Date de tranche (AAAA-MM-JJ)", "2026-02-10");
  await fill("Montant de tranche (FCFA)", "50000");
  await press("Étape précédente");
  await press("Étape précédente");
  await press("Scénario A");
  await fill("Poussins reçus vivants", "1000");
  await press("Enregistrer les scénarios");
  await press("Fermer • Assistant expert avicole");
  await press("Assistant expert avicole");
  assert.equal(control("Field", "Poussins reçus vivants").value, "1000");
  await press("Étape suivante");
  await fill("Consommation totale (kg)", "3300");
  await fill("Prix par kg (FCFA)", "350");
  assert.match(JSON.stringify(root.toJSON()).replace(/\s/g, ""), /1155000FCFA/);
  await press("Ajouter un ingrédient");
  await fill("Masse utilisée (kg)", "20");
  await fill("Masse achetée (kg)", "40");
  await fill("Prix du lot acheté (FCFA)", "4500");
  await press("Utiliser le coût du mélange par kg");
  assert.equal(control("Field", "Prix par kg (FCFA)").value, "112.500");
  assert.equal(shared, 1);
  await press("Partager le PDF • Devis prévisionnel");
  assert.match(printed, /4500 FCFA/);
  assert.match(printed, /80 poussins/);
  assert.match(printed, /Prix par kg vif/);
  assert.match(printed, /Encaissement • 2026-02-10 • 50000 FCFA/);
  await mount("../inventory/Inventory", "inventory-add");
  assert.equal(control("Choice", "Catégorie (facultative)").value, "Sans catégorie");
  await press("Afficher les informations vétérinaires (facultatif)");
  await fill("Composition, concentration et unité", "Essai");
  await mount("../inventory/Inventory", "inventory-list");
  await press("Vétérinaire IA");
  await press("Lot fictif • J3");
  assert.match(JSON.stringify(root.toJSON()), /60;70/);
  await fill("Signes et comportement", "Observation fictive");
  await press("Mortalité brutale");
  await press("Question suivante");
  await fill("Respiration", "Inconnu");
  await press("Choisir une photo locale avec mon accord");
  assert.match(JSON.stringify(root.toJSON()), /fixture.jpg/);
  await press("Retirer la photo");
  await press("J’accepte d’enregistrer ce suivi localement");
  await press("Fermer • Vétérinaire IA");
  await press("Vétérinaire IA");
  await press("Lot fictif • J3");
  await press("Reprendre la consultation");
  assert.equal(
    control("Field", "Signes et comportement").value,
    "Observation fictive",
  );
  assert.match(JSON.stringify(root.toJSON()), /Contactez immédiatement/);
  await press("Partager le PDF • Suivi vétérinaire");
  assert.equal(shared, 3);
  assert.match(printed, /Observation fictive/);
  assert.match(sharedUri,/Lot fictif - Suivi vétérinaire - \d{2}\.\d{2}\.pdf$/);
  await press("Effacer ce dossier local");
  await press("Annuler l’effacement");
  await press("Effacer ce dossier local");
  await press("Confirmer l’effacement du dossier");
  assert.equal(control("Action", "Reprendre la consultation"), undefined);
  await verifyRemote();
  const study=require("./study.smoke.cjs");
  const original=state;
  state=study.seed({...state,assistantFiles:undefined});
  await study.exercise({mount,press,fill,control,read:()=>JSON.stringify(root.toJSON()).replace(/\s/g,""),output:()=>printed,snapshot:()=>JSON.stringify([state.organisations,state.feedStores])});
  state=original;
  state.session = "intrus";
  await mount("../inventory/Inventory", "inventory-list");
  assert.equal(control("Action", "Vétérinaire IA"), undefined);
  await act(async () => root.unmount());
  db.close();
  console.log("Parcours Ferme et Pharmacie réussis");
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

async function verifyRemote() {
  const { createService } = require("../../../admin-console/poultry.cjs");
  const kb = require("./knowledge.cjs");
  let offline = false;
  const server = createService({
    verify: async (token) =>
      token === "fiction" ? { uid: "fixture", email_verified: true } : null,
    authorize: async (_, s) =>
      s.org === "o" && s.farm === "f" && s.band === "b",
    generate: async ({ question, previous }) => {
      if (offline) return {};
      if (question.includes("astronomie")) return { unsupported: true };
      const again = question.includes("simplement");
      if (again) assert.ok(previous.includes("cost"));
      return {
        ...kb.evidence([kb.cards[0]]),
        lesson: {
          explanation: again
            ? "Les charges réduisent la marge tandis que les paiements réduisent la trésorerie."
            : "Un achat peut réduire la trésorerie avant que le stock soit consommé.",
          assumption: "Le stock serait payé avant les ventes.",
          question: again
            ? "Quand les paiements précèdent-ils les ventes ?"
            : "Quelle part du stock reste à payer avant les ventes ?",
        },
      };
    },
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const fetchOriginal = global.fetch;
  process.env.EXPO_PUBLIC_FRAM_POULTRY_URL = "https://fixture.invalid";
  global.fetch = (url, opts) => {
    assert.equal(url, "https://fixture.invalid/v1/dialogue");
    return fetchOriginal(
      "http://127.0.0.1:" + server.address().port + "/v1/dialogue",
      opts,
    );
  };
  try {
    await mount("../access/AccessScreens", "farm");
    await press("Assistant expert avicole");
    await press("Discuter de Lot fictif");
    await fill("Votre message", "Ma trésorerie suffit-elle ?");
    await press("Autoriser cet envoi au service IA");
    assert.match(JSON.stringify(root.toJSON()), /Sélection IA contrôlée/);
    assert.match(JSON.stringify(root.toJSON()), /Hypothèse à vérifier/);
    await press("Autoriser une reformulation plus simple");
    assert.match(JSON.stringify(root.toJSON()), /Quand les paiements/);
    await fill("Votre message", "Et pour une question sur l’astronomie ?");
    await press("Autoriser cet envoi au service IA");
    assert.match(JSON.stringify(root.toJSON()), /Hors du référentiel/);
    offline = true;
    await fill("Votre message", "Quel budget ?");
    await press("Autoriser cet envoi au service IA");
    assert.match(JSON.stringify(root.toJSON()), /Recherche locale conservée/);
    const occurrences=()=>root.root.findAllByType("Section").filter(x=>JSON.stringify(x.props.children).includes("Quel budget ?")).length;
    assert.equal(occurrences(),1);
    await press("Réessayer avec le service");
    assert.equal(occurrences(),1);
    await press("Fermer • Assistant expert avicole");
    await press("Assistant expert avicole");
    await press("Discuter de Lot fictif");
    assert.ok(control("Action","Réessayer avec le service"));
    await fill("Votre message","Brouillon suivant");
    offline = false;
    await press("Réessayer avec le service");
    assert.equal(occurrences(),1);
    assert.equal(control("Field","Votre message").value,"Brouillon suivant");
    assert.equal(control("Action", "Réessayer avec le service"), undefined);
    await press("Reprendre le devis dans le fil • A");
    await press("Continuer avec le devis C");
    await press("Reprendre le devis dans le fil • C");
    await press("Partir du budget et des places");
    await fill("Réponse • Budget disponible (FCFA)", "2100000");
    await press("Confirmer dans le devis C");
    await press("Fermer • Assistant expert avicole");
    await press("Assistant expert avicole");
    await press("Reprendre le devis dans le fil • A");
    await press("Continuer avec le devis C");
    await press("Reprendre le devis dans le fil • C");
    assert.ok(control("Field", "Réponse • Réserve à conserver (FCFA)"));
    assert.match(JSON.stringify(root.toJSON()), /2100000/);
  } finally {
    delete process.env.EXPO_PUBLIC_FRAM_POULTRY_URL;
    global.fetch = fetchOriginal;
    server.closeAllConnections();
    server.close();
  }
}
