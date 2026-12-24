# Super-administration de support sans IAM ni serveur
Ce parcours additionnel fonctionne avec Firebase Authentication par e-mail et
mot de passe et Firestore Spark. Il n'active pas Identity Platform, une clé
FCM, un relais, ni une facturation. L'ancien parcours MFA/TOTP reste intact
dans les règles de recette. Ce n'est pas une MFA Firebase native : chaque
connexion est vérifiée par Firebase, et le serveur Firestore exige deux UID
distincts, deux adresses confirmées et une autorisation récente.

## Mise en service contrôlée
1. Vérifier que les règles de production sont exactement celles de
   `backup-only.rules`. Seulement dans ce cas, les étendre avec
   `support-pair-spark.rules` (aucun changement à backupVaults) ; si elles
   diffèrent, comparer et fusionner les règles au lieu de les écraser.
2. Activer le support et la page via la mise à jour Android 1.0.7 Preview.
   Le workflow vérifie l'empreinte native 5ffac4d... avant toute publication.
3. Depuis Paramètres → Super-administration · Signalements, l'action
   « Configurer le deuxième compte » crée ou vérifie un compte Firebase
   ordinaire séparé, sans fermer la session de sauvegarde. L'utilisateur
   choisit un mot de passe différent et une adresse qu'il est seul à contrôler,
   puis confirme le mail (vérifier les indésirables).
4. Le propriétaire Firebase identifie les deux UID et adresses vérifiées dans
   Authentication ; il vérifie la propriété des deux comptes. Dans la console
   Firestore uniquement, il crée `frammanagerAdminPairs/{uidPrincipal}` avec
   champs `primaryUid`, `primaryEmail`, `approverUid`, `approverEmail`
   (chaînes exactes), `active` (booléen), `epoch` (32 chiffres hex aléatoires)
   et `expiresAt` (timestamp). Les clients ne peuvent jamais écrire ce document.
   Aucune adresse/aucun UID de production ne doit être commité.
5. Tester réellement les deux connexions et la conversation support,
   en n'utilisant qu'un signalement fictif identifiable ; tester avec un compte
   tiers que la lecture est refusée. Pour retirer l'accès : passer active à false
   ou changer epoch. Retirer le rôle n'affecte pas les sauvegardes.
   Après 120 secondes sans deuxième validation, la demande expire ; la session
   ne peut pas être renouvelée avec le même auth_time et expire en moins de
   cinq minutes. Les secrets restent transitoires ; l'écran se verrouille
   quand l'application passe en arrière-plan.

## Périmètre réel
La boîte de signalements, la lecture, les réponses et la clôture atomiquement
auditée. Les autres utilisateurs ne lisent que leurs propres conversations.
Ni les deux comptes ni l'application ne peuvent s'attribuer le moindre droit.
Pas d'accès aux sauvegardes privées d'autrui, pas d'export de données métier,
pas de suppression de comptes, pas de commandes IA ou de lecture de logs.
Le relais, FCM, analyses automatiques et projections globales exigent encore
leur exécuteur de confiance ; les afficher comme actifs serait trompeur.

Recette locale : deux comptes authentifiés sur Auth et Firestore émulés,
refus avant confirmation, compte tiers refusé, réponses, clôture auditée,
révocation, refus d'accès aux sauvegardes et fonctions IA. Test JS simulé
de l'écran, non-régression de la connexion persistante et restauration
privée sur les règles minimales Spark. Aucune donnée de production dans les tests.

## Si la console refuse la création du document d'habilitation
Le propriétaire peut utiliser `support-pair-spark-pinned.template.rules` en
le laissant fermé par défaut. Remplacer les quatre marqueurs d'UID et
d'e-mail par les identités exactes, contrôlées et vérifiées, uniquement dans
la console privée, puis remplacer `return false && uid` par
`return true && uid`. Ne jamais enregistrer cette version personnalisée
dans le dépôt public. La date de fin est déclarée côté serveur. Un document
d'habilitation existant (y compris désactivé) a toujours priorité sur ce
choix de secours. Pour le révoquer, désactiver l'épinglage dans les règles
ou créer un document d'habilitation inactif. L'écran de connexion demande
alors explicitement les deux adresses ; le serveur contrôle les deux UID
et adresses confirmées indépendamment du client. Aucun compte n'obtient
de droits avant la deuxième connexion vérifiée. Aucun changement dans
les règles backupVaults ou les droits des autres modules.
