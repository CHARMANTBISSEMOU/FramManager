# Assistant avicole local v1

Branche de travail `work/assistant-avicole`, issue de `work/mobile-v2` à `1a0133d`. Cette version est destinée à la recette avec des données fictives. Aucun déploiement, changement Firebase ou fournisseur distant.

## Essai sur appareil de développement

Depuis une copie de la branche, lancer `npm ci` puis `npm start -- --offline` dans `mobile`, avec les dépendances déjà téléchargées et un client Expo compatible avec le SDK du projet. Utiliser une installation de test sans compte de production. Créer un profil local, une entreprise et une ferme fictives.

1. Dans Ferme, ouvrir Assistant expert avicole. Saisir 1 000 poussins, enregistrer, fermer et rouvrir. Le dossier contient deux scénarios par utilisateur et ferme. Sauvegarde manuelle, y compris des brouillons incomplets. Les valeurs non enregistrées sont perdues à la fermeture.
2. Tester du 2026-01-01 au 2026-02-10, 950 ventes de 2 kg, 3 300 kg à 350 FCFA/kg, autres charges 1 250 000, prix de vente 3 300 par tête, capital 500 000, paiement initial 2 405 000, crédit 20 jours. Attendre une marge de 730 000 et un manque de 1 905 000 FCFA. En B, 930 ventes, 3 500 kg à 315 donnent 716 500 de marge. Adapter séparément les décaissements. Effacer un prix et contrôler le résultat incomplet. Essayer les questions sur le budget, les formules et la marge.
3. À l’étape Aliment, ajouter 20 kg d’un ingrédient acheté 4 500 FCFA les 40 kg. Attendre 5 625 FCFA par sac de 50 kg. Le transfert au devis est explicite et arrondi au millième par kg. Les frais de fabrication restent à inclure dans les autres charges.
4. Créer une bande, activer le module Pharmacie pour l’entreprise fictive. Depuis Pharmacie, choisir la ferme. Créer un produit sans notice puis modifier la catégorie et les informations facultatives. Vérifier aussi la création depuis un rapport. Les coûts et les administrations passés doivent rester identiques.
5. Dans Pharmacie de la ferme, ouvrir Vétérinaire IA, choisir la bande, signaler une mortalité brutale, vérifier l’alerte avant toute sauvegarde. Enregistrer avec accord, fermer, reprendre et consigner l’évolution. Pour vérifier le calendrier, recopier une visite fictive sur une bande active. Vérifier le refus sans accord ou avant l’arrivée. L’accord est déclaré par l’utilisateur et ne représente pas une authentification professionnelle.
6. Vérifier volontairement les deux partages PDF sur appareil de test, annuler sans envoyer puis tester rapports, ventes et stock hors connexion.

## Dictionnaire v1 et limites

- Lecture de l’état local existant via les droits de l’entreprise, de la ferme et de chaque bande. Seules les bandes de `farm.bands` sont lues. Analyse économique réservée aux comptes cumulant rapports, ventes, dépenses, résultat, finances et évolution. Consultation liée à une bande uniquement avec accès Pharmacie et rapports. Aucune lecture des fermes liées.
- `reports[date]` fournit morts, sacs, observations et administrations. `salesRecords[date]` fournit quantité et montant net acquis. Le bilan existant calcule recettes et charges. L’âge J1 commence à l’arrivée. Les sacs historiques sont supposés de 50 kg. Mortalité enregistrée sur l’effectif reçu, potentiellement partielle. Marge affichée seulement si clôture, aucun restant, couverture quotidienne des sacs et aucune charge sans prix détectée. Vérifier les oublis de saisie. Les écarts avec le scénario sélectionné sont descriptifs.
- Le mois de vente sert à proposer la médiane des prix moyens nets de chaque bande de chair soldée avant la date cible, parmi ses ventes du même mois calendaire. Seuil exploratoire choisi pour la recette de trois bandes sur deux années distinctes, sans garantie statistique. Aucun ajustement saisonnier, de souche ou de poids. L’utilisateur doit accepter le prix. Coûts et ventes prévus sont distincts des flux de trésorerie. Le formulaire simplifie ces flux à deux dates. Le moteur accepte plusieurs mouvements et calcule le déficit en fin de journée.
- `inventory.vet.items[].category` vaut « Non classé » par défaut en lecture, sans migration destructive. `vetVersions` contient les déclarations successives datées. Composition, notice, indications, retrait, péremption et source sont des textes facultatifs. Leur contenu suit le stockage et les sauvegardes existantes du catalogue. Ni leur authenticité ni les dates de péremption par lot ne sont garanties. La posologie reste consultable en édition et ne sert à aucun calcul.
- Dossiers SQLite KV distincts de l’état métier, espace `poultry-v1` par session, entreprise, ferme, et par bande pour le suivi. Pas de synchronisation ajoutée. Les données persistent sur cet appareil. Le cloisonnement applicatif ne chiffre pas le disque. Prévoir effacement, politique de conservation et contrôle des sauvegardes avant utilisation réelle. L’historique de consultation est chronologique par bande. Le PDF de suivi reprend toutes ses entrées sauvegardées. Les PDF utilisent le cache local Expo et la feuille de partage du système.
- Réponses par mots-clés, aucun modèle génératif. L’orientation locale privilégie la prudence, y compris pour toute mortalité positive des trois derniers rapports. Elle peut suralerter ou manquer un signe. Le calendrier consigne des échéances sans notification, prescription ni substitution. Aucun protocole clinique intégré.

## Références et validation

Repères vérifiés par lecture ciblée le 22 décembre 2026, révision documentaire locale v1. [FAO 2004, chapitre 8](https://www.fao.org/4/Y5169E/y5169e09.htm) pour les charges payées et calculées. [OMSA 2024, chapitre 7.10](https://www.woah.org/fileadmin/Home/eng/Health_standards/tahc/2024/en_chapitre_aw_broiler_chicken.htm) pour les indicateurs de bien-être des poulets de chair. Aucun de ces textes ne valide les règles d’urgence du logiciel. Faire réviser par un vétérinaire avicole et un nutritionniste au Cameroun.

## Vérification automatisée

Depuis mobile avec Node 24, sans modifier les dépendances Expo du projet.

```sh
node --test features/*/*.test.cjs
npm install --prefix /tmp/fram-ui react@19.2.0 react-test-renderer@19.2.0 esbuild@0.28.2
NODE_PATH=/tmp/fram-ui/node_modules node features/assistant/screens.smoke.cjs
```

Le test de parcours monte AccessScreens et Inventory, avec composants natifs, impression et partage simulés et SQLite en mémoire. React Test Renderer est déprécié. Ce test ne valide ni le rendu Android, ni Metro, ni le PDF natif.

## Travaux ultérieurs

Prévoir les courbes par souche, mesures eau, poids et uniformité, filtres et graphiques, estimation d’effectif selon capital et capacité, plusieurs phases et paiements dans le formulaire, liaison aux formules et stocks pour les devis, authentification des protocoles et revue des droits. Le point d’extension `topicHint` accepte seulement trois thèmes fixes et renvoie une valeur autorisée ou rien. Il n’est pas branché à l’interface. Avant tout raccordement, développer un service authentifié côté serveur, protéger les secrets, vérifier droits et consentements, tester les pannes et faire valider les contenus. Aucune collecte collective ni activation en production. Refaire les tests après rapprochement avec la future version mobile sur une branche d’intégration autorisée.
