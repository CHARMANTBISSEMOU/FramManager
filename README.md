# FramManager

Application mobile Expo de gestion de volailles : entreprises, fermes, bandes, rapports quotidiens, dépenses, ventes et résultats PDF.

**[Informations de configuration et de test](informations.txt)** : comptes et projets, accès aux consoles, APK Android et mises à jour OTA.

[Recette des parcours et stratégie OTA/APK](qa/RECETTE-ET-LIVRAISON.md) · [Console de super-administration (socle non déployé)](admin-console/README.md).

## Démarrer

Depuis le dossier `mobile`, exécuter `npm ci` puis `npm start`. Pour tester les mises à jour OTA, utiliser l’APK de prévisualisation.

Les données de l’app restent sur le téléphone. Les fournisseurs de connexion ont été préparés dans Firebase, mais l’intégration et la synchronisation ne sont pas encore actives dans l’application. Ne pas publier de secrets ni de données d’exploitation dans le dépôt.
