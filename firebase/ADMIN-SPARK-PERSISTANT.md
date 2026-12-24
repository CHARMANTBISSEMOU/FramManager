# Super-administration Spark : connexion durable et suivi
La première connexion confirme les deux comptes vérifiés autorisés. Le reçu de
session Firestore reste lié à l'heure d'authentification signée, au nonce, à
l'époque d'habilitation et au deuxième compte. L'APK 1.0.7 possède déjà SecureStore.
Le jeton de renouvellement du premier compte est conservé dans un coffre distinct
de la sauvegarde ; ni mot de passe ni clé secondaire ne sont mémorisés. À chaque
reprise, l'identité, le projet, le reçu et l'habilitation distante sont vérifiés.
Le renouvellement ne demande pas le mot de passe. Quitter l'écran ou l'application
n'est pas une déconnexion. Déconnecter l'administration efface le coffre de
session et révoque le reçu si Firebase est joignable. Une nouvelle double
connexion remplace le reçu précédent. La révocation d'une habilitation ou d'un
jeton impose une nouvelle connexion. Les sessions de l'ancienne application
restent courtes et ne deviennent pas persistantes par simple mise à jour.

Fonctionnalités directes Spark :
- signalements, réponses, clôture et audit ;
- profils et compteurs déclarés par les comptes qui ont explicitement accepté
  le partage de leur profil et de leurs indicateurs ; graphique de jours-comptes
  observés, jamais un décompte certifié de tout Firebase Auth ;
- diagnostics techniques consentis, période configurable dans Firebase,
  revue manuelle bornée et PDF. Aucun signal transmis ne prouve que le système
  entier fonctionne ; flux partiels indiqués ;
- clés Gemini, Grok et Cerebras saisies par le propriétaire, stockées sur son
  appareil uniquement via SecureStore, liste de modèles interrogée auprès du
  fournisseur, choix et affectation pour la revue manuelle. Une question est
  envoyée seulement après action explicite ; les données jointes sont des
  compteurs anonymisés de codes techniques. Ne pas écrire de données
  identifiantes dans la question. Utiliser uniquement des quotas gratuits
  assurés chez le fournisseur. Aucune clé embarquée, aucun envoi automatique,
  aucun relais de secours payant.

Les sauvegardes d'autrui ne sont jamais accessibles. Les règles ne confèrent
aucun accès Firebase Auth administratif : liste exhaustive des comptes,
désactivation/révocation Auth, suppression distante, blocage d'une bande dans
un espace métier partagé et analyse automatique téléphone éteint nécessitent
un composant serveur autorisé. L'exécuteur prévu reste désactivé faute
d'identité de service. Ce lot n'active ni facturation ni FCM.

Les interfaces officielles de catalogues : Gemini Models
(https://ai.google.dev/api/models), xAI (https://api.x.ai/docs/), Cerebras
(https://inference-docs.cerebras.ai/api-reference/models/list-models).

Recette : tests unitaires, parcours JSX ouverture/arrière-plan/redémarrage,
Auth et Firestore local, contrôle de compatibilité OTA. Toujours tester avec
des comptes fictifs. Le modèle de règles public est désactivé par défaut et
doit être paramétré exclusivement dans la console du propriétaire, jamais
contenant les identités du propriétaire dans Git.
