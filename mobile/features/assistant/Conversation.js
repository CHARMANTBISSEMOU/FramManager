import React, { useState, useRef, useEffect } from "react";
import { Text } from "../layout/AppText";
import { Action, Field, Section, ui } from "../access/chrome";
import { cloudServices } from "../cloudBackup/services";
const { respond, client } = require("./dialogue.cjs");
const endpoint = process.env.EXPO_PUBLIC_FRAM_POULTRY_URL;
const Button = (props) => <Action mode="outline" {...props} />;
export default function Conversation({
  scope,
  slot,
  scenarios,
  useFile,
  goTo,
  interview,
  remoteClient,
}) {
  const [id, select] = useState(null);
  const band = scope.bands.find((x) => x.id === id);
  const key = JSON.stringify([scope.key, "dialogue", band?.id ?? null]);
  return (
    <>
      <Section>Discussion • {band?.name ?? "Projet de ferme"}</Section>
      <Button label="Projet sans bande" onPress={() => select(null)} />
      {scope.bands.map((x) => (
        <Button
          key={x.id}
          label={"Discuter de " + x.name}
          onPress={() => select(x.id)}
        />
      ))}
      <Thread
        key={key}
        file={key}
        {...{
          scope,
          band,
          slot,
          scenarios,
          interview,
          useFile,
          goTo,
          remoteClient,
        }}
      />
    </>
  );
}
function Thread({
  file,
  scope,
  band,
  slot,
  scenarios,
  useFile,
  goTo,
  interview,
  remoteClient,
}) {
  const [question, type] = useState(""),
    [pending, busy] = useState(false),
    [info, notice] = useState(""),
    [retry, again] = useState(null);
  const ref = useRef(null);
  const { data, save, ready, status, privacy } = useFile(file, {
    messages: [],
  });
  const history = data.messages;
  const last=history.slice().reverse().find((m)=>m.slot===slot);
  const retryTarget=retry??(last?.remoteFailed===true?{at:last.at,question:last.question,slot}:null);
  const context = { band, slot, scenarios, history };
  useEffect(() => {
    again(null);
    return () => ref.current?.abort();
  }, [slot]);
  const available = remoteClient || (endpoint && cloudServices?.auth);
  async function send(online = false, text = question, replacement = null) {
    const clean = text.trim();
    if (!clean || !ready || ref.current || pending) return;
    // A retry upgrades the saved local reply, not a second question.
    const replaceAt=replacement&&replacement.slot===slot
      ? history.findIndex((m)=>m.at===replacement.at&&m.slot===slot&&m.question===clean&&m.mode==="Recherche documentaire locale")
      : -1;
    if(replacement&&replaceAt<0){again(null);notice("Ce message n’est plus disponible. Saisissez une nouvelle question.");return;}
    const prior=replaceAt<0?history:history.slice(0,replaceAt);
    const controller = new AbortController();
    ref.current = controller;
    busy(true);
    notice("");
    try {
      let remote, remoteFailed=false, turn;
      if (online) {
        try {
          const [, , org, farm] = JSON.parse(scope.key);
          const ask =
            remoteClient ?? client({ auth: cloudServices.auth, url: endpoint });
          remote = await ask({
            question: clean,
            org,
            farm,
            band: band?.id,
            history: prior.filter((m) => m.slot === slot),
            signal: controller.signal,
          });
          if(controller.signal.aborted)return;
          turn=respond({ ...context,history:prior,question:clean,remote });
        } catch {
          if (controller.signal.aborted) return;
          remoteFailed=true;
          notice(
            "Service indisponible ou justification insuffisante. Recherche locale conservée.",
          );
        }
      }
      if (controller.signal.aborted) return;
      // Keep the original local answer if the same retry fails again.
      if(remoteFailed&&replacement)return;
      turn=turn??respond({...context,history:prior,question:clean});
      if(remoteFailed)turn={...turn,remoteFailed:true};
      const next=replaceAt<0?[...history,turn]:history.map((m,i)=>i===replaceAt?turn:m);
      if (await save({ messages: next })) {
        if(!replacement)type((old)=>old.trim()===clean?"":old);
        again(remoteFailed?{question:clean,at:turn.at,slot}:null);
      } else notice("Enregistrement non confirmé. Votre question est conservée.");
    } catch {
      notice("Réponse non vérifiable. Reformulez votre question.");
    } finally {
      if (ref.current === controller) {
        ref.current = null;
        busy(false);
      }
    }
  }
  return (
    <>
      <Text style={ui.muted}>
        Chaque envoi conserve la discussion sur cet appareil. Les mesures et
        calculs sont rapprochés ici des passages documentaires.
      </Text>
      {history.map((m, i) => (
        <React.Fragment key={i}>
          <Section>
            {m.slot ? "[" + m.slot + "] " : ""}
            {m.question}
          </Section>
          {m.lesson && (
            <>
              <Text>Explication IA • {m.lesson.explanation}</Text>
              <Text>Hypothèse à vérifier • {m.lesson.assumption}</Text>
            </>
          )}
          <Text style={ui.muted}>
            {m.at} • {m.mode}
          </Text>
          {!!m.facts.length && <Text>Observations et calculs locaux</Text>}
          {m.facts.map((x, j) => (
            <Text key={j}>{x}</Text>
          ))}
          {!!m.refs.length && <Text>Références documentaires</Text>}
          {m.refs.map((x) => (
            <React.Fragment key={x.id}>
              <Text>{x.claim}</Text>
              <Text style={ui.muted}>{x.citation}</Text>
            </React.Fragment>
          ))}
          <Text>{m.follow}</Text>
        </React.Fragment>
      ))}
      {history.at(-1)?.section && (
        <Button
          label={"Approfondir • " + history.at(-1).section}
          onPress={() => goTo(history.at(-1).section)}
        />
      )}
      {interview && (
        <Interview
          key={slot}
          {...interview}
          slot={slot}
          pending={pending}
          q={scenarios.find((s) => s.slot === slot)}
        />
      )}
      <Field
        label="Votre message"
        value={question}
        onChangeText={type}
        multiline
        maxLength={500}
      />
      <Button
        label="Envoyer et enregistrer hors ligne"
        disabled={!ready || pending || !question.trim()}
        onPress={() => send()}
      />
      {available && (
        <>
          <Text style={ui.muted}>
            Pilote de test. Utilisez uniquement une question fictive sans donnée
            privée. Seuls la question et les identifiants de références sont
            transmis au fournisseur. Le service vérifie le périmètre demandé.
          </Text>
          <Button
            label="Autoriser cet envoi au service IA"
            disabled={pending || !ready || !question.trim()}
            onPress={() => send(true)}
          />
          {!!retryTarget && (
            <Button
              label="Réessayer avec le service"
              disabled={pending || !ready}
              onPress={() => send(true, retryTarget.question, retryTarget)}
            />
          )}
        </>
      )}
      {available && history.some((x) => x.slot === slot && x.lesson) && (
        <Button
          disabled={pending || !ready}
          label="Autoriser une reformulation plus simple"
          onPress={() =>
            send(
              true,
              "Expliquez plus simplement le dernier point avec une autre question pratique.",
            )
          }
        />
      )}
      {pending && (
        <Button
          label="Annuler la recherche"
          onPress={() => {
            ref.current?.abort();
            notice("Recherche annulée.");
          }}
        />
      )}
      <Text style={ui.muted}>
        {info} {status}
      </Text>
      {privacy}
    </>
  );
}

function Interview({ form, slot, choose, confirm, ready, status, pending, q }) {
  const [open, toggle] = useState(false),
    [text, type] = useState(""),
    [message, tell] = useState("");
  const steps = require("./interview.cjs").steps(form);
  const step = steps.find((s) => s.value == null || s.value === "");
  const disabled = pending || !ready;
  async function accept() {
    try {
      const next = step.apply(text);
      if (await confirm(next)) {
        type("");
        tell("");
      }
    } catch (e) {
      tell(e.message);
    }
  }
  return (
    <>
      <Button
        label={
          open
            ? "Fermer les questions du devis"
            : "Reprendre le devis dans le fil • " + slot
        }
        onPress={() => toggle(!open)}
      />
      {open && (
        <>
          <Text>
            Chaque confirmation enregistre les scénarios du dossier local, y
            compris les modifications en cours. Aucun changement de stock, de
            rapport ou de tarif.
          </Text>
          {["A", "B", "C"]
            .filter((x) => x !== slot)
            .map((x) => (
              <Button
                key={x}
                disabled={disabled}
                label={"Continuer avec le devis " + x}
                onPress={() => choose(x)}
              />
            ))}
          {!form.plan && (
            <Button
              disabled={disabled}
              label="Partir du budget et des places"
              onPress={() =>
                confirm({ ...form, plan: form.savedPlan ?? { phases: [{}] } })
              }
            />
          )}
          {steps
            .filter((s) => s.value != null && s.value !== "")
            .map((s, i) => (
              <Text key={i}>
                {s.label} • {s.value}
              </Text>
            ))}
          {step ? (
            <>
              <Section>
                Pour le devis {slot}, quelle valeur retenir pour « {step.label}{" "}
                » ?
              </Section>
              {!!step.why && <Text>{step.why}</Text>}
              <Field
                label={"Réponse • " + step.label}
                value={text}
                onChangeText={type}
                maxLength={32}
              />
              <Button
                label={"Confirmer dans le devis " + slot}
                disabled={disabled || !text.trim()}
                onPress={accept}
              />
            </>
          ) : (
            <Text>
              {q?.error ||
                "Étapes renseignées. Vérifiez les hypothèses et les échéances dans le devis."}
            </Text>
          )}
          {q?.margin != null && <Text>Marge simulée • {q.margin} FCFA</Text>}
          <Text>{message || status}</Text>
        </>
      )}
    </>
  );
}
