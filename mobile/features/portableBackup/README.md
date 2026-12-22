# Sauvegarde métier portable (Android)

Dans **Paramètres → Données → Export et import des données**, exporter ouvre le
sélecteur de dossier Android (Storage Access Framework déjà inclus dans
`expo-file-system`). Après confirmation, le fichier
`FramManager-<date>-<suffixe>.frammanager.json` est écrit dans le dossier
choisi et relu avant d'afficher la réussite. Aucun hébergement, droit stockage
global ni nouveau module natif. Le JSON UTF-8 est lisible dans un autre logiciel.
Le CRC détecte la corruption accidentelle, **ce n'est pas une signature** ni du
chiffrement. Le propriétaire garde le fichier privé et choisit sa destination.

Le fichier version 1 contient l'espace local et les données métier des
entreprises et magasins dont la personne est propriétaire : fermes, bandes,
rapports, brouillons, ventes, participants de bande, finances, stocks, tarifs,
liaisons locales internes et corbeille des bandes. L'export refuse un espace
possédant des données d'une entreprise ou d'un magasin externe plutôt que de
l'exporter silencieusement. La sauvegarde ne contient pas les autres comptes
membres, invitations, demandes, conversations, photos/PDF locaux, clés ou
jetons Firebase, accès en ligne et métadonnées de synchronisation. Les
références de fichiers locales sont neutralisées et les vieux envois sont
écartés. La publication dans un annuaire est désactivée, et les autorisations
à reconstruire ne sont **jamais** restaurées à partir du JSON. Les
participants d'une bande sont conservés car ce sont des données métier.
L'utilisateur doit conserver séparément les fichiers joints qu'il possède.

Sur un appareil **sans espace local**, ouvrir la même page et sélectionner un
dossier. Une liste explicite propose jusqu'à 100 fichiers JSON. Le document
doit être sélectionné, de taille connue (12 Mio maximum), conforme au format
et à la structure, avec contrôle d'intégrité. L'écran montre la date, les
comptes de ferme/bande et les exclusions avant confirmation. La restauration
est vérifiée de nouveau dans la transaction SQLite, sans écraser un appareil
déjà initialisé. Elle n'associe pas le fichier à un compte Firebase et
n'affiche jamais un état synchronisé. Utiliser exclusivement un fichier
provenant de son propre export ; la structure n'authentifie pas l'origine.
Les exports de gros volumes ou imports sur espace non vide sont refusés
explicitement. Pas de fusion ou suppression automatique.

Tests : `node --test mobile/features/portableBackup/model.test.cjs` couvre
la création de données métier, la lecture JSON, plusieurs fichiers invalides,
CRC, clés dangereuses, interdiction écrasement, SQLite réel après réouverture,
échec d'écriture et adaptateur SAF simulé. Le chemin natif réel (sélection du
dossier, permissions et lecture `content://` avec fournisseur Android)
reste à vérifier sur téléphone. Certains fournisseurs SAF ne renseignent pas
la taille ; on refuse l'import avant lecture dans ce cas.
