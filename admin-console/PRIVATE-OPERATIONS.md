# Assistance et journal privés
Le module ne crée aucune base, ne donne aucun rôle et ne configure aucun hébergeur. En l’absence d’adaptateur injecté il n’affiche pas l’assistance ; une requête directe n’ouvre jamais un accès de repli. Le navigateur appelle le serveur Node de la console HTTPS, jamais Firestore directement pour ces routes. Toutes les routes vérifient le cookie Firebase, le MFA récent, le claim global, l’habilitation active et son échéance. Les capacités de lecture, réponse, gestion du statut et audit sont distinctes.

| Méthode et chemin | Capacité | Réponse |
|---|---|---|
| GET /api/admin/tickets?status=open&limit=25&cursor=… | tickets | tickets et nextCursor |
| GET /api/admin/tickets/:id | tickets | ticket, messages et éventuel contexte autorisé |
| POST /api/admin/tickets/:id/replies | tickets + tickets.reply | message, 201 nouveau, 200 réessai idempotent |
| POST /api/admin/tickets/:id/status | tickets + tickets.manage | ticket mis à jour, 200 |
| GET /api/admin/audit/events?limit=25&cursor=… | audit | events et nextCursor |

Statuts acceptés : open, resolved ; filtre de liste all disponible. Écritures JSON : text ou status, et requestId. Aucun autre champ. Corps borné à 12 Kio, texte à 4 000 caractères ; origine HTTPS exacte obligatoire. Le serveur déduit adminUid de l’identité vérifiée et revérifie le droit après lecture du corps. Aucun secret ni identifiant de compte visible dans les retours HTTP. Le journal présenté retire les identifiants d’acteur et de ticket et ne reçoit jamais le texte des messages. Les champs du contexte technique se limitent aux codes connus : écran guide ou parametres, opération signalement, code non_classe et libellé de version validé.

Le stockage est injecté dans createFirebaseAdapter({auth,db,sessionOrigin,ticketStore,auditStore}). ticketStore fournit list, detail, reply, setStatus. auditStore fournit list. Dates internes : entiers epoch millisecondes. Curseurs opaques base64url bornés. Chaque réponse ou changement doit rapprocher requête et audit dans une transaction unique ; aucun événement ajouté lors d’un réessai idempotent ; aucune écriture si habilitation expirée ou scope supprimé. La page conserve la même référence lors d’un réessai depuis le même formulaire ouvert. L’adaptateur doit revérifier les droits et l’état métier au sein de la transaction pour limiter les courses entre changement et retrait du rôle. L’API ne tente pas de réécrire un résultat ambigu.

Tout est rendu comme du texte. Le retour de navigateur n’affiche plus de ticket avant la vérification de session ; naviguer ou se déconnecter masque les anciennes réponses, même si une requête antérieure se résout ensuite. Les tests exécutent le serveur HTTP local, un stockage fictif et une interface simulée ; ils ne remplacent pas les essais Firebase réels avec comptes et règles d’un environnement de test, et ne constituent pas un déploiement.
