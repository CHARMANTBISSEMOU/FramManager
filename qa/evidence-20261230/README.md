# Recette visuelle isolée – 30 décembre 2026

## Ce qui a réellement été exécuté

- Branche candidate issue de `work/mobile-v2` (de876871), aucun changement sur la production.
- Firebase Auth + Firestore Emulator Suite, projet **demo-frammanager**, deux comptes fictifs indépendants, plus un compte extérieur pour les tests de droits.
- Les écrans réels React Native de FramManager ont été rendus avec React Native Web dans deux contextes Chromium indépendants de 390 × 844. Les services natifs Android (SecureStore, SQLite, dialogues) sont adaptés par des ponts de recette ; ne pas confondre avec une validation Android native.
- Parcours reproduit : annuaire avec miniature, envoi de demande, badge chiffré, sélection des droits sur une ferme et une bande, acceptation, apparition dans « Mes entreprises », saisie distante du rapport (2 morts, 3,5 sacs), réception et indicateurs du PDG (98 sujets), vente distante (10 sujets × 3 500 FCFA), réception et indicateurs PDG (88 sujets, 35 000 FCFA), redémarrage des deux sessions avec jeton restauré. Pas d’opération sur de vraies données.
- Tests d’intégration Firebase : permissions de lecture/écriture, tiers, autre bande, réduction des droits et révocation, doublon, révision concurrente, reprise d'identité, conservation d'une ancienne version immuable.
- 259 tests automatisés du mobile réussis lors de la campagne, puis 15 scénarios JSX de non-régression parcourus (cinq anciens mocks AppState mis à jour et réexécutés). Les résultats ne constituent pas un taux de fiabilité en production.
- Captures 01 à 10 et 02b : données entièrement fictives. Les captures de la recette visuelle finale sont reproduites dans ce dossier.

## Blocages et portée

- L'émulateur Android officiel 37.4.5 et image API 28 x86_64 ont été installés dans le cloud. `emulator -accel-check` renvoie « KVM requires a CPU that supports vmx or svm ». Tentative TCG logicielle sans accélération : refus de créer la partition de données (4 983 Mo disponibles, 7 373 Mo exigés), même avec partition demandée 1 Go. Le PC de Charles était hors ligne. Aucune installation APK/OTA ni essai Android natif. Alternative à vérifier : Firebase Test Lab Spark, projet de recette séparé, sans facturation ; ou PC compatible / appareils isolés.
- Le pilote partage uniquement les rapports et ventes des bandes explicitement autorisées. Il ne transforme pas par magie le reste des modules locaux en espace collaboratif. Étendre et tester dépenses, magasin, pharmacie, tarifs, comptes et autres permissions avec la même séparation des données.
- Les notifications de demande/réponse sont des compteurs qui s'actualisent en premier plan via interrogation périodique ; pas de push Android annoncé. L'envoi d'une déclaration est confirmé uniquement après relecture distante. La sauvegarde privée reste séparée.
- Les demandes déjà acceptées par l'ancienne version sans droits exigent que le PDG attribue les droits. Pour les photos anciennes dont le choix de publicité n'avait pas été enregistré, confirmer la visibilité une fois : ne pas rendre publiques des images éventuellement refusées.
- Ne pas publier si le parcours natif, le fonctionnement multi-module ou les tests de restauration et de migration des données ne sont pas validés. L'autorisation de Charles de publier est conditionnée à ces contrôles.

## Deuxième lot, dépenses et préparation Android

- Dépenses manuelles (chauffage, divers et alimentation en mode manuel) : identifiant individuel, ajout, modification, suppression logique conservant les anciennes versions et rapprochement via le modèle métier original. Les reçus locaux ne sont pas partagés automatiquement. Les droits comptable et lecture seule sont isolés des rapports et ventes.
- Recette Firebase Auth/Firestore Emulator : trois suites d'intégration réussies (dont droits comptable, deux dépenses le même jour, correction distante et locale, suppression immuable, refus tiers). Recette visuelle React Native Web : 15 captures, ajout/rectification/suppression de 12 000 puis 15 000 FCFA par le membre, charges affichées chez le PDG et retour à zéro. Captures supplémentaires dans expenses/.
- Projet Firebase de recette gratuit séparé créé : `frammanager-recette-android`, Spark, Firestore Johannesburg en mode privé par défaut, fournisseur email/mot de passe et client REST configurés. Aucun document réel ni règle de production. Test Lab accessible, annonce un arrêt au 30/09/2027. La configuration de l'APK Recette utilise un package Android distinct et interdit les mises à jour de production. Le workflow complémentaire GitHub Actions sur runner standard public doit compiler un APK destiné uniquement aux émulateurs Firebase locaux, démarrer deux appareils Android KVM et vérifier visuellement les parcours. Aucun résultat Android natif ne doit être annoncé tant que cette exécution n'a pas abouti.
