# Revue périodique des incidents — pilote désactivé
Cette brique ne déploie rien et n'appelle aucune IA. Elle n'exige pas de
nouveau service public pour le calcul en lui-même. Un exécuteur de confiance
doit néanmoins être lancé quand le téléphone est éteint. Une page web seule
ou un minuteur React Native arrêté ne constituent pas un planificateur.

## Contrat
- Administration : `FRAM_ADMIN_PERIODIC_REVIEW=on` dans un environnement serveur
  autorisé avec ADC, droits restreints, projet Firebase isolé. Toujours conserver
  désactivé en production jusqu'à validation. Droits dédiés `reviews` et
  `reviews.write` via registre super-admin, claim et MFA existants.
- GET /api/admin/reviews/settings : intervalle/cursor, ou null.
- POST même chemin : JSON strict `{"intervalHours":168}`, 1 à 168 heures,
  origine HTTPS exacte, contrôle MFA récent et habilitation revérifiée.
  La modification de la fréquence ne saute aucune heure déjà attendue.
- GET /api/admin/reviews/latest, puis GET /api/admin/reviews/{id}
  et /api/admin/reviews/{id}/pdf : résultat et rapport, privés.
  Une autre application native peut utiliser un transport distinct vérifié,
  mais n'a pas le droit de contourner les vérifications.
- Les collections `frammanagerReviewControl`, `frammanagerReviewHours`,
  `frammanagerReviewRuns` doivent rester **interdites aux clients**. Après
  configuration l'exécuteur examine la prochaine fenêtre fermée, une seule
  par invocation. L'absence de données n'est jamais équivalente à zéro.

## Source de confiance et test
Le collecteur doit certifier chacune des heures UTC **après** avoir vérifié
que tous ses producteurs raccordés ont été lus. Si un producteur manque,
ne pas certifier. Une heure effectivement vide peut être certifiée vide.
Les fichiers d'entrée (maximum 100 ko et 300 opérations par heure) sont
exclusivement des objets JSON normalisés :
```
{"hour":1780000000000,"events":[{"id":"<64 caractères hexadécimaux, empreinte opaque d’une opération>","event":"sync-conflict","surface":"mobile","release":"preview"}]}
```
Le nombre d'heure de l'exemple est à remplacer par un début d'heure UTC
multiple de 3 600 000, et fermé. Les codes sont ceux de diagnostics.cjs.
Aucun identifiant d'utilisateur, ticket, entreprise, contenu de message,
prix, sauvegarde, corps réseau, pile d'erreur ou secret n'est accepté.
Le collecteur ne doit jamais transformer un dépassement en troncature
certifiée. Les heures certifiées sont immuables ; doublons identiques acceptés,
contradictions rejetées. Le même état incomplet est réexaminé jusqu'à
complétude. Plus de 10 000 opérations distinctes dans la fenêtre donne
une couverture incomplète, jamais une conclusion positive ; réduire la
fenêtre et valider la capacité avant usage à grande échelle.

Un opérateur de confiance avec ADC et accès à un **projet de test** peut
importer une heure déjà filtrée et certifiée :
```
node admin-console/run-periodic-review.cjs --certified-hour /chemin/test.json
node admin-console/run-periodic-review.cjs
```
Le résultat stable de période est disponible dans le registre de revues.
Ce pilote n'est pas un collecteur général de logs, ne transmet pas de
notifications et ne connecte pas de chat IA : le statut peut servir de source
au futur message d'administration sans exposer les données brutes.
Il faut raccorder les producteurs de diagnostics aux heures certifiées,
démontrer la couverture réelle, puis brancher l'IA et le chat avec leurs
propres limites. Le PDF expose les signaux et la couverture, pas une cause
certaine ni une analyse IA fictive. Ne pas transformer le travail hebdomadaire
en une simple invocation du producteur push horaire existant.

## Interface native
La projection privée `frammanagerNativeReviewProjection/{settings,latest}`
est écrite uniquement par les transactions de confiance ; le compte natif
MFA peut lire avec le droit `reviews`. Il peut demander une fréquence via
`frammanagerNativeReviewRequests/{son uid}` avec le droit
`reviews.write` et un timestamp serveur. Aucun droit d'accès mobile aux heures,
runs ou curseurs. Le runner applique les demandes en recontrôlant l'habilitation
et initialise atomiquement le premier réglage à 168 h, sans écraser un réglage
préexistant. Usage isolé uniquement : lancer le runner reste nécessaire.

## Source automatique des diagnostics de synchronisation reçus
Option distincte, **désactivée par défaut** : `FRAM_ADMIN_RECEIVED_SYNC_SOURCE=on`
(en plus de `FRAM_ADMIN_PERIODIC_REVIEW=on`). Le collecteur privé lit seulement
le groupe `syncDiagnosticEvents`, par heure UTC fermée de `createdAt`
attribué par Firestore. Les événements sont immuables, soumis au consentement
du compte, et limités aux trois codes de synchronisation du protocole.
L'index de groupe ascendant `createdAt` est fourni dans
`firebase/support-pilot.indexes.json` ; il doit être opérationnel en test
avant de planifier la commande. Sans index, en cas de refus/échec de requête,
code inattendu ou plus de 300 documents dans une heure, la couverture de
cette heure reste incomplète, même si un certificat antérieur existe.
Les certificats automatiques sont séparés des certificats importés du pilote ;
la commande refuse leur import manuel lorsque cette option est activée.

Un compte de service de confiance, à privilèges restreints, exécute
`node admin-console/run-periodic-review.cjs` selon une cadence externe.
L'intervalle initial est **168 heures**, modifiable de 1 à 168 heures par
l'administrateur. Si une fenêtre n'est pas due, aucun scan. Une fenêtre due
lit toutes ses heures, déduplique les identifiants techniques en mémoire,
conserve uniquement leurs empreintes techniques et les classifications
prédéfinies dans les certificats, puis publie des **compteurs sans UID**.
Une fenêtre incomplète ne déplace pas le curseur. Le prochain passage la
réessaye ; le planificateur doit être suffisamment fréquent pour traiter
les demandes de réglage et rattraper progressivement les fenêtres échues.
Ni le Push ni les appels IA ne sont déclenchés par cette commande.

La couverture signifie **lecture des événements déjà reçus par le serveur**,
pas couverture de tous les téléphones ni constat de leur santé. Une heure
sans document signifie zéro signal reçu ; les pannes sans consentement,
non transmises, appareils hors ligne et files locales perdues restent
inconnues. Aucun diagnostic causal automatique n'est affirmé. Un PDF
indique cette limite. Avant activation réelle, confirmer que le protocole et
l'index fonctionnent sur un projet de test, collecter uniquement des données
fictives, puis tester un vrai délai de réception. Ne déployer ni l'index ni
le planificateur en production à partir de cette documentation seule.
