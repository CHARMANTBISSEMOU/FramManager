# Confirmation de sauvegarde (client mobile)
- Une écriture Firestore même réussie ne suffit plus. Relire les fragments
  de la révision, vérifier leur index, relire le repère stable, comparer le
  contenu exact transféré. Seule cette preuve donne un reçu local.
- Une réponse perdue peut être réconciliée par cette même lecture. Si la
  copie n'est pas confirmée, garder intégralement l'état local. Le contrôle
  manuel dans le compte peut réassocier une copie identique (aucun écrasement).
- Paramètres vérifie la copie en ligne à l'ouverture et au retour au premier
  plan, puis toutes les 4 minutes si l'écran reste visible. La preuve est en
  mémoire, jamais une prétendue preuve déduite d'un reçu SQLite. Une preuve
  dure au plus 5 minutes et dépend du compte et de la mutation locale.
- La copie en ligne conserve les données métier couvertes par le format
  existant. Photos, PDF locaux et pièces jointes restent exclus.
- Une vérification coûte une lecture du repère avant/après et une lecture
  par fragment (max 12). Aucun poll permanent en arrière-plan.
- Les diagnostics locaux sont limités à trois codes techniques en RAM,
  bornés à 40 et effacés lors d'un changement de session. Aucune transmission
  n'est branchée; la collecte cloud requiert un consentement et un adaptateur
  vérifié. Une panne réseau avant envoi n'est pas un incident confirmé.
- Ce contrôle ne garantit pas la disponibilité future de Firebase, et une
  modification distante entre deux vérifications n'est pas détectée avant
  la suivante. Pas de changement de règles Firebase ni du format de sauvegarde.

## Signalement technique optionnel (pilote)
Le drapeau `EXPO_PUBLIC_FRAMMANAGER_SYNC_DIAGNOSTICS=true` active l’option du compte sauvegarde. Aucune collecte distante par défaut. Le consentement de la session et son écriture confirmée côté Firebase sont nécessaires. La file de 40 événements est gardée en RAM pour cette session ; elle réessaie au retour actif et toutes les minutes si l’application est ouverte. Les événements ont un ID opaque stable et un horodatage serveur ; l’UID est seulement la partition Firestore. Une preuve retrouvée réinitialise le regroupement des erreurs successives. La déconnexion annule les envois futurs et efface la file. Le retrait stoppe immédiatement les envois locaux, même si la confirmation de désactivation distante ne peut pas être obtenue. Un envoi déjà effectué ne peut pas être rappelé. Les erreurs hors connexion avant tentative de sauvegarde ne sont pas envoyées.

Intégrer explicitement `firebase/sync-diagnostics.rules-fragment.txt` dans les règles de recette. Ne pas le publier séparément ni écraser les règles existantes. La collection group `syncDiagnosticEvents` est lisible par un service agrégateur de confiance, ou un super-administrateur authentifié TOTP récent avec habilitation `diagnostics`, query limit <=100. Jamais de lecture des sauvegardes d’autrui et jamais de transfert de contenus bruts à l’IA. La signalisation dans la console et les push nécessitent encore un consommateur fiable. Les périodes antérieures sans collecte ne signifient jamais zéro erreur. Consentement et queue sont de session ; une interruption de processus avant envoi peut faire perdre l’événement, pas les données métier. Aucun cloud live configuré.

### Divergence entre le téléphone et Firebase
La vérification affiche les différences par entreprise, ferme, bande, date de rapport/vente/brouillon, dépense et magasin, sans transmettre les différences au support. Le reçu local manquant est réassocié seulement si la copie distante complète relue correspond exactement au contenu métier (l'ordre des clés d'un objet JSON n'est pas une différence). Une absence confirmée est recréée sous précondition d'inexistence lors d'une sauvegarde manuelle. Si une autre révision contient des différences, le bouton « Sauvegarder cet appareil » exige de conserver et relire une archive JSON complète de l'ancienne copie dans un dossier choisi sur Android avant l'écriture. Annuler, échouer à écrire/lire, changer de compte, modifier les données ou changer la révision distante ne remplace pas la copie. L’écriture reste conditionnelle et la nouvelle sauvegarde est intégralement relue. L'archive est lisible sans mot de passe ; conserver en lieu privé. Elle est récupérable depuis « Récupérer une archive Firebase », sur un appareil vide connecté au même compte, sans reçu de synchronisation ni écriture distante. Le contrôle d'intégrité du fichier est une détection de corruption, pas une signature d'authenticité.
