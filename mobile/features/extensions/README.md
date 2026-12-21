# Guide et raccourcis extensibles

Le module fournit une visite optionnelle sur les écrans principaux. Les contrôles indiqués par leur libellé sont mis en évidence via les composants UI communs. La visite n’appuie pas à la place de la personne ni ne crée de données. Elle conserve localement les écrans vus et l’option audio. Le moteur de lecture est [Expo Speech](https://docs.expo.dev/versions/latest/sdk/speech/) ; le texte reste utilisable même sans audio.

Pour ajouter un module, déclarez un identifiant stable, des actions et/ou une aide par écran, puis enregistrez sa déclaration dans la composition du registre. Ne changez pas les écrans métier pour ajouter une commande. Chaque action reçoit un contexte résolu depuis la route et l’état courants ; elle retourne une destination autorisée ou rien. Une destination est contrôlée une nouvelle fois au moment d’ouvrir la page. Les écrans et services métier conservent leurs propres vérifications.

Cette première couche accepte une commande écrite connue ou un raccourci choisi et demande d’ouvrir la destination proposée. Elle ne constitue pas encore un agent IA et n’écoute pas le microphone. Une future couche vocale ou IA devra uniquement proposer un identifiant d’action déclaré, sans accès direct à SQLite, aux clics ou aux routes arbitraires. Une action d’écriture doit être distincte, respecter les droits courants et présenter à l’utilisateur ce qui sera enregistré avant validation.

### Commandes du guide sur Android

« Dire une commande » écoute une seule phrase, uniquement après un appui.
Seuls « suivant », « étape suivante », « d’accord », « j’ai compris », « passer »
et « passer le guide » sont compris ; ils n’affectent que le guide à l’écran.
La reconnaissance exige Android 13 ou plus, une compilation incluant
`ExpoSpeechRecognition` (pas Expo Go) et la reconnaissance française locale.
Le module est épinglé : vérifier à chaque mise à niveau que le chemin
`requiresOnDeviceRecognition` appelle exclusivement
`SpeechRecognizer.createOnDeviceSpeechRecognizer` sur les versions autorisées.
La reconnaissance ne se replie pas sur le réseau et aucun enregistrement audio
n’est conservé. Sans permission ou service, les boutons restent utilisables.
À vérifier sur appareil : prise de son en mode avion, refus de permission,
changement d’écran pendant l’écoute, et commandes en français.

### Assistant de navigation

Les modules déclarent leurs routes dans le registre. `operations.cjs` enregistre
les parcours métier ; `assistant.cjs` prépare un aperçu, puis revérifie le compte,
le contexte et les autorisations à l’ouverture. L’assistant est disponible
uniquement sur les pages de consultation et d’entrée, jamais dans un formulaire
où il pourrait faire perdre une saisie. Il résout des expressions simples en
français et ne transmet ni requêtes ni données à un service externe. Il peut
ouvrir un formulaire, mais n’enregistre, ne supprime et ne partage rien. Les
actions restent sur leurs écrans d’origine.

### Contrat pour un futur agent

`agent-contract.cjs` expose un menu réduit (`start(...).payload`) :
version et identifiants/libellés statiques des actions actuellement accessibles,
sans données de ferme, noms, identifiants de compte ni saisies. Un adaptateur
peut uniquement proposer `{version: 1, actionId: "..."}`, jamais envoyer une
route, des paramètres, une écriture ou un appel d’outil. Garder le ticket
`start()` local ; `propose()` construit l’aperçu local et `confirm()`
revérifie le contexte et les droits après l’appui de la personne. Aucun
prestataire IA ou mode de transmission n’est intégré. L’écran Assistant
continue d’utiliser le texte et les raccourcis locaux.

Les nouveaux modules JS embarqués se déclarent dans le registre ; ils
ne chargent pas de code téléchargé à la volée. Ces adaptations JS sont
compatibles OTA seulement si la version du runtime reste identique et ne
change aucune dépendance native. Une nouvelle permission Android, une
modification du module vocal ou d’un plugin natif exige un nouvel APK.
