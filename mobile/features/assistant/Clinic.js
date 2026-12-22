import React, { useState } from "react";
import { Image } from "react-native";
import { Text } from "../layout/AppText";
import { Field, Action } from "../access/chrome";
const { questions } = require("./advice.cjs");

export default function Clinic({ form, edit, urgent }) {
  const [step, select] = useState("symptoms"),
    [photo, show] = useState(null),
    [error, warn] = useState("");
  const order = urgent
    ? [
        "symptoms",
        "breathing",
        "affected",
        "since",
        "follow",
        "changes",
        "droppings",
        "confirmed",
      ]
    : Object.keys(questions);
  const next = order.find((k) => k !== step && !form[k]?.trim());
  async function pick() {
    try {
      warn("");
      const picker = require("expo-image-picker");
      const result = await picker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        exif: false,
        quality: 0.5,
      });
      if (!result.canceled && result.assets[0].uri.startsWith("file://"))
        show(result.assets[0].uri);
    } catch {
      warn("Photo indisponible. Le suivi écrit reste disponible.");
    }
  }
  return (
    <>
      <Field
        label={questions[step]}
        value={form[step] ?? ""}
        onChangeText={(v) => edit({ ...form, [step]: v })}
        maxLength={400}
      />
      {next && (
        <Action label="Question suivante" onPress={() => select(next)} />
      )}
      <Action
        mode="quiet"
        label="Je ne sais pas"
        onPress={() => {
          edit({ ...form, [step]: "Inconnu" });
          if (next) select(next);
        }}
      />
      {order
        .filter((k) => k !== step && form[k])
        .map((k) => (
          <Action
            mode="outline"
            key={k}
            label={questions[k] + " • " + form[k]}
            onPress={() => select(k)}
          />
        ))}
      {step !== "follow" && !form.follow && (
        <Action label="Décrire l’évolution" onPress={() => select("follow")} />
      )}
      <Text>
        Photo temporaire pour l’examen sur cet écran uniquement. Aucune analyse,
        sauvegarde ou transmission.
      </Text>
      <Action label="Choisir une photo locale avec mon accord" onPress={pick} />
      {photo && (
        <>
          <Image
            source={{ uri: photo }}
            resizeMode="contain"
            style={{ height: 180, width: "100%" }}
          />
          <Action label="Retirer la photo" onPress={() => show(null)} />
        </>
      )}
      {!!error && <Text>{error}</Text>}
    </>
  );
}
