# Diagnostic d’incident : contrat local, v1

Le module serveur `diagnostics.cjs` accepte exclusivement un tableau de 0 à
10 000 objets `{event, surface, release}` (trois champs exacts, aucune autre
clé). L’envoyer uniquement depuis un producteur serveur de confiance capable
de classer les signaux. Tout champ ou code inconnu invalide l’ensemble du lot.
Aucun message brut, trace, URL, heure exacte, version exacte, identifiant,
compte, entité, appareil ou métadonnée HTTP ne doit entrer dans ce contrat.

- `event` : `startup-failed`, `storage-read-failed`,
  `storage-write-failed`, `sync-deferred`, `sync-conflict`,
  `auth-denied`, `pdf-failed`, `update-failed`.
- `surface` : `mobile`, `admin`, `server`.
- `release` : `stable`, `preview`, `unknown`.

`summarize(rows)` produit seulement `{version, total, groups}`, dans un ordre
stable, avec un compteur par triplet d’enums. `exportJson(rows)` sérialise
ces agrégats ; `exportPdf(rows)` génère un fichier PDF local paginé
(`Buffer`) avec des intitulés fixes et les mêmes compteurs.
Un ordre d’arrivée différent ne modifie ni le JSON ni le PDF.

Le rapport est descriptif : il ne mesure pas les utilisateurs uniques
et ne déduit aucune cause. Aucun LLM, envoi externe, identifiant ou secret
n’est utilisé. Aucun endpoint, collecte, accès réel ou changement de droits
n’est ajouté. Avant une future exposition, exiger une habilitation distincte,
une origine de données autorisée, une politique de conservation et une revue
des agrégats peu peuplés avant tout partage externe. Exécuter
`node --test admin-console/diagnostics.test.cjs`.
