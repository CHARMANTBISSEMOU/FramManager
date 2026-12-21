# File locale de diagnostics v1 (non raccordée)

Cette file conserve au plus 40 événements en RAM, jamais en SQLite, et sans
reprise au démarrage ni tâche de fond. Elle n’accepte que le triplet
`{event,surface,release}` et les catégories exactes du contrat
`admin-console/diagnostics.cjs`. Aucun texte libre, moment exact, identifiant
de compte, d’appareil ou d’entité, URL ou pile d’erreur dans la file.
Sans adaptateur injecté, aucun envoi n’est possible.

Intégration future :
1. Créer une instance pour la session authentifiée. Appeler
   `bind(uid, optIn)` depuis la source de vérité du compte et du
   consentement, y compris à chaque changement, déconnexion et révocation
   (`bind(null, false)`). Ne jamais déduire le consentement d’une case dans
   un autre compte, d’une préférence anonyme ou d’un échec réseau.
2. Les producteurs appellent `add(uid, classification)` avec une
   classification construite localement, pas un objet d’erreur brut.
3. Sur demande explicite, `prepare(uid)` donne un ticket éphémère
   et le nombre d’événements (12 au plus). Présenter une confirmation.
   Seulement après un geste explicite, `confirm(uid, ticket)`.
   Aucun envoi automatique à la reconnexion, aucun rejeu du ticket.
4. L’adaptateur reçoit `(rows, {expectedUid, signal})` : le lot exporté ne
   contient pas cet UID ; il sert localement à verrouiller l’identité.
   Vérifier l’identité authentifiée et le consentement courants juste avant
   l’appel réseau, respecter le signal d’abandon et retourner strictement
   `true` uniquement après réception autorisée. Le serveur futur devra
   vérifier le consentement et la portée indépendamment du client.

Changement de compte ou retrait du consentement : la file, l’aperçu et
l’envoi en cours sont invalidés. Une réponse tardive ne valide pas le lot
du nouveau compte. Un transport qui ignore l’annulation ne peut pas être
rappelé une fois l’envoi parti ; le serveur doit vérifier la révocation.
Un échec laisse les événements en RAM tant que le même compte consent,
mais exige une nouvelle confirmation. Rien n’est ajouté à l’application,
aux écrans, à Firebase ou au réseau par ce lot.

Vérification : `node --test mobile/features/diagnostics/*.test.cjs`.
