import React, { useState } from "react";
import { View } from "react-native";
const files = require("./dossiers.cjs");
import { Guide, Lots } from "./Guide";
import Clinic from "./Clinic";
import Conversation from "./Conversation";
const Workspace = React.createContext(null);
import { Text } from "../layout/AppText";
import { Action, Section, Field, ui } from "../access/chrome";
const {
  context,
  groups,
  quote,
  actual,
  references,
  mix,
  age,
} = require("./engine.cjs");
const {
  questions,
  alerts,
  orient,
  record,
  reminder,
  answer,
} = require("./advice.cjs");
const stock = require("../inventory/model.cjs");
const { profile, fields } = require("../inventory/profile.cjs");
const { market, html } = require("./period.cjs");
const format = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const n = (x) => (x == null ? "—" : format.format(x));
const Note = ({ children }) => <Text style={ui.muted}>{children}</Text>;
const Button = (props) => <Action mode="outline" {...props} />;
class Boundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <Note>
        Assistant indisponible. Les autres fonctions restent accessibles.
      </Note>
    ) : (
      this.props.children
    );
  }
}
export default function Assistant(props) {
  return (
    <Boundary>
      <Workspace.Provider value={props}>
        <Entry {...props} />
      </Workspace.Provider>
    </Boundary>
  );
}
function Entry({ state, orgId, farmId, vet = false }) {
  const [open, set] = useState(false);
  const c = context(state, orgId, farmId, vet);
  if (!c) return null;
  return (
    <>
      <Button
        label={
          (open ? "Fermer • " : "") +
          (vet ? "Vétérinaire IA" : "Assistant expert avicole")
        }
        onPress={() => set(!open)}
      />
      {open && (
        <>
          <Note>Mode local par défaut • dossiers sur cet appareil</Note>
          {vet ? (
            <Vet key={c.key} scope={c} />
          ) : (
            <Study key={c.key} scope={c} />
          )}
        </>
      )}
    </>
  );
}
function useFile(key, initial, onDelete) {
  const { state, commit } = React.useContext(Workspace);
  const row = files.read(state, key);
  const [data, set] = useState(() => ({ ...initial, ...row?.data })),
    [status, tell] = useState(""),
    [ready, enable] = useState(true),
    [confirm, ask] = useState(false);
  async function run(action) {
    if (!ready) return;
    enable(false);
    try {
      await commit((current) => files.change(current, key, action));
      if (action.type === "save") set(action.data);
      if (action.type === "delete") {
        set(initial);
        onDelete?.();
      }
      tell(
        action.type === "delete"
          ? "Dossier local effacé."
          : "Enregistré sur cet appareil.",
      );
      ask(false);
      return true;
    } catch {
      tell("Échec de l’enregistrement ou accès retiré.");
    } finally {
      enable(true);
    }
  }
  const privacy = row && (
    <>
      <Note>
        Les options concernent ce dossier enregistré. Le fichier exporté est
        lisible. Les copies déjà créées restent à protéger.
      </Note>
      <Button
        disabled={!ready}
        label={
          row.portable
            ? "Exclure de l’export JSON"
            : "Inclure dans l’export JSON"
        }
        onPress={() => run({ type: "portable" })}
      />
      {(state.cloudBackupMeta?.uid || row.uid) && (
        <Button
          disabled={!ready}
          label={
            row.uid
              ? "Exclure des prochaines sauvegardes privées"
              : "Inclure dans la sauvegarde du compte lié"
          }
          onPress={() =>
            run({ type: "cloud", uid: state.cloudBackupMeta?.uid })
          }
        />
      )}
      <Button
        disabled={!ready}
        label={confirm ? "Annuler l’effacement" : "Effacer ce dossier local"}
        onPress={() => ask(!confirm)}
      />
      {confirm && (
        <Button
          disabled={!ready}
          label="Confirmer l’effacement du dossier"
          onPress={() => run({ type: "delete" })}
        />
      )}
    </>
  );
  return {
    data,
    set,
    save: (data) => run({ type: "save", data }),
    ready,
    status,
    tell,
    privacy,
  };
}
function Inputs({ labels, form, change }) {
  return Object.entries(labels).map(([key, label]) => (
    <Field
      key={key}
      label={label}
      value={form[key] ?? ""}
      maxLength={400}
      onChangeText={(v) => change({ ...form, [key]: v })}
    />
  ));
}
function evaluate(form) {
  try {
    return quote(form);
  } catch (e) {
    return { error: e.message };
  }
}
function summary(q) {
  if (q.error) return q.error;
  return [
    ...(q.lots?.rows ?? []).map(
      (x) =>
        x.date +
        " • " +
        (x.channel || "Vente") +
        " • " +
        x.heads +
        " têtes × " +
        x.weight +
        " kg • " +
        x.price +
        " FCFA/" +
        (x.byKg ? "kg" : "tête") +
        " • " +
        n(x.revenue) +
        " FCFA • échéance " +
        x.due +
        " • reliquat " +
        n(x.balance),
    ),
    ...purchaseLines(q.plan ?? q.blend),
    ...(q.blend&&!q.blend.purchases?q.blend.detail.map(x=>x.name+" • "+x.kg+" kg consommés • "+(x.bags==null?"stock inconnu, achat non estimé":x.bags+" sacs à acheter pour "+n(x.paid)+" FCFA • reste "+x.left+" kg")):[]),
    ...(q.plan
      ? [
          q.plan.count +
            " poussins • " +
            q.plan.sold +
            " vendus prévus • " +
            n(q.plan.feed) +
            " kg consommés",
          "À payer " +
            n(q.plan.out) +
            " FCFA • disponible après réserve " +
            n(q.plan.free) +
            " FCFA",
          ...(q.plan.purchases ? [] : q.plan.detail).map(
            (x) =>
              x.name +
              (x.openingKg==null
                ? " • " + n(x.kg) + " kg utilisés • stock inconnu, achat net non estimé • budget prudent sans déduction " + n(x.paid) + " FCFA"
                : " • " +
              x.bags +
              " sacs à acheter pour " +
              n(x.paid) +
              " FCFA • " +
              n(x.kg) +
              " kg utilisés • reste " +
              n(x.left) +
              " kg"),
          ),
        ]
      : []),
    "Durée " + n(q.days) + " j • " + n(q.sacks) + " sacs équivalents de 50 kg",
    "Aliment " + n(q.food) + " FCFA • charges " + n(q.cost) + " FCFA",
    "Ventes " + n(q.revenue) + " FCFA • marge " + n(q.margin) + " FCFA",
    "Seuil " +
      n(q.floor) +
      (q.byKg ? " FCFA/kg • ROI " : " FCFA/tête • ROI ") +
      n(q.roi) +
      " %",
    "Vif vendu " +
      n(q.kg) +
      " kg • IC " +
      n(q.ic) +
      " • aliment " +
      n(q.perKg) +
      " FCFA/kg vif",
    "Marge sur ventes " + n(q.salesMargin) + " %",
    "Financement supplémentaire " + n(q.timeline?.need) + " FCFA",
    ...(q.timeline
      ? [
          "Solde minimal " +
            n(q.timeline.minimum.balance) +
            " FCFA le " +
            q.timeline.minimum.day,
          "Réserve " +
            n(q.timeline.reserve) +
            " FCFA • financement pour la préserver " +
            n(q.timeline.withReserve) +
            " FCFA",
          "Reliquat à encaisser le " +
            q.timeline.settlement +
            " • " +
            n(q.timeline.remainder) +
            " FCFA",
          "Sans échelonnement, déficit " +
            n(q.timeline.baseline) +
            " FCFA. Réduction du besoin " +
            n(q.timeline.baseline - q.timeline.need) +
            " FCFA. La marge reste inchangée.",
        ]
      : []),
    ...(q.timeline?.schedule ?? []).map(
      (x) => x.day + " • solde " + n(x.balance) + " FCFA • entrées " + n(x.incoming)+" • sorties "+n(x.outgoing),
    ),
    q.missing.length
      ? "À compléter • " + q.missing.join(", ")
      : "Calcul financier complet ; hypothèses techniques à confirmer.",
  ].join("\n");
}
const planGroups = [
  { start: groups[0][1].start, end: groups[0][1].end },
  {},
  { price: groups[2][1].price, delay: groups[2][1].delay },
];
function inputLabels(form, step) {
  if (form.lots?.length && step === 0 && !form.plan)
    return { ...planGroups[0], initial: groups[0][1].initial };
  if (form.lots?.length && step === 2)
    return form.plan
      ? {}
      : { capital: groups[2][1].capital, out: groups[2][1].out };
  if (step === 1 && !form.plan && form.blend)
    return { other: groups[1][1].other };
  const labels = form.plan ? planGroups[step] : groups[step][1];
  return step === 2 && form.byKg
    ? { ...labels, price: "Prix par kg vif (FCFA)" }
    : labels;
}
function Study({ scope }) {
  const { data, set, save, ready, status, tell, privacy } = useFile(scope.key, {
    A: {},
    B: {},
    C: {},
  });
  const [slot, choose] = useState("A"),
    [step, move] = useState(0),
    [ask, type] = useState("");
  const scenarios = ["A", "B", "C"].map((k) => ({
    slot: k,
    ...evaluate(data[k]),
  }));
  const comparison = require("./dialogue.cjs").compare(scenarios);
  const form = data[slot],
    q = evaluate(form);
  const prepare = (value) => {
    if (value.price !== form.price && value.marketSource === form.marketSource)
      value.marketSource = "";
    if (value.end !== form.end && form.marketSource) {
      value.price = "";
      value.marketSource = "";
    }
    if (value.rate !== form.rate && value.fromMix === form.fromMix)
      value.fromMix = false;
    return { ...data, [slot]: value };
  };
  const change = (value) => {
    set(prepare(value));
    tell("Modifications à enregistrer.");
  };
  return (
    <>
      <Conversation
        {...{ scope, slot, scenarios, useFile }}
        interview={{
          form,
          choose,
          ready,
          status,
          confirm: (value) => save(prepare(value)),
        }}
        goTo={(section) =>
          move(
            section === "Aliment"
              ? 1
              : ["Marché", "Échéances"].includes(section)
                ? 2
                : 0,
          )
        }
      />
      <Section>Étude et devis • {slot}</Section>
      {ready && <Guide key={slot} {...{ form, change, move }} />}
      <Note>
        Hypothèses saisies en FCFA. Laissez vide si inconnu. Les dates
        délimitent le cycle, sans correction saisonnière.
      </Note>
      {["A", "B", "C"].map((k) => (
        <Button key={k} label={"Scénario " + k} onPress={() => choose(k)} />
      ))}
      {ready && (
        <>
          <Inputs
            labels={{
              label: "Formule ou projet",
              source: "Source des tarifs et date",
            }}
            form={form}
            change={change}
          />
          <Section>
            {step + 1}/3 • {groups[step][0]}
          </Section>
          {step === 0 && (
            <Button
              label={
                form.plan
                  ? "Revenir au devis manuel"
                  : "Calculer l’effectif selon mon budget"
              }
              onPress={() =>
                change({
                  ...form,
                  plan: form.plan
                    ? undefined
                    : (form.savedPlan ?? { phases: [{}] }),
                  savedPlan: form.plan ?? form.savedPlan,
                })
              }
            />
          )}
          <Inputs
            labels={inputLabels(form, step)}
            form={form}
            change={change}
          />
          {step === 1 && (
            <FormulaPicker
              key={slot}
              form={form}
              change={change}
              tariffs={scope.tariffs(form.start)}
            />
          )}
          {form.plan && (
            <Sizing
              project={form.project}
              tariffs={step === 1 ? scope.tariffs(form.start) : []}
              start={form.start}
              end={form.end}
              plan={form.plan}
              step={step}
              update={(plan) => change({ ...form, plan })}
            />
          )}
          {step === 2 && <Lots {...{ form, change }} />}
          {step === 2 && !form.lots?.length && (
            <Button
              label={form.byKg ? "Vendre par tête" : "Vendre au kg vif"}
              onPress={() =>
                change({
                  ...form,
                  byKg: !form.byKg,
                  price: "",
                  marketSource: "",
                })
              }
            />
          )}
          {step === 2 && !form.lots?.length && !form.byKg && (
            <Market bands={scope.bands} form={form} change={change} />
          )}
          {step === 2 && <Payments form={form} change={change} />}
          {step === 1 && !form.plan && !form.blend && (
            <Recipe form={form} change={change} />
          )}
          {step > 0 && (
            <Button label="Étape précédente" onPress={() => move(step - 1)} />
          )}
          {step < 2 && (
            <Button label="Étape suivante" onPress={() => move(step + 1)} />
          )}
          <Action
            label="Enregistrer les scénarios"
            onPress={() => save(data)}
          />
        </>
      )}
      <Note>{status}</Note>
      {privacy}
      <Section>Comparaison • calcul local v3</Section>
      <Text>{comparison}</Text>
      {["A", "B", "C"]
        .filter((k) => k === slot || Object.keys(data[k]).length)
        .map((k) => (
          <Text key={k}>
            {k} • {data[k].label} {data[k].source || "Tarifs à documenter"}
            {"\n"}
            {summary(evaluate(data[k]))}
          </Text>
        ))}
      <Note>
        Aliment = kg × tarif. Les autres charges excluent cet aliment. Les
        tranches décalent les paiements et encaissements sans modifier le coût.
        Vérifiez les écarts d’âge avant comparaison.
      </Note>
      {ready && (
        <Export
          file={scope.key}
          title="Devis prévisionnel"
          lines={["Simulation locale v3 • hypothèses à confirmer • FCFA", comparison, references.economy]}
          scenarios={["A", "B", "C"]
              .filter((k) => k === slot || Object.keys(data[k]).length)
              .map((k) => ({slot:k,label:data[k].label,form:data[k],result:evaluate(data[k]),lines:[
                data[k].source || "Tarifs à documenter",
                data[k].marketSource || "",
                ...require("./project.cjs").lines(data[k].project),
                data[k].project?.include
                  ? "Chauffage et santé du guide ajoutés"
                  : "Postes du guide non ajoutés",
                ...planLines(data[k].plan),
                ...formulaLines(data[k].plan ?? data[k].blend),
                ...(data[k].installments ?? []).map(
                  (x) =>
                    (x.advance
                      ? "Acompte"
                      : x.incoming
                        ? "Encaissement"
                        : "Paiement") +
                    " • " +
                    x.date +
                    " • " +
                    x.amount +
                    " FCFA",
                ),
                ...(data[k].plan || data[k].blend
                  ? []
                  : (data[k].ingredients ?? [])
                ).map((x) =>
                  [
                    x.name || "Ingrédient",
                    (x.used || "—") + " kg utilisés",
                    (x.price || "—") + " FCFA / " + (x.pack || "—") + " kg",
                  ].join(" • "),
                ),
                ...groups.flatMap(([, fields], i) =>
                  Object.entries(inputLabels(data[k], i)).map(
                    ([key, label]) => label + " • " + (data[k][key] || "—"),
                  ),
                ),
                ...(evaluate(data[k]).plan?[evaluate(data[k]).initial+" poussins retenus"]:[]),
              ]}))}
        />
      )}
      <Section>Avant, pendant ou après la bande</Section>
      <Note>Raccourcis de calcul pour le scénario sélectionné</Note>
      {[
        "Combien de poussins ?",
        "Quel budget ?",
        "Comparer les formules",
        "Quelle marge ?",
      ].map((x) => (
        <Button key={x} label={x} onPress={() => type(x)} />
      ))}
      {!!ask && <Text>{answer(ask, q)}</Text>}
      <Section>Bandes accessibles • rapports et bilans</Section>
      {!scope.bands.length && (
        <Note>Aucune bande avec les droits d’analyse requis.</Note>
      )}
      <Comparisons scope={scope} q={q} slot={slot} />
      <Note>{references.economy}</Note>
    </>
  );
}
function History({ band: b }) {
  try {
    const r = actual(b);
    return (
      <Text>
        {b.name} • {b.arrivalDate} • J{age(b) ?? "?"} •{" "}
        {b.archived ? "archivée" : "partielle"}
        {"\n"}
        {r.coverage} rapports • mortalité enregistrée {n(r.mortality)} % •
        aliment {n(r.kg)} kg (hypothèse de 50 kg/sac){"\n"}
        {n(r.sold)} vendus • {n(b.live)} restants • recettes {n(r.revenue)} FCFA
        • marge {n(r.margin)} FCFA{"\n"}
      </Text>
    );
  } catch {
    return <Note>{b.name} • bilan incomplet</Note>;
  }
}
function Vet({ scope }) {
  const [id, select] = useState(null),
    [search, find] = useState("");
  const b = scope.bands.find((x) => x.id === id);
  const now = new Date(),
    today = new Date(now - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
  return (
    <>
      <Section>Fiches de la pharmacie</Section>
      <Field label="Chercher un produit" value={search} onChangeText={find} />
      {scope.inventory.items
        .filter(
          (x) =>
            !x.archived && x.name.toLowerCase().includes(search.toLowerCase()),
        )
        .map((x) => {
          const p = profile(x),
            rate = stock.applicableVetPrice(x, today);
          return (
            <Text key={x.id}>
              {x.name} • {p.category} •{" "}
              {n(stock.availableMilli(scope.inventory, x.id) / 1000)} {x.unit}{" "}
              en stock{"\n"}
              {n(rate?.amount)} FCFA /{" "}
              {rate?.packaging ? rate.packaging.capacity + " " : ""}
              {x.unit} • déclaration non vérifiée{"\n"}
              {Object.entries(fields)
                .filter(([k]) => k !== "notice")
                .map(([k, label]) => label + " • " + (p[k] || "inconnu"))
                .join("\n")}
              {p.expiry && p.expiry <= today
                ? "\nAttention, péremption à vérifier immédiatement."
                : ""}
            </Text>
          );
        })}
      <Note>
        Aucune substitution ou dose proposée. Confirmez la notice, le lot et le
        délai de retrait avec un vétérinaire.
      </Note>
      <Section>Consultation et calendrier • choisir une bande</Section>
      {!scope.bands.length && (
        <Note>Aucune bande accessible avec les droits de rapport.</Note>
      )}
      {scope.bands.map((x) => (
        <Button
          key={x.id}
          label={x.name + " • J" + (age(x) ?? "?")}
          onPress={() => select(x.id)}
        />
      ))}
      {b && (
        <Consult
          inventory={scope.inventory}
          today={today}
          key={b.id}
          band={b}
          file={JSON.stringify([scope.key, b.id])}
        />
      )}
    </>
  );
}
function Consult({ band: b, file, inventory, today }) {
  const { data, save, ready, status, tell, privacy } = useFile(
    file,
    {
      history: [],
      plans: [],
    },
    () => {
      edit({});
      update({});
    },
  );
  const [turn, restart] = useState(0),
    [form, edit] = useState({}),
    [plan, update] = useState({});
  const { state } = React.useContext(Workspace);
  const [scopeKey] = JSON.parse(file),
    address = JSON.parse(scopeKey);
  address[4] = "study";
  const key = JSON.stringify([JSON.stringify(address), "measurements", b.id]);
  const observations = files.allowed(state, key)
    ? files.read(state, key)?.data
    : null;
  const result = orient(form, b);
  let estimate = null,
    supplyError = "";
  try {
    estimate = require("./supply.cjs").supply(plan, inventory, today);
  } catch (e) {
    supplyError = e.message;
  }
  function append(isPlan) {
    try {
      if (isPlan && supplyError) throw Error(supplyError);
      if (isPlan)
        save({
          ...data,
          plans: [...data.plans, { ...reminder(plan, b), estimate }].sort(
            (a, b) => a.due.localeCompare(b.due),
          ),
        });
      else save({ ...data, history: [record(form, b), ...data.history] });
    } catch (e) {
      tell(e.message);
    }
  }
  return (
    <>
      <Section>
        {b.name} • {b.live} présents • J{age(b) ?? "?"}
      </Section>
      {observations && (
        <Note>
          Mesures du dossier • {observations.strain || "Souche inconnue"} •{" "}
          {observations.date || "Date inconnue"} • poids (g){" "}
          {observations.weights || "—"} • eau {observations.litres || "—"} L •
          température {observations.temperature || "—"} °C • humidité{" "}
          {observations.humidity || "—"} %
        </Note>
      )}
      {Object.values(b.reports ?? {})
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 7)
        .map((r) => (
          <Note key={r.date}>
            {r.date} • morts {n(r.deaths)} • sacs {n(r.sacks)} •{" "}
            {r.products?.map((p) => p.name).join(", ")} {r.observations}
          </Note>
        ))}
      {Object.values(b.reports ?? {})
        .filter((r) => r.products?.length)
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((r) => (
          <Note key={"products" + r.date}>
            Historique • {r.date} •{" "}
            {r.products
              .map((p) => [p.name, n(p.quantity), p.unit].join(" "))
              .join(", ")}
          </Note>
        ))}
      <Text>{result.message}</Text>
      <Note>{result.basis}</Note>
      {alerts.map((x) => (
        <Button
          key={x}
          label={(form[x] ? "✓ " : "") + x}
          onPress={() => edit({ ...form, [x]: !form[x] })}
        />
      ))}
      <Note>
        Laissez vide si inconnu. Une alerte reste possible même sans signal
        détecté.
      </Note>
      {!!data.history.length && (
        <Button
          label="Reprendre la consultation"
          onPress={() => {
            restart(turn + 1);
            edit(data.history[0].form);
          }}
        />
      )}
      <Button
        label="Nouvelle consultation"
        onPress={() => {
          restart(turn + 1);
          edit({});
        }}
      />
      <Clinic key={turn} form={form} edit={edit} urgent={result.urgent} />
      <Text>
        {result.message} {result.hypothesis}
      </Text>
      <Note>
        À préciser • {result.missing.join(", ") || "rien"}
        {"\n"}
        {result.source}
      </Note>
      <Action
        disabled={!ready}
        label="J’accepte d’enregistrer ce suivi localement"
        onPress={() => append(false)}
      />
      <Note>{status}</Note>
      {privacy}
      {data.history.map((x) => (
        <Text key={x.at}>
          {x.at} • {x.form.symptoms} • {x.form.follow} • {x.form.confirmed} •{" "}
          {x.assessment.message}
        </Text>
      ))}
      {data.history.length > 0 && (
        <Export
          file={file}
          title="Suivi vétérinaire"
          lines={[
            b.name,
            "Observations déclarées • aucune prescription automatique",
            ...data.history.flatMap((x) => [
              x.at,
              ...Object.entries(questions).map(
                ([k, label]) => label + " • " + (x.form[k] || "—"),
              ),
              x.assessment.marked.join(", "),
              x.assessment.message,
              x.assessment.basis ?? "Alerte locale non diagnostique",
              x.assessment.hypothesis,
              x.assessment.source,
            ]),
          ]}
        />
      )}
      <Section>Calendrier sanitaire</Section>
      {data.plans.map((x, i) => (
        <Text key={i}>
          {x.due} • {x.event} • {x.origin} v{x.version} • accord déclaré de{" "}
          {x.professional} le {x.approved}{" "}
          {x.estimate && supplyText(x.estimate)}
        </Text>
      ))}
      {!b.archived && (
        <>
          <Note>
            Recopiez uniquement une échéance validée. L’application ne vérifie
            pas la signature.
          </Note>
          <Inputs
            labels={{
              origin: "Référence du protocole",
              version: "Version",
              professional: "Vétérinaire",
              approved: "Accord (AAAA-MM-JJ)",
              event: "Échéance prévue",
              due: "Date prévue (AAAA-MM-JJ)",
            }}
            form={plan}
            change={(value) => update({ ...value, agreement: false })}
          />
          <Note>
            Facultatif • produit figurant au protocole. Le calcul concerne cette
            seule échéance, sans réservation.
          </Note>
          {inventory.items
            .filter((x) => !x.archived)
            .map((x) => (
              <Button
                key={x.id}
                label={"Préparation • " + x.name}
                onPress={() =>
                  update({
                    ...plan,
                    itemId: x.id,
                    unit: x.unit,
                    quantity: "",
                    agreement: false,
                  })
                }
              />
            ))}
          {!!plan.itemId && (
            <>
              <Field
                label={"Quantité totale du protocole (" + plan.unit + ")"}
                value={plan.quantity}
                onChangeText={(quantity) =>
                  update({ ...plan, quantity, agreement: false })
                }
              />
              <Note>{estimate ? supplyText(estimate) : supplyError}</Note>
              <Button
                label="Retirer le produit du rappel"
                onPress={() =>
                  update({ ...plan, itemId: null, agreement: false })
                }
              />
            </>
          )}
          <Button
            label={
              (plan.agreement ? "✓ " : "") + "Je confirme l’accord vétérinaire"
            }
            onPress={() => update({ ...plan, agreement: !plan.agreement })}
          />
          <Action
            disabled={!ready}
            label="Enregistrer le rappel local"
            onPress={() => append(true)}
          />
          <Note>{status}</Note>
        </>
      )}
    </>
  );
}

function Market({ bands, form, change }) {
  let data;
  try {
    data = market(bands, form.end);
  } catch {
    return <Note>Précisez la date de vente pour comparer le même mois.</Note>;
  }
  return (
    <>
      <Note>
        Ventes locales du mois {form.end.slice(5, 7)} avant la date cible •{" "}
        {data.count} bandes de chair soldées sur {data.years} années.{" "}
        {data.median === null
          ? "Historique insuffisant (minimum prudent de 3 bandes et 2 années)."
          : "Médiane des prix nets moyens par bande, sans correction de poids, inflation ou fêtes. Ce prix reste incertain."}
      </Note>
      {data.median != null && (
        <Text>
          Intervalle observé de {n(data.low)} à {n(data.high)} FCFA par tête.
          Volume médian écoulé par bande ce mois-là • {n(data.volume)} têtes.
          Les ventes passées ne mesurent pas la demande non satisfaite.
        </Text>
      )}
      {data.median != null && (
        <Button
          label={"Utiliser " + n(data.median) + " FCFA par tête"}
          onPress={() =>
            change({
              ...form,
              price: String(data.median),
              marketSource:
                "Médiane locale du mois " +
                form.end.slice(5, 7) +
                " au " +
                form.end +
                " • " +
                data.count +
                " bandes • " +
                data.median +
                " FCFA/tête",
            })
          }
        />
      )}
      {form.marketSource && <Note>{form.marketSource}</Note>}
    </>
  );
}
function Export({ file, title, lines, scenarios }) {
  const { state } = React.useContext(Workspace);
  const current = React.useRef(null);
  React.useLayoutEffect(() => {
    current.current = state;
    return () => {
      current.current = null;
    };
  }, [state, file]);
  const allowed = () =>
    current.current && files.canExport(current.current, file);
  const [message, tell] = useState(""), [exporting,setExporting]=useState(false);
  const busy=React.useRef(false);
  if (!files.canExport(state, file)) return null;
  async function share() {
    if(busy.current)return;
    busy.current=true;setExporting(true);
    try {
      const Print = require("expo-print"), Sharing = require("expo-sharing");
      const {File,Directory,Paths}=require("expo-file-system");
      const pdf=require("./pdf.cjs");
      if(!allowed())throw Error();
      await pdf.shareDocument({
        title,lines,scenarios,meta:pdf.metadata(current.current,file),allowed,
        canShare:()=>Sharing.isAvailableAsync(),print:options=>Print.printToFileAsync(options),
        copyNamed:(uri,name)=>{
          const folder=new Directory(Paths.cache,"fram-pdf-"+Date.now()+"-"+Math.random().toString(36).slice(2));
          folder.create();
          const dest=new File(folder,name);
          new File(uri).copy(dest);
          return dest.uri;
        },
        share:(uri,options)=>Sharing.shareAsync(uri,options),
      });
      tell("");
    } catch {
      tell("PDF indisponible sur cet appareil. Réessayez.");
    } finally {
      busy.current=false;setExporting(false);
    }
  }
  return (
    <>
      <Button label={"Partager le PDF • " + title} disabled={exporting} onPress={share} />
      {!!message && <Note>{message}</Note>}
    </>
  );
}

function Recipe({ form, change }) {
  const rows = form.ingredients ?? [];
  function update(ingredients) {
    change({
      ...form,
      ingredients,
      rate: form.fromMix ? "" : form.rate,
      fromMix: false,
    });
  }
  let cost = null,
    error = "";
  try {
    cost = mix(rows);
  } catch (e) {
    error = e.message;
  }
  return (
    <>
      {rows.map((row, i) => (
        <React.Fragment key={i}>
          <Section>Ingrédient {i + 1}</Section>
          <Inputs
            labels={{
              name: "Nom et version",
              used: "Masse utilisée (kg)",
              pack: "Masse achetée (kg)",
              price: "Prix du lot acheté (FCFA)",
            }}
            form={row}
            change={(value) =>
              update(rows.map((x, j) => (j === i ? value : x)))
            }
          />
          <Button
            label="Retirer cet ingrédient"
            onPress={() => update(rows.filter((_, j) => j !== i))}
          />
        </React.Fragment>
      ))}
      <Button
        label="Ajouter un ingrédient"
        onPress={() => update([...rows, {}])}
      />
      {!!rows.length && (
        <Note>
          {error ||
            (cost === null
              ? "Complétez les masses et les prix des ingrédients utilisés."
              : "Coût pour 50 kg • " +
                n(cost) +
                " FCFA. Équilibre nutritionnel non évalué.")}
        </Note>
      )}
      {cost != null && (
        <Button
          label="Utiliser le coût du mélange par kg"
          onPress={() =>
            change({ ...form, rate: (cost / 50).toFixed(3), fromMix: true })
          }
        />
      )}
    </>
  );
}

const { labels: budgetLabels, phaseLabels, sizing } = require("./sizing.cjs");
function planLines(plan) {
  if (!plan) return [];
  const lines = (labels) =>
    Object.entries(labels).map(
      ([key, label]) => label + " • " + (plan[key] || "—"),
    );
  return [
    "Budget et bâtiment • " + (plan.building || "Bâtiment non précisé"),
    ...lines(budgetLabels),
    ...(plan.charges ?? []).map((x) =>
      [x.name, x.qty + " × " + x.price + " FCFA"].join(" • "),
    ),
    ...(plan.recipe?[]:plan.phases).map(
      (x, i) =>
        (x.name || "Phase " + (i + 1)) +
        " • " +
        (x.grams || "—") +
        " g/sujet • " +
        (x.amount || "—") +
        " FCFA / " +
        (x.pack || "—") +
        " kg • stock initial " +
        (x.stock || "non déduit") +
        " kg",
    ),
  ];
}
function Sizing({ project, plan, update, step, tariffs, start, end }) {
  let result,
    error,
    points = [],
    lines = [];
  try {
    if (
      plan.recipe &&
      (plan.recipe.date !== start || plan.recipe.end !== (end || ""))
    )
      throw Error("Resélectionnez la formule après modification des dates.");
    result = sizing({ ...plan, project });
  } catch (e) {
    error = e.message;
  }
  const replace = (phases) => update({ ...plan, phases });
  return (
    <>
      {step === 0 && (
        <>
          <Note>
            Indiquez les places libres ou la surface et une limite validée pour
            ce bâtiment. Le calcul retient la limite la plus basse au poids
            cible, avant toute perte. Saisissez 0 pour une dépense absente.
          </Note>
          <Inputs
            labels={{
              building: "Bâtiment et source de capacité",
              ...budgetLabels,
            }}
            form={plan}
            change={update}
          />
          <Note>
            Charges supplémentaires de la bande, à exclure des montants déjà
            saisis.
          </Note>
          {(plan.charges ?? []).map((row, i) => (
            <React.Fragment key={i}>
              <Inputs
                labels={{
                  name: "Poste et unité (chauffage, santé, transport…)",
                  qty: "Quantité prévue",
                  price: "Prix unitaire (FCFA)",
                }}
                form={row}
                change={(v) =>
                  update({
                    ...plan,
                    charges: plan.charges.map((x, j) => (i === j ? v : x)),
                  })
                }
              />
              <Button
                label="Retirer la charge"
                onPress={() =>
                  update({
                    ...plan,
                    charges: plan.charges.filter((_, j) => i !== j),
                  })
                }
              />
            </React.Fragment>
          ))}
          <Button
            label="Détailler une charge"
            onPress={() =>
              update({ ...plan, charges: [...(plan.charges ?? []), {}] })
            }
          />
        </>
      )}
      {step === 1 && !plan.recipe && (
        <>
          <Note>
            Ajoutez chaque phase une fois. Les quantités incluent les pertes
            prévues et les sacs sont achetés entiers avant la vente. Aucun stock
            initial déduit si la case reste vide.
          </Note>
          {plan.phases.map((row, i) => (
            <React.Fragment key={i}>
              <Section>Phase {i + 1}</Section>
              {tariffs
                .filter((t) => !t.stages && !t.unavailable)
                .map((t, j) =>
                  t.amount == null ? (
                    <Note key={j}>
                      {t.name} • prix incomplet {t.missing?.join(", ")}
                    </Note>
                  ) : (
                    <Button
                      key={j}
                      label={
                        t.name +
                        " • " +
                        n(t.amount) +
                        " FCFA/sac" +
                        (t.available != null
                          ? " • stock actuel " + n(t.available) + " sacs"
                          : "")
                      }
                      onPress={() =>
                        replace(
                          plan.phases.map((x, k) =>
                            k === i
                              ? {
                                  ...row,
                                  name: t.name,
                                  amount: String(t.amount),
                                  pack: "",
                                }
                              : x,
                          ),
                        )
                      }
                    />
                  ),
                )}
              {!!tariffs.length && (
                <Note>
                  Le tarif est copié à la date de début. Confirmez la masse du
                  sac et actualisez le tarif si la période change.
                </Note>
              )}
              <Inputs
                labels={{
                  name: "Formule, période et source du prix",
                  ...phaseLabels,
                  stock: "Stock initial de cette phase (kg, facultatif)",
                }}
                form={row}
                change={(value) =>
                  replace(plan.phases.map((x, j) => (j === i ? value : x)))
                }
              />
              {plan.phases.length > 1 && (
                <Button
                  label={"Retirer la phase " + (i + 1)}
                  onPress={() => replace(plan.phases.filter((_, j) => i !== j))}
                />
              )}
            </React.Fragment>
          ))}
          <Button
            label="Ajouter une phase"
            onPress={() => replace([...plan.phases, {}])}
          />
        </>
      )}
      {error ? (
        <Note>{error}</Note>
      ) : (
        <>
          <Section>Maximum • {result.max} sujets</Section>
          <Text>
            Capacité retenue • {result.capacity} places. Limite pour un sujet de
            plus • {result.limits.join(", ")}.{" "}
            {result.shortfall > 0
              ? "Financement manquant pour ce palier • " +
                n(result.shortfall) +
                " FCFA."
              : ""}
          </Text>
          {result.max > 0 && (
            <>
              <Note>
                Le devis utilise le maximum par défaut. Choisissez une variante
                ou saisissez un effectif inférieur. Le solde libre exclut la
                réserve.
              </Note>
              {result.options.map((row) => (
                <Button
                  key={row.count}
                  label={
                    "Retenir " +
                    row.count +
                    " sujets • solde libre " +
                    n(row.free) +
                    " FCFA"
                  }
                  onPress={() =>
                    update({ ...plan, selected: String(row.count) })
                  }
                />
              ))}
              <Field
                label="Effectif retenu (vide pour le maximum)"
                value={plan.selected ?? ""}
                onChangeText={(selected) =>
                  update({ ...plan, selected: selected || undefined })
                }
              />
            </>
          )}
        </>
      )}
    </>
  );
}

function Payments({ form, change }) {
  const rows = form.installments ?? [];
  const replace = (installments) => change({ ...form, installments });
  return (
    <>
      <Section>Échelonner les règlements</Section>
      {!form.plan && (
        <Inputs
          labels={{ reserve: "Réserve de trésorerie facultative (FCFA)" }}
          form={form}
          change={change}
        />
      )}
      <Button
        label="Ajouter un acompte client"
        onPress={() => replace([...rows, { incoming: true, advance: true }])}
      />
      <Note>
        Le reste est payé au début et encaissé après le délai indiqué. Le calcul
        d’effectif suppose par prudence que toutes les dépenses précèdent les
        recettes.
      </Note>
      {rows.map((row, i) => (
        <React.Fragment key={i}>
          <Section>
            {row.advance
              ? "Acompte"
              : row.incoming
                ? "Encaissement"
                : "Paiement"}{" "}
            {i + 1}
          </Section>
          <Inputs
            labels={{
              date: "Date de tranche (AAAA-MM-JJ)",
              amount: "Montant de tranche (FCFA)",
            }}
            form={row}
            change={(v) => replace(rows.map((x, j) => (i === j ? v : x)))}
          />
          <Button
            label="Retirer cette tranche"
            onPress={() => replace(rows.filter((_, j) => i !== j))}
          />
        </React.Fragment>
      ))}
      <Button
        label="Décaler une dépense"
        onPress={() => replace([...rows, { incoming: false }])}
      />
      <Button
        label="Fractionner les encaissements"
        onPress={() => replace([...rows, { incoming: true }])}
      />
    </>
  );
}

const measurements = require("./measures.cjs");
function Comparisons({ scope, q, slot }) {
  const [filter, search] = useState(""),
    [metric, choose] = useState("mortality");
  const values = scope.bands.map((x) => {
    try {
      const r = actual(x);
      return {
        ...r,
        days: age(x),
        price: r.sold > 0 ? r.revenue / r.sold : null,
      }[metric];
    } catch {
      return null;
    }
  });
  const max = Math.max(1, ...values.map((x) => Math.abs(x ?? 0)));
  return (
    <>
      <Field
        label="Filtrer par bande, souche, bâtiment, formule, saison ou arrivée (AAAA-MM)"
        value={filter}
        onChangeText={search}
      />
      {Object.entries({
        mortality: "Mortalité (%)",
        days: "Durée (jours)",
        price: "Prix moyen par tête",
        sold: "Volume vendu",
        revenue: "Recettes (FCFA)",
        kg: "Aliment (kg)",
        margin: "Marge (FCFA)",
      }).map(([k, label]) => (
        <Button
          key={k}
          label={(metric === k ? "✓ " : "") + label}
          onPress={() => choose(k)}
        />
      ))}
      <Note>
        Barres proportionnelles à la plus grande valeur absolue accessible. Les
        montants négatifs apparaissent en rouge. Vérifiez les âges, souches et
        durées avant comparaison.
      </Note>
      {scope.bands.map((b, i) => (
        <BandDetail
          key={b.id}
          value={values[i]}
          max={max}
          b={b}
          scope={scope}
          q={q}
          slot={slot}
          metric={metric}
          filter={filter}
        />
      ))}
    </>
  );
}
function BandDetail({ b, scope, q, value, max, filter, slot }) {
  const [open, toggle] = useState(false);
  const { data, set, status, tell, ready, save, privacy } = useFile(
    JSON.stringify([scope.key, "measurements", b.id]),
    {},
  );
  const [compare, show] = useState(false);
  const tags = data;
  if (
    !open &&
    ![
      b.name,
      b.arrivalDate,
      tags.strain,
      tags.building,
      tags.formula,
      tags.season,
    ].some((x) => x?.toLowerCase().includes(filter.trim().toLowerCase()))
  )
    return null;
  let result,
    error,
    comparison = [],
    points = [],
    lines = [];
  try {
    result = measurements.metrics(b, data);
    points = measurements.timeline(b, data);
    lines = measurements.balance(b, data, n);
    if (compare && ready && !q.error)
      comparison = require("./learning.cjs").compareBand(b, data, q, scope.vetCategories, n);
  } catch (e) {
    error = e.message;
  }
  return (
    <>
      <History band={b} />
      {b.archived && ready && (
        <>
          <Button label={(compare ? "Masquer la comparaison • " : "Comparer au projet • ") + b.name}
            onPress={() => show(!compare)} />
          {compare && <>
            <Section>Du bilan au scénario {slot}</Section>
            {error || q.error ? <Note>{error || q.error}</Note> :
              comparison.map((line,i) => <Text key={i}>{line}</Text>)}
            <Note>Simulation locale sans modification du devis. Le tiret indique une donnée indisponible.</Note>
          </>}
        </>
      )}
      {value != null && (
        <View
          style={{ height: 8, backgroundColor: "#e0e9ee", borderRadius: 4 }}
        >
          <View
            style={{
              height: 8,
              borderRadius: 4,
              width: (100 * Math.abs(value)) / max + "%",
              backgroundColor: value < 0 ? "#b03532" : "#167565",
            }}
          />
        </View>
      )}
      <Note>
        {[data.strain, data.building, data.formula, data.season]
          .filter(Boolean)
          .join(" • ")}
      </Note>
      {result && (
        <Text>
          Ventes du {result.first ?? "—"} au {result.last ?? "—"} • viabilité{" "}
          {n(result.viability)} % • IC {n(result.ic)} • coût aliment{" "}
          {n(result.feedCost)} FCFA/kg vendu • IEP {n(result.index)}
          {"\n"}Pesée du {data.date || "—"} • {n(result.count)} sujets • moyenne{" "}
          {n(result.mean)} g • GMQ {n(result.gmq)} g/j • uniformité{" "}
          {n(result.uniform)} % • CV {n(result.cv)} %{"\n"}Eau/aliment{" "}
          {n(result.water)} L/kg • densité {n(result.density)} kg/m²
        </Text>
      )}
      <Button
        label={
          (open ? "Fermer les mesures • " : "Mesures et bilan • ") + b.name
        }
        onPress={() => toggle(!open)}
      />
      {open && ready && (
        <>
          <Note>
            Mesures facultatives de ce dossier uniquement. Les pesées sont
            conservées. Une correction à la même date remplace le point du
            graphique. Le rapport de la bande reste inchangé. Le tiret signale
            une donnée absente ou une méthode inapplicable.
          </Note>
          <Inputs
            labels={measurements.fields}
            form={data}
            change={(x) => {
              set(x);
              tell("Modifications à enregistrer.");
            }}
          />
          <Button
            label={
              (data.noTransfers ? "✓ " : "") +
              "Je confirme l’absence de transferts et de réformes"
            }
            onPress={() => set({ ...data, noTransfers: !data.noTransfers })}
          />
          {error && <Text>{error}</Text>}
          <Action
            disabled={!!error}
            label="Enregistrer les mesures"
            onPress={() => {
              try {
                save(measurements.savePoint(b, data));
              } catch (e) {
                tell(e.message);
              }
            }}
          />
          {!data.target && (
            <Button
              label="Figer le devis sélectionné pour ce bilan"
              onPress={() => {
                try {
                  save({
                    ...measurements.savePoint(b, data),
                    target: measurements.freeze(q),
                  });
                } catch (e) {
                  tell(e.message);
                }
              }}
            />
          )}
          {points.map((x) => (
            <View key={x.date}>
              <Note>
                J{x.day} • {n(x.mean)} g • {x.count} sujets
              </Note>
              <View
                style={{
                  height: 7,
                  backgroundColor: "#167565",
                  width:
                    (100 * x.mean) / Math.max(...points.map((p) => p.mean)) +
                    "%",
                }}
              />
            </View>
          ))}
          {lines.map((line, i) => (
            <Note key={i}>{line}</Note>
          ))}
          {!error && (
            <Export
              file={JSON.stringify([scope.key, "measurements", b.id])}
              title={"Bilan • " + b.name}
              lines={lines}
            />
          )}
        </>
      )}
      <Note>{status}</Note>
      {open && privacy}
    </>
  );
}

function supplyText(x) {
  return [
    x.name + " • " + n(x.requested) + " " + x.unit + " prévus",
    "Stock au " + x.today + " • " + n(x.available) + " " + x.unit,
    x.warning,
    "Manque " + n(x.missing) + " " + x.unit,
    x.packs != null ? n(x.packs) + " contenants" : "",
    "Achat estimé " + n(x.cost) + " FCFA",
  ]
    .filter(Boolean)
    .join(" · ");
}

function purchaseLines(row) {
  if (!row?.purchases) return [];

  return [
    ...row.detail.map(
      (x) =>
        x.name + " • " + n(x.kg) + " kg • charge " + n(x.expense) + " FCFA",
    ),
    ...row.purchases.map(
      (x) =>
        x.name +
        " • besoin " +
        x.kg +
        " kg • stock " +
        (x.openingKg==null?"inconnu, non déduit":x.openingKg+" kg") +
        " • manque estimé " + x.missingKg + " kg" +
        (x.openingKg==null?" • budget sans déduction pour ":" • achat ") +
        x.units +
        " × " +
        x.packKg +
        " kg • " +
        n(x.cost) +
        " FCFA • reste " + (x.leftKg==null?"inconnu":x.leftKg+" kg"),
    ),
    "Achats ingrédients estimés • " +
      n(row.purchases.reduce((a, x) => a + x.cost, 0)) +
      " FCFA",
  ];
}
function formulaLines(selection) {
  if (!selection?.recipe) return [];
  const { recipe, phases } = selection;
  return [
    recipe.name + " • " + (recipe.priceOnly ? "Prix au sac, composition inconnue" : "stock enregistré au " + recipe.date),
    ...recipe.ingredients.map(
      (x) => x.name + " • " + (x.amount ?? "—") + " FCFA / " + x.packKg + " kg",
    ),
    ...phases.map(
      (p) =>
        p.name +
        " • " +
        (p.amount || "—") +
        " FCFA / 50 kg • " +
        (p.grams || "—") +
        " g/sujet",
    ),
  ];
}
function FormulaPicker({ form, change, tariffs }) {
  const [error, tell] = useState("");
  const selected = form.plan ?? form.blend;
  function apply(selection) {
    tell("");
    if (form.plan)
      change({
        ...form,
        plan: {
          ...form.plan,
          manualPhases: form.plan.manualPhases ?? form.plan.phases,
          ...selection,
        },
      });
    else change({ ...form, blend: selection });
  }
  return (
    <>
      <Section>Formule du Magasin</Section>
      {!form.start && (
        <Note>
          Indiquez le début du cycle pour consulter les tarifs applicables.
        </Note>
      )}
      {tariffs.filter(t=>t.unavailable).map((t,i)=><Note key={"invalid-"+i}>{t.name} • {t.unavailable}</Note>)}
      {tariffs
        .filter((t) => t.stages)
        .map((t, i) => (
          <React.Fragment key={i}>
            <Button
              label={t.name}
              onPress={() => {
                try {
                  apply(require("./formula.cjs").select(t, form.end));
                } catch (e) {
                  tell(e.message);
                }
              }}
            />
            {!t.compatible && (
              <Note>
                {t.priceOnly ? "Prix au sac par âge, composition inconnue : prévision en sacs seulement." : "Composition historique non vérifiable, calcul suspendu."}
              </Note>
            )}
          </React.Fragment>
        ))}
      {!!error && <Note>{error}</Note>}
      {selected?.recipe && (
        <>
          <Text>{formulaLines(selected).join("\n")}</Text>
          <Note>
            Tarif figé au démarrage. {selected.recipe.priceOnly ? "Le calcul utilise les prix au sac, sans inventer les ingrédients." : "Les stocks sont déduits une fois par ingrédient."}{" "}
            {selected.recipe.legacy && !selected.recipe.priceOnly
              ? "Composition reconstituée depuis la recette actuelle, à confirmer."
              : ""}{" "}
            {!form.plan
              ? "Incluez les achats dans les décaissements manuels."
              : ""}
          </Note>
          {selected.recipe.priceOnly && <Note>Indiquez le stock disponible par âge en kg. Un stock global ne peut pas être déduit de plusieurs phases.</Note>}
          {selected.phases.map((p, i) => (
            <React.Fragment key={i}>
            {selected.recipe.priceOnly&&<Field label={p.name+" • stock initial (kg)"} value={p.stock??""} onChangeText={value=>apply({...selected,phases:selected.phases.map((x,j)=>j===i?{...x,stock:value}:x)})}/>}
            <Field
              key={i}
              label={p.name + " • g par poussin"}
              value={p.grams}
              onChangeText={(grams) =>
                apply({
                  ...selected,
                  phases: selected.phases.map((x, j) =>
                    i === j ? { ...x, grams } : x,
                  ),
                })
              }
            /></React.Fragment>
          ))}
          <Button
            label="Retirer la formule"
            onPress={() =>
              form.plan
                ? change({
                    ...form,
                    plan: {
                      ...form.plan,
                      phases: form.plan.manualPhases,
                      recipe: undefined,
                      manualPhases: undefined,
                    },
                  })
                : change({ ...form, blend: undefined })
            }
          />
        </>
      )}
    </>
  );
}
