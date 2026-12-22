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
