# Connexion à la sauvegarde avec authentificateur
Le compte sauvegarde ne partage aucune session d'administration. Si le
serveur renvoie un défi MFA après mot de passe, l'application ne publie
aucun UID/session/jeton avant la finalisation TOTP. Seuls les authentificateurs
TOTP enrôlés sont sélectionnables, via un numéro sans identifiant de facteur.
Le défi vit en mémoire 5 min maximum, 5 essais invalides maximum ; la sortie
de l'écran, la déconnexion, une nouvelle connexion et un résultat tardif
invalident le défi. Aucune clé, QR ni code n'est enregistré. La réponse
finale est suivie d'une lecture du compte vérifié, avec le même email et le
même UID si fourni par le premier facteur. Les jetons restent uniquement en
mémoire et sont renouvelés par le flux securetoken habituel. SMS non pris
en charge. Les comptes à mot de passe restent inchangés.
Documentation : https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/accounts.mfaSignIn/finalize
et https://docs.cloud.google.com/identity-platform/docs/reference/rest/v1/accounts/signInWithPassword.
**Avant tout enrôlement du vrai compte**, activer et tester un UID fictif
dans un environnement Identity Platform isolé : sauvegarde d'une bande,
connexion fraîche TOTP sur Android, restauration sur espace local vide et
vérification de la révision. Les simulations REST ne prouvent pas un
enrôlement réel, le changement des règles ni la récupération sur téléphone.
