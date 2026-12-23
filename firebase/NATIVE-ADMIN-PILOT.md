# Pilote natif privé du support
Sans serveur web à héberger, l'écran Paramètres > Super-administration · Signalements accède directement au service Firestore officiel en HTTPS. Il est désactivé par défaut (EXPO_PUBLIC_FRAMMANAGER_NATIVE_ADMIN=true uniquement pour recette isolée).
- L'accès exige une adresse vérifiée, un deuxième facteur TOTP signé par Firebase, la revendication frammanagerGlobalAdmin, et une habilitation serveur active `frammanagerAdminGrants/{uid}` non expirée avec `tickets` (et `tickets.reply` pour écrire).
- Le pilote ne crée ni habilitation ni authentificateur. Tester sur un UID fictif distinct avant toute activation réelle. Ne pas enrôler le compte de sauvegarde actuel. L'authentification admin est séparée, en mémoire, sans persistance du mot de passe, code ou jeton. Elle est fermée lorsque l'écran est quitté ou l'app mise en arrière-plan. La règle vérifie à chaque requête une authentification datant de moins de 5 minutes.
- L'écran lit les 40 derniers signalements et, dans une conversation, les 40 derniers messages. Actualisation périodique de 30 secondes uniquement au premier plan (pas WebSocket ni garantie de livraison en temps réel). Les réponses sont privées et écrites atomiquement avec une entrée d'audit. Ce pilote ne transmet aucune notification push, ne modifie pas les sauvegardes et ne remplace pas encore toutes les fonctions de la console. La synchronisation client des signalements peut toujours être actualisée manuellement.
- Aucun SDK natif ajouté. La disponibilité réelle dépend de la configuration Identity Platform/Firebase MFA, de la publication volontaire des règles de recette et de tests Android isolés. L'activation réelle n'est pas implicite ; un test de transport simulé ne prouve pas la réussite de MFA sur un vrai appareil.
- `node --test mobile/features/support/admin-native.test.cjs` : tests de transport simulé. `firebase/native-admin.emulator.cjs` : test ACL Firestore local avec identités fictives et claims simulés via @firebase/rules-unit-testing et firebase (dépendances de test uniquement, pas dans le bundle mobile). Ne jamais exécuter sur une base de production.

## Revue native réglable
Le menu « Paramètres et revue des incidents » apparaît avec le droit `reviews`.
Le droit supplémentaire `reviews.write` permet uniquement de déposer une demande
privée de fréquence entre 1 et 168 heures. La demande est datée par Firestore et
n'expose jamais le curseur. L'exécuteur de confiance vérifie l'habilitation actuelle
dans la transaction, applique la demande au réglage canonique sans avancer le
curseur, la consomme et actualise la projection. Son démarrage autorisé initialise
le réglage à 168 h (une semaine) s'il n'existe pas déjà. La fréquence n'est pas
considérée appliquée tant que la projection ne le confirme pas.

Le dernier rapport affiché est une projection agrégée certifiée ; aucune ligne
de log brute ni identité privée. L'export PDF local utilise les modules Expo
déjà présents. Une couverture incomplète reste explicitement incomplète.
Le bouton ne lance aucune IA. L'absence de service actif signifie demande en
attente, pas revue effectuée. Cette interface actualise silencieusement les
informations au premier plan, sans constituer une notification push.

## Profils, entreprises et bandes
L'interface native peut lire uniquement les documents exacts `frammanagerAdminControlProjections/{directory,usage,bands}`, avec respectivement `control.directory`, `control.usage`, `control.bands` en plus du grant vivant, MFA et scope tickets existants. Pas de list Firestore, écriture, actions compte/bande, données métier privées ni sauvegardes. Le producteur certifié reste à raccorder. Les listes max 500 sont affichées par tranches de 50; aucun chiffre si source absente/non certifiée, zéro uniquement lorsque la liste certifiée est vide. Les diagrammes utilisent des comptes-jours actifs / éligibles sur période UTC, fin exclue, groupes 1/7/30/365 jours (pas mois calendaires), max 366 jours. Jour manquant ou aucun compte éligible = taux non disponible. L'API native relit chaque document sous contrôle des règles et efface les vues au verrouillage et à la perte de session; aucune nouvelle dépendance native.

## Clés IA depuis la même session native (préparation du service)
Le bouton « Clés IA » apparaît seulement si l'origine HTTPS de l'API est configurée et le grant vivant contient `ai.keys`. Les mutations exigent `ai.keys.write`, adresse confirmée, jeton Firebase TOTP de moins de cinq minutes, revendication globale et vérification du grant à chaque appel. Le chemin `/v1/admin-native/ai/keys` est séparé du cookie de la console Web. Il n'accepte ni cookie ni Origin, ne renvoie pas de secret et n'est pas accessible sans `FRAM_ADMIN_NATIVE_AI=on` et service IA configuré. La clé est saisie avec masquage, effacée à l'envoi, jamais enregistrée sur l'appareil. Les listes n'exposent que les libellés, fournisseurs, modèles et états autorisés. Le test récupère le catalogue sans inférence ; les modèles sont sélectionnés depuis le catalogue. Une clé active peut être affectée séparément à la revue des incidents ou à l'assistant avicole. La désactivation ne choisit jamais silencieusement une autre clé. En cas de suppression, les affectations sont retirées par transaction. La session native se ferme après quatre minutes ou dès le passage en arrière-plan.
Le service reste à déployer ; ne publier l'origine dans Expo qu'après tests HTTPS et MFA sur un **compte de test distinct**, non associé à une sauvegarde. Aucun nouveau SDK natif pour cette partie.

## Analyse des incidents sur l'intervalle
Le lanceur de revue accepte `FRAM_ADMIN_AI_PERIODIC_REVIEW=on`, séparé du drapeau de collecte. Il appelle uniquement la clé marquée pour les incidents, après couverture complète de la fenêtre. Le délai de 168 h ou le nombre configuré dans l'administration demeure maître ; pas d'inférence à chaque ouverture de l'application. Les agrégats validés (types techniques, version, nombre, surface) sont filtrés ; aucune identité, sauvegarde, message utilisateur ni journal libre ne part chez un fournisseur. Les huit signaux franchissant les seuils les plus élevés sont classés ; cela n'est pas une lecture sémantique de tous les journaux ni un diagnostic de tous les appareils. Le compteur transactionnel masque les doublons et limite les tentatives. Un reçu fournisseur incertain n'est pas relancé automatiquement. Les hypothèses codées sont visibles et exportables dans le rapport de la même période. « Aucun signal atteignant le seuil » ne signifie pas qu’aucun bug n'existe. Le chat IA libre, le dispatch push et le planificateur distant actif restent des étapes séparées.
