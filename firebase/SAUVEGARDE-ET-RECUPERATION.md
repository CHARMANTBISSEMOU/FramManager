# Compte Firebase et récupération FramManager

## Parcours
1. Depuis Paramètres, ouvrir **Compte Firebase et sauvegarde**, créer un
   compte e-mail ou se connecter. À l’inscription, le premier e-mail est
   demandé automatiquement. Après avoir ouvert son lien, cliquer sur
   **Vérifier mon adresse** : aucun nouvel e-mail n’est envoyé. Le renvoi
   est temporairement bloqué après un envoi ou si Firebase limite les
   demandes. Vérifier les indésirables avant de renvoyer. Le bouton **Mot de
   passe oublié** transmet une demande à Firebase sans afficher si l’adresse
   existe. Firebase doit avoir la protection d’énumération activée ; un
   message générique seul ne protège pas l’API distante.
2. Sur l’ancien appareil, **Sauvegarder maintenant**. La personne voit le
   compte destinataire et confirme. Un numéro et une date apparaissent
   après confirmation du serveur. Après la première copie, le réglage de
   sauvegarde automatique reste facultatif. Il envoie les modifications
   seulement pendant une session Firebase ouverte. Une modification reste
   d’abord enregistrée localement ; le statut indique si elle est en retard.
3. Sur un appareil neuf, se connecter au même compte, afficher la sauvegarde
   disponible, puis **Récupérer sur ce téléphone** et confirmer. On retrouve
   le profil local, ses entreprises, fermes, bandes et données métier. L’ID
   Firebase n’est pas l’ID du profil local. Aucun rôle de serveur n’est
   déduit de la copie restaurée.
4. Un espace déjà créé sur le nouvel appareil n’est **jamais** écrasé.
   Si la sauvegarde en ligne a changé depuis la dernière copie connue de
   cet appareil, la nouvelle écriture est refusée. Ne pas conseiller
   d’effacer ses données ou de désinstaller l’application pour lever ce refus.

## Ce qui est sauvegardé, et ce qui ne l’est pas
Copie privée de l’état métier SQLite, dont rapports, ventes, participants,
formules, prix, stocks et messages locaux, sous le compte confirmé. Écriture
atomique Firestore avec contrôle de concurrence ; ni photo de profil, ni
photos produits, ni pièces jointes PDF locales ne sont transférées : les
PDF de bilan restent régénérables. Pas de jeton, clé ni mot de passe dans
la copie ni dans SQLite. Les fichiers demanderont un chantier de stockage
privé séparé. La copie actuelle est limitée à douze segments de 100 000
unités UTF-16 : au-delà on refuse sans rien envoyer. Ce n’est pas une
synchronisation multi-utilisateur ; aucun compte de production restauré lors
des essais.

Dans l’APK 1.0.6 déjà publiée, la session Firebase reste en mémoire :
une fermeture complète nécessite une reconnexion en ligne. Le correctif
de la prochaine APK ajoute Expo SecureStore (Android Keystore / iOS Keychain).
Seuls l’identifiant du projet, l’UID et le jeton de renouvellement sont
conservés dans le stockage sécurisé de l’appareil, jamais le mot de passe
ni le jeton ID, ni aucun de ces éléments dans SQLite ou dans un export.
Au redémarrage, le jeton est renouvelé et le compte relu sur Firebase avant
d’autoriser une sauvegarde. Hors ligne, les données locales restent utilisables
et la restauration de session est réessayée au premier plan. Une session
révoquée ou d’un autre projet/UID est refusée et effacée. La déconnexion
efface le stockage sécurisé ; si cet effacement échoue, une erreur explicite
invite à réessayer. La session administrateur séparée ne bénéficie pas de
cette conservation et doit repasser sa vérification renforcée.
La connexion n’est visible que si les deux paramètres publics sont fournis
au build. Les règles côté serveur obligent le vrai UID et une adresse confirmée.
La nouvelle dépendance native impose une APK groupée et non une OTA 1.0.6.
La recette automatisée simule le redémarrage des processus, le renouvellement,
la perte de réseau, la révocation et les changements de compte. Avant diffusion,
valider la fermeture forcée et la réouverture sur Android réel, ainsi que
la déconnexion puis réouverture, avec un compte de recette. La récupération
sur un nouveau téléphone nécessite toujours une connexion à ce compte.

## Configuration et recette hors production
- Paramètres publics au build : EXPO_PUBLIC_FRAMMANAGER_FIREBASE_PROJECT_ID et
  EXPO_PUBLIC_FRAMMANAGER_FIREBASE_API_KEY (configuration de l’application
  cliente, pas une clé Admin). Ne jamais ajouter une clé de compte de service
  ou un jeton au code. Restreindre la configuration cliente selon les
  recommandations Firebase et valider les quotas, règles et accès.
- Projet isolé : demo-frammanager dans Firebase Emulator Suite. Lancer
  npm run test:backup depuis firebase/ après installation du CLI compatible
  avec la version Java. La recette refuse toute exécution hors des deux
  émulateurs locaux. Elle teste vérification d’adresse, changement réel
  d’un mot de passe fictif et reconnexion, deux comptes différents, deux
  clients sur le même compte, écriture concurrente et stockage local.
- Les règles privées de `backup-only.rules` sont publiées sur Firestore ;
  les accès client hors sauvegarde restent refusés. La recette locale
  utilise ces mêmes règles. Vérifier aussi la récupération sur deux
  appareils. Le premier envoi est confirmé dans l’application avec le
  compte destinataire ; il ne se déclenche pas par la seule connexion.
- Le compte e-mail et la sauvegarde utilisent HTTPS, sans nouveau module
  natif. Envisager une OTA seulement après configuration et tests sur le
  runtime ciblé. Connexion native Google, notifications FCM et stockage
  sécurisé d’une session nécessitent une APK unique regroupant ces modules
  lorsqu’ils ne figurent pas dans l’APK installé. Ne pas les publier par OTA
  vers un environnement natif incompatible.

## Base de test et déploiement limité
La base par défaut du projet FramManager est en région `africa-south1`.
La configuration Expo du client REST est réservée à l'environnement
`preview`. Le projet reste sur Spark. `backup-only.rules` autorise
seulement les copies privées d'un utilisateur Firebase dont l'adresse
est vérifiée ; aucune collection d'entreprise ou de console ne s'ouvre.
Tester le même fichier avec la configuration `firebase.backup-only.json`
et les émulateurs. Ne pas déployer les règles générales à sa place.
Le workflow pilote vérifie la compatibilité de l'APK 1.0.6, la présence de
la configuration Preview et le refus générique d'une connexion inexistante
avant toute OTA. Aucun compte réel ou de démo n'est créé par ce workflow.
Confirmer le parcours avec l'appareil autorisé, puis tenter une restauration
sur un espace vide. Un résultat d'émulateur ne valide pas cette dernière
étape sur Android.
