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
        {...{ scope, band, slot, scenarios, useFile, goTo, remoteClient }}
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
  remoteClient,
}) {
  const [question, type] = useState(""),
    [pending, busy] = useState(false),
    [info, notice] = useState(""),
    [retry, again] = useState("");
  const ref = useRef(null);
  const { data, save, ready, status, privacy } = useFile(file, {
    messages: [],
  });
  const history = data.messages;
  const context = { band, slot, scenarios, history };
  useEffect(() => () => ref.current?.abort(), []);
  const available = remoteClient || (endpoint && cloudServices?.auth);
  async function send(online = false, text = question) {
    const clean = text.trim();
    if (!clean || !ready || pending) return;
    const controller = new AbortController();
    ref.current = controller;
    busy(true);
    notice("");
    again("");
    try {
      let remote;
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
            history,
            signal: controller.signal,
          });
        } catch {
          if (controller.signal.aborted) return;
          notice(
            "Service indisponible ou justification insuffisante. Recherche locale conservée.",
          );
          again(clean);
        }
      }
      if (controller.signal.aborted) return;
      const turn = respond({ ...context, question: clean, remote });
      if (await save({ messages: [...history, turn] })) type("");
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
          <Section>{m.question}</Section>
          <Text style={ui.muted}>
            {m.at} • {m.mode}
          </Text>
          {m.facts.map((x, j) => (
            <Text key={j}>{x}</Text>
          ))}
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
          {!!retry && (
            <Button
              label="Réessayer avec le service"
              onPress={() => send(true, retry)}
            />
          )}
        </>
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
