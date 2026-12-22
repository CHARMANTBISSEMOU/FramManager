# Assistant avicole local v2

Branche de travail `work/assistant-avicole`, issue de `work/mobile-v2` à `1a0133d`. Cette version est destinée à la recette avec des données fictives. Aucun déploiement, changement Firebase ou fournisseur distant.

## Essai sur appareil de développement

Depuis une copie de la branche, lancer `npm ci` puis `npm start -- --offline` dans `mobile`, avec les dépendances déjà téléchargées et un client Expo compatible avec le SDK du projet. Utiliser une installation de test sans compte de production. Créer un profil local, une entreprise et une ferme fictives.

1. Dans Ferme, ouvrir Assistant expert avicole. Saisir 1 000 poussins, enregistrer, fermer et rouvrir. Le dossier contient trois scénarios A, B et C par utilisateur et ferme. Sauvegarde manuelle, y compris des brouillons incomplets. Les valeurs non enregistrées sont perdues à la fermeture.
2. Tester du 2026-01-01 au 2026-02-10, 950 ventes de 2 kg, 3 300 kg à 350 FCFA/kg, autres charges 1 250 000, prix de vente 3 300 par tête, capital 500 000, paiement initial 2 405 000, crédit 20 jours. Attendre une marge de 730 000 et un manque de 1 905 000 FCFA. En B, 930 ventes, 3 500 kg à 315 donnent 716 500 de marge. Adapter séparément les décaissements. Effacer un prix et contrôler le résultat incomplet. Essayer les questions sur le budget, les formules et la marge.
3. À l’étape Aliment, ajouter 20 kg d’un ingrédient acheté 4 500 FCFA les 40 kg. Attendre 5 625 FCFA par sac de 50 kg. Le transfert au devis est explicite et arrondi au millième par kg. Les frais de fabrication restent à inclure dans les autres charges.
4. Créer une bande, activer le module Pharmacie pour l’entreprise fictive. Depuis Pharmacie, choisir la ferme. Créer un produit sans notice puis modifier la catégorie et les informations facultatives. Vérifier aussi la création depuis un rapport. Les coûts et les administrations passés doivent rester identiques.
5. Dans Pharmacie de la ferme, ouvrir Vétérinaire IA, choisir la bande, signaler une mortalité brutale, vérifier l’alerte avant toute sauvegarde. Enregistrer avec accord, fermer, reprendre et consigner l’évolution. Pour vérifier le calendrier, recopier une visite fictive sur une bande active. Vérifier le refus sans accord ou avant l’arrivée. L’accord est déclaré par l’utilisateur et ne représente pas une authentification professionnelle.
6. Vérifier volontairement les deux partages PDF sur appareil de test, annuler sans envoyer puis tester rapports, ventes et stock hors connexion.

## Recette budget et bâtiment

Dans Ferme → Assistant expert avicole → Projet, choisir « Calculer l’effectif selon mon budget ». Le mode manuel reste disponible et conserve ses propres chiffres. Le calcul commence dès que les données nécessaires sont renseignées. Une case vide ne signifie pas zéro.

| Entrée fictive | Valeur |
|---|---:|
| Budget disponible | 140 000 FCFA |
| Réserve à conserver | 10 000 FCFA |
| Places libres | 150 |
| Poids cible | 2 kg |
| Charges fixes à payer | 10 000 FCFA |
| Matériel à financer | 5 000 FCFA |
| Amortissement imputé | 1 000 FCFA |
| Poussin et autres charges unitaires | 400 et 100 FCFA |
| Part non vendue | 5 % |
| Aliment par poussin reçu | 3 000 g |
| Sac de 50 kg | 10 000 FCFA |

À l’étape Aliment, vérifier **100 sujets maximum**. Six sacs coûtent 60 000 FCFA. Les décaissements atteignent 125 000 FCFA et la réserve laisse 5 000 FCFA libres. Le 101e poussin nécessite un septième sac et il manque 5 500 FCFA pour garder la réserve. Pour 90 sujets, 30 kg restent en stock. À 2 000 FCFA par tête, les 95 ventes du scénario à 100 sujets donnent une marge de 69 000 FCFA. La vente au kg vif utilise le poids cible et arrondit le total au franc. Changer d’unité efface le tarif.

- Le maximum est le plus grand entier qui satisfait simultanément le budget, les places libres et le débouché facultatif. Recherche dichotomique jusqu’à un million de sujets. La surface utile multipliée par la limite en kg/m² puis divisée par le poids cible donne une deuxième capacité arrondie vers le bas. L’utilisateur doit fournir cette limite validée. Tous les poussins sont comptés pour le bâtiment. Les ventes prévues sont arrondies vers le bas après application de la part non vendue. Ce calcul n’atteste ni la conformité du bâtiment ni la rentabilité.
- Les variantes à 90 % et 75 % du maximum sont des points de comparaison modifiables. Une sélection devenue excessive bloque le devis de ce scénario jusqu’à correction. Laisser l’effectif vide pour suivre le maximum. Le mode manuel ne vérifie pas la capacité.
- Chaque phase utilise des grammes par sujet initial, une masse par sac et un tarif. Les achats sont arrondis au sac supérieur par phase. La charge consommée est arrondie au franc par phase. La trésorerie finance les achats et le matériel. Le résultat inclut la consommation et l’amortissement. Les charges détaillées viennent **en plus** des charges fixes et unitaires. La réserve est indisponible pour le dimensionnement, mais reste dans le solde bancaire présenté.
- Les prix du magasin personnel et du stock de la ferme sont proposés à la date de début selon les droits. Après copie, vérifier la masse du sac et le tarif, notamment en cas de changement de date. Pour un aliment acheté saisi manuellement, le stock affiché reste informatif et le calcul suppose tous les sacs à acheter. Pour une recette Magasin, le stock des ingrédients est déduit selon la méthode ci-dessous. Dans les deux cas le dimensionnement suppose les dépenses financées avant les ventes.
- À la dernière étape, tester les paiements échelonnés et les ventes à crédit. Le calcul refuse une somme de tranches supérieure au total. Le PDF reprend les hypothèses du scénario en cours, y compris les données non encore enregistrées.

## Magasin → Ferme → Assistant → Aliment

Créer dans le Magasin personnel une recette Belgo, avec Maïs à 150 FCFA/kg, Son à 4 500 FCFA par sac de 40 kg. Enregistrer les deux âges, puis utiliser « Mettre à jour les prix » et confirmer le tarif. Choisir une date de début postérieure ou égale au tarif. Dans chaque scénario, sélectionner le bouton du magasin, de la formule et du code tarif. Saisir les grammes par poussin pour chaque âge.

| Âge | Composition pour 100 kg | FCFA par sac de 50 kg |
|---|---|---:|
| J1 à J15 | 100 kg Maïs | 7 500 |
| J16 à la fin | 80 kg Maïs et 20 kg Son | 7 125 |

Pour 100 poussins à 1 000 g par phase, la charge calculée est de 29 250 FCFA. Avec 120 kg de Maïs en stock et aucun Son, les achats sont de 60 kg de Maïs et un sac de Son, soit 13 500 FCFA. Les quantités d’un même ingrédient sont cumulées avant déduction du stock et arrondi. Les articles au kg peuvent être achetés au gramme, les sacs sont entiers. Stock inconnu signalé et non déduit. Le stock est celui du journal du magasin à la date de début, sans réservation ni correction des mouvements non enregistrés. En mode budget, ces achats remplacent les sacs finis dans les décaissements. En manuel, inclure ces achats une fois dans le montant total saisi.

La sélection retient le dernier tarif applicable au démarrage, départagé par code, et le fige pour le cycle. Resélectionner pour actualiser les stocks ou après changement des dates. Les prix par âge proviennent de `store.tariffs` et les nouveaux tarifs conservent leur recette. Les anciens tarifs sans composition utilisent la recette actuelle uniquement si les entrées et les totaux recalculés concordent. Cette reconstruction reste à confirmer car une composition différente peut parfois donner les mêmes totaux. En cas de divergence, le devis de cette formule est suspendu. Les anciens tarifs, opérations et rapports ne sont jamais réécrits par l’assistant.

## Échéancier et acomptes

Choisir 2 100 000 FCFA de capital et un prix de 3 300 FCFA/tête. Pour A, saisir 2 405 000 FCFA de décaissement total, puis décaler 405 000 avant la vente. Encaisser 2 200 000 à la vente, le solde de 935 000 suit le délai indiqué. Pour B, saisir 2 352 500 FCFA au total, décaler 352 500 avant la vente et utiliser « Ajouter un acompte client » de 300 000 avant ce dernier paiement.

| Scénario | Marge | Minimum de trésorerie | Financement sans réserve | Reliquat |
|---|---:|---:|---:|---:|
| A, 950 ventes | 730 000 | −305 000 | 305 000 | 935 000 |
| B, 930 ventes | 716 500 | 47 500 | 0 | 2 769 000 |

L’acompte est une fraction des ventes. Le supprimer rétablit le reliquat et le déficit de B à 252 500 FCFA. Le solde est calculé en fin de journée sans ordre intrajournalier. Si B doit conserver 50 000 FCFA de réserve, 2 500 FCFA restent à financer. Le PDF indique les acomptes, les autres tranches et le reliquat. Les flux sont en FCFA entiers.

## Mesures et bilan

Dans le comparatif de la ferme, ouvrir les mesures d’une bande. La fiche locale facultative est séparée des rapports. Les filtres utilisent la souche, la formule, la saison et le bâtiment déclarés. Les barres comparent la mortalité enregistrée, la consommation ou la marge. Les pesées individuelles en grammes donnent moyenne, uniformité à ±10 % et CV de population. Le GMQ est calculé depuis la moyenne précédente. Eau et aliment doivent porter sur le même jour. La densité utilise la dernière journée de la bande. IC et coût alimentaire par kg exigent une bande soldée et un poids total vendu. Pour l’IEP, le calcul exige en plus une seule vente le jour de clôture et la confirmation d’absence de transferts et réformes.

Le calendrier sanitaire accepte un produit et une quantité totale déjà établis par le vétérinaire. Le stock et le prix au jour de saisie produisent une estimation isolée par événement. Une péremption absente ou douteuse empêche de déduire un stock positif. Aucun cumul de réservations, commande ou calcul de dose.

## Dictionnaire et limites

- Lecture de l’état local existant via les droits de l’entreprise, de la ferme et de chaque bande. Seules les bandes de `farm.bands` sont lues. Analyse économique réservée aux comptes cumulant rapports, ventes, dépenses, résultat, finances et évolution. Consultation liée à une bande uniquement avec accès Pharmacie et rapports. Aucune lecture des fermes liées.
- `reports[date]` fournit morts, sacs, observations et administrations. `salesRecords[date]` fournit quantité et montant net acquis. Le bilan existant calcule recettes et charges. L’âge J1 commence à l’arrivée. Les sacs historiques sont supposés de 50 kg. Mortalité enregistrée sur l’effectif reçu, potentiellement partielle. Marge affichée seulement si clôture, aucun restant, couverture quotidienne des sacs et aucune charge sans prix détectée. Vérifier les oublis de saisie. Les écarts avec le scénario sélectionné sont descriptifs.
- Le mois de vente sert à proposer la médiane des prix moyens nets de chaque bande de chair soldée avant la date cible, parmi ses ventes du même mois calendaire. Seuil exploratoire choisi pour la recette de trois bandes sur deux années distinctes, sans garantie statistique. Aucun ajustement saisonnier, de souche ou de poids. L’utilisateur doit accepter le prix. Coûts et ventes prévus sont distincts des flux de trésorerie. Les tranches saisies sont déduites des totaux. Le reliquat est payé au démarrage ou encaissé à la date de vente augmentée du délai. Le moteur accepte plusieurs mouvements et calcule le déficit en fin de journée.
- `inventory.vet.items[].category` vaut « Non classé » par défaut en lecture, sans migration destructive. `vetVersions` contient les déclarations successives datées. Composition, notice, indications, retrait, péremption et source sont des textes facultatifs. Leur contenu suit le stockage et les sauvegardes existantes du catalogue. Ni leur authenticité ni les dates de péremption par lot ne sont garanties. La posologie reste consultable en édition et ne sert à aucun calcul.
- Dossiers dans la clé métier SQLite, section facultative `assistantFiles` version 1. Les adresses `poultry-v1` distinguent profil, entreprise, ferme et bande. Les données persistent sur cet appareil. Le cloisonnement applicatif ne chiffre pas le disque. Prévoir effacement, politique de conservation et contrôle des sauvegardes avant utilisation réelle. L’historique de consultation est chronologique par bande. Le PDF de suivi reprend toutes ses entrées sauvegardées. Les PDF utilisent le cache local Expo et la feuille de partage du système.
- Réponses par mots-clés, aucun modèle génératif. L’orientation locale privilégie la prudence, y compris pour toute mortalité positive des trois derniers rapports. Elle peut suralerter ou manquer un signe. Le calendrier consigne des échéances sans notification, prescription ni substitution. Aucun protocole clinique intégré.

## Références et validation

Repères vérifiés par lecture ciblée le 22 décembre 2026, révision documentaire locale v1. [FAO 2004, chapitre 8](https://www.fao.org/4/Y5169E/y5169e09.htm) pour les charges payées et calculées. [OMSA 2024, chapitre 7.10](https://www.woah.org/fileadmin/Home/eng/Health_standards/tahc/2024/en_chapitre_aw_broiler_chicken.htm) pour les indicateurs de bien-être des poulets de chair. Aucun de ces textes ne valide les règles d’urgence du logiciel. Faire réviser par un vétérinaire avicole et un nutritionniste au Cameroun.

## Persistance, export et réinitialisation

- Le module `dossiers.cjs` vérifie à la lecture et à l’écriture les droits courants. À l’ouverture, les anciennes clés autorisées sont copiées avant suppression. Si l’écriture échoue, les clés restent récupérables à la prochaine ouverture. Les clés invalides ou inaccessibles ne sont pas importées. Un échec de nettoyage ne réintroduit pas un dossier supprimé.
- Après enregistrement, l’inclusion dans un export portable et dans la sauvegarde privée se règle séparément pour chaque dossier. Les deux options sont désactivées par défaut. La seconde exige un compte déjà lié par un reçu de sauvegarde. L’autorisation est liée à son UID. Le fichier JSON portable est lisible et restaure le profil sur un espace vierge. Le protéger comme les PDF. Révoquer l’option ou effacer le dossier local ne détruit pas les copies externes. Une nouvelle sauvegarde vérifiée est nécessaire pour remplacer une ancienne copie privée.
- Le bouton d’effacement confirmé cible uniquement le dossier affiché. Pour l’étude il couvre A/B/C ensemble, pour le vétérinaire il couvre toutes les consultations et le calendrier de la bande. Les mesures ont leur propre dossier. Un changement de profil ou la perte d’accès exclut ces données des projections.
- La fonction de réinitialisation complète reste sur le chantier principal. Pour reproduire la combinaison testée, depuis la racine avec les commits disponibles, appliquer uniquement dans une copie détachée le delta du correctif. Conserver les contrôles de `pristine` sur les dossiers et `cloudResetPending`, le passage de l’UID à `pack/unpack`, le verrou de mutation et le nettoyage `beforeReset` lors du remplacement vérifié. L’écran final devra mentionner explicitement les dossiers locaux. Les anciens exports indépendants restent hors du périmètre.

```sh
git worktree add --detach /tmp/fram-reset-test HEAD
git diff 1a0133d 492451c8216631752a914ab6d946bcbcd2d1c300 > /tmp/fram-reset-test.patch
cd /tmp/fram-reset-test
git apply --3way /tmp/fram-reset-test.patch
cd mobile
node --test features/*/*.test.cjs
```

## Vérification automatisée

Depuis mobile avec Node 24, sans modifier les dépendances Expo du projet.

```sh
node --test features/*/*.test.cjs
npm install --prefix /tmp/fram-ui react@19.2.0 react-test-renderer@19.2.0 esbuild@0.28.2
NODE_PATH=/tmp/fram-ui/node_modules node features/assistant/screens.smoke.cjs
for test in ../qa/ui-smoke/*walkthrough.cjs; do NODE_PATH=/tmp/fram-ui/node_modules node "$test" || exit 1; done
```

Le test de parcours monte AccessScreens et Inventory, avec composants natifs, impression et partage simulés et SQLite en mémoire. React Test Renderer est déprécié. Ce test ne valide ni le rendu Android, ni Metro, ni le PDF natif.

Contrôle sur le code 4208d63 avec 199 tests sur la branche et 203 dans la combinaison locale, dont la réouverture après reset. Le parcours App.js crée Belgo depuis les formulaires du Magasin. Le parcours dédié vérifie aussi l’acompte, son retrait et le contenu du PDF simulé. Le transport Firestore des tests est fictif. Compilation du bundle Android Hermes avec `EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 CI=1 node_modules/.bin/expo export --platform android --output-dir /tmp/assistant-android --max-workers 2` depuis mobile après `npm ci --ignore-scripts`. Aucun build natif Gradle, APK ou déploiement. Le SDK Android manque dans cet environnement.

## Travaux ultérieurs

Restent à traiter les courbes validées par souche, les séries de pesées multiples, la modélisation des transferts et réformes, les ventes échelonnées par lot avec poids et prix différents, le stock initial des aliments finis, les prévisions saisonnières avancées, l’authentification des protocoles, les pièces jointes et la revue des droits. Les dossiers restent locaux et la sauvegarde est explicite. Le point d’extension `topicHint` accepte seulement trois thèmes fixes et renvoie une valeur autorisée ou rien. Il n’est pas branché à l’interface. Avant tout raccordement, développer un service authentifié côté serveur, protéger les secrets, vérifier droits et consentements, tester les pannes et faire valider les contenus. Aucune collecte collective ni activation en production. Refaire les tests après rapprochement avec la future version mobile sur une branche d’intégration autorisée.
