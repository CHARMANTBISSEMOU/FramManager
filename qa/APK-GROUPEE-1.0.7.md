# FramManager — préparation de l'APK groupée 1.0.7
Version native prévue : 1.0.7 (versionCode 8), paquet Android existant
`com.charmantbissemou.frammanagerv2`, canal Preview. Ne pas désinstaller
la 1.0.6 ni vider les données. Aucun APK ni OTA n’est publié par ce document.

## Périmètre
- Conservation de la session Firebase en stockage sécurisé natif.
- Pont natif Expo Notifications (le transport FCM n’est pas encore actif).
- Écrans administrateur et support préparés, activables seulement lorsque
  les droits, le relais et les tests de recette ont été validés.
- L’assistant avicole reste sur sa branche indépendante, sans fusion implicite.

## Contrôles avant compilation
- Vérifier sur Expo que le plan reste gratuit et que cette compilation
  tient dans le quota disponible ; ne jamais activer de facturation pour
  débloquer un build.
- Le profil EAS `preview-groupee` étend `test-complet` et exige le fichier
  client Android officiel du projet Firebase `frammanager-565e6`, en
  variable fichier `FRAMMANAGER_ANDROID_GOOGLE_SERVICES_FILE` de Preview.
  Le contrôle exige le numéro de projet, l’identifiant de l’application
  Android et son nom de paquet exacts. Un fichier de compte de service
  est refusé. Ne jamais committer ce fichier ni une clé de service.
- Garder les fonctionnalités distantes désactivées tant que leur service
  n’est pas réellement disponible. Une configuration cliente valide ne
  signifie pas qu’un push arrive : Expo doit encore obtenir ses identifiants
  FCM v1 dédiés et le serveur de notifications doit être vérifié.
- Après l’installation signée par-dessus la version précédente, tester
  fermeture forcée, réouverture, réseau coupé puis rétabli, déconnexion et
  réouverture, sauvegarde privée et restauration sur un espace de recette.
- Vérifier sur deux comptes distincts les droits administrateur, les
  liaisons et les notifications, sans données de production ; un reçu
  du transport doit être confirmé sur Android application fermée, et le
  relais doit produire le reçu exact `termine`, pas seulement un job vert.

Cette configuration prépare les modules natifs ensemble. Elle ne prétend
pas rendre le relais opérationnel sans son identité autorisée.

## Recette du 24 décembre 2026
- Génération native Android avec un fichier **fictif**, versionCode 8 : OK.
  Plugin Google Services, canal Android `organisation-alerts`, règles
  SecureStore d’exclusion des sauvegardes et transferts : présents.
- 12 scénarios Auth/Firestore exécutés sur les émulateurs locaux, dont
  restauration de session après redémarrage simulé, dépôt chiffré du relais,
  reçu de commande, contrôle des permissions, messagerie privée, liaisons
  inter-comptes et sauvegardes : réussis. Aucun fournisseur IA réel appelé.
- 7 parcours d’écran React simulés réussis : parcours métier Magasin /
  Pharmacie / Bandes, corbeille, import-export, signalement et reprise de
  session, notifications simulées, administration IA par relais et par API.
- Console Firebase Agrolis accessible, projet et identifiant Android vérifiés.
  La récupération du fichier client officiel via le navigateur n’a pas abouti.
  Google Cloud IAM reste inaccessible (HTTP 403 dans le navigateur cloud).
  Le relais, la clé FCM et les notifications réelles ne sont donc pas validés.
- Aucun changement apporté à la base de production ou à sa facturation.

- Raccordement logiciel Magasin / Pharmacie : client en ligne, annuaire, demandes reçues et envoyées, décision et refus des tiers vérifiés sur émulateur et parcours JSX. L'accès au vrai serveur de partage et les projections métier restent à activer. Bilan actualisé : 307 tests unitaires, 12 scénarios Firebase émulés (liaisons rejouées après extension), 8 parcours d'écran simulés.
