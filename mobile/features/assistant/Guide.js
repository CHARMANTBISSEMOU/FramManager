import React, { useState } from "react";
import { Text } from "../layout/AppText";
import { Action, Field, Section, ui } from "../access/chrome";
const { prompts, extras } = require("./project.cjs");
const Button = (p) => <Action mode="outline" {...p} />;
export function Guide({ form, change, move }) {
  const [open, toggle] = useState(false);
  const project = form.project ?? {};
  const labels = require("./engine.cjs")
    .groups.flatMap(([, fields]) => Object.entries(fields))
    .filter(
      ([k]) =>
        !(
          form.plan &&
          [
            "initial",
            "sold",
            "weight",
            "feed",
            "rate",
            "other",
            "capital",
            "out",
          ].includes(k)
        ) &&
        !(
          form.lots?.length && ["sold", "weight", "price", "delay"].includes(k)
        ) &&
        !(form.blend && ["feed", "rate"].includes(k)),
    );
  const steps = [...prompts, ...labels.map(([k, l]) => [k, l])];
  const index = Math.min(project.index ?? 0, steps.length - 1);
  const [key, title, choices, detail] = steps[index];
  const patch = (x) => change({ ...form, project: { ...project, ...x } });
  const globalField = index >= prompts.length;
  const multi = key === "prevention";
  let note;
  try {
    const x = extras(project);
    note =
      "Chauffage " +
      (x.heat ?? "—") +
      " FCFA • santé " +
      (x.health ?? "—") +
      " FCFA";
  } catch (e) {
    note = e.message;
  }
  return (
    <>
      <Button
        label={
          open ? "Fermer le guide du projet" : "Préparer le projet pas à pas"
        }
        onPress={() => toggle(!open)}
      />
      {open && (
        <>
          <Section>
            {index + 1}/{steps.length} • {title}
          </Section>
          {!!detail && <Text style={ui.muted}>{detail}</Text>}
          {choices?.map((x) => {
            const active = multi
              ? project[key]?.includes(x)
              : project[key] === x;
            return (
              <Button
                key={x}
                label={(active ? "✓ " : "") + x}
                onPress={() =>
                  patch({
                    [key]: multi
                      ? active
                        ? project[key].filter((y) => y !== x)
                        : [...(project[key] ?? []), x]
                      : x,
                  })
                }
              />
            );
          })}
          {!multi && (
            <Field
              label="Votre réponse"
              value={(globalField ? form : project)[key] ?? ""}
              onChangeText={(v) =>
                globalField
                  ? change({ ...form, [key]: v })
                  : patch({ [key]: v })
              }
              maxLength={240}
            />
          )}
          {index > 0 && (
            <Button
              label="Question précédente"
              onPress={() => patch({ index: index - 1 })}
            />
          )}
          {index < steps.length - 1 ? (
            <Button
              label={
                (globalField ? form : project)[key]?.length
                  ? "Continuer le guide"
                  : "Passer cette question"
              }
              onPress={() => patch({ index: index + 1 })}
            />
          ) : (
            <Button
              label="Revoir le calendrier et l’effectif"
              onPress={() => {
                toggle(false);
                move(0);
              }}
            />
          )}
          <Text>{note}</Text>
          <Text style={ui.muted}>
            Inclure seulement les postes encore à financer et non comptés dans
            les autres charges. Un tiret indique une estimation manquante.
          </Text>
          <Button
            label={
              (project.include ? "✓ " : "") +
              "Ajouter chauffage et santé au devis"
            }
            onPress={() => patch({ include: !project.include })}
          />
        </>
      )}
    </>
  );
}
export function Lots({ form, change }) {
  const rows = form.lots ?? [];
  const replace = (lots) => change({ ...form, lots });
  return (
    <>
      <Section>Ventes par lots</Section>
      {!!rows.length && (
        <Text style={ui.muted}>
          Les lots remplacent les ventes globales. La date de fin est celle de
          la dernière vente. Les acomptes sont imputés aux premières échéances.
        </Text>
      )}
      {rows.map((x, i) => {
        const edit = (patch) =>
          replace(rows.map((r, j) => (i === j ? { ...r, ...patch } : r)));
        return (
          <React.Fragment key={i}>
            <Section>Vente {i + 1}</Section>
            <Button
              label={
                x.byKg ? "Passer au tarif par tête" : "Passer au tarif par kg"
              }
              onPress={() => edit({ byKg: !x.byKg, price: "" })}
            />
            {Object.entries({
              date: "Date de vente (AAAA-MM-JJ)",
              heads: "Têtes du lot",
              weight: "Poids moyen du lot (kg)",
              price: x.byKg ? "FCFA par kg du lot" : "FCFA par tête du lot",
              delay: "Délai du lot (jours)",
              channel: "Canal de vente",
            }).map(([k, label]) => (
              <Field
                key={k}
                label={label}
                value={x[k] ?? ""}
                onChangeText={(v) => edit({ [k]: v })}
                maxLength={80}
              />
            ))}
            <Button
              label={"Retirer le lot " + (i + 1)}
              onPress={() => replace(rows.filter((_, j) => i !== j))}
            />
          </React.Fragment>
        );
      })}
      <Button
        label="Ajouter un lot de vente"
        onPress={() => replace([...rows, {}])}
      />
    </>
  );
}
