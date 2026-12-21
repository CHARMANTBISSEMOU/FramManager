# Console distincte de super-administration (non déployée)

**État : socle testable, aucune donnée réelle connectée, aucune action administrative active.** Ce module ne change aucune règle Firebase. Le client n’obtient ni liste globale ni accès direct à Firestore. Les données locales et les rôles d’entreprise ne donnent jamais le rôle global. Sans configuration de l’URL, le bouton dans Paramètres est absent ; avec configuration, il ouvre le navigateur, sans transmettre les identifiants ni la session mobile. Une URL connue ou un bouton visible n’accordent aucun droit.

## Sept fonctions et périmètre
| Fonction | Données à fournir côté serveur | État |
|---|---|---|
| Activité et connexions | Sessions actives selon une fenêtre définie, connexions agrégées, déduplication par compte ; aucun « en ligne » déduit d’une simple installation | Non reliée |
| Entreprises fonctionnelles | Définir la mesure avant production : par exemple entreprise non archivée avec au moins une ferme active ; distinguer inscription et activité réelle | Non reliée |
| Utilisateurs | Totaux par statut et, dans un futur écran séparé, recherche minimale et actions explicitement habilitées | Non reliée, aucune suspension prévue dans ce premier lot |
| Versions | Versions publiées et versions réellement remontées par les appareils, à distinguer des installations estimées ; pas de contrôle distant de l’appareil | Non reliée |
| Réglages | Afficher valeurs appliquées, portée et date ; toute écriture future nécessite validation, confirmation et journal | Non reliée |
| Règles d’accès | États et changements des habilitations ; aucun éditeur brut de règles Firebase, aucun octroi de droits depuis le navigateur | Non reliée |
| Journal admin | Qui, quoi, quand, résultat ; filtrer et masquer les éléments privés ; rétention à fixer avant production | Non reliée |

## Raccordement avant activation
- Déployer ultérieurement la page statique sur une origine HTTPS dédiée ; raccorder le même hôte à `/api/admin/*`. Le serveur doit ajouter une CSP adaptée à ses scripts et styles locaux, notamment `frame-ancestors 'none'`, ainsi que HSTS et des sessions courtes sécurisées. Ne jamais mettre de clé ou de jeton dans le code mobile ou web.
- `verifySession(request)` est exclusivement serveur : fournisseur d’identité approuvé, validation du jeton/session (expiration, révocation, audience), vérification du second facteur. Il retourne `{uid,revoked:false,mfaVerified:true}` seulement après preuve valide. Le registre privé `findAdminGrant(uid)` est relu à chaque requête et n’est modifiable que par un canal d’administration séparé. Il retourne le même UID, un rôle explicite `super-admin`, `active:true`, les capacités et éventuellement une date d’expiration en millisecondes.
- N’injecter que des fonctions serveur donnant des projections minimales agrégées, au format `{rows:[{label:string,value:string|number}]}`. Prévoir ré-audit, tests d’autorisation et quotas avant toute gestion d’écritures. La console ne permet pas d’installer un logiciel, de surveiller un téléphone, ni d’accéder aux comptes hors application.
- Une fois l’origine et l’authentification vérifiées, renseigner `EXPO_PUBLIC_ADMIN_CONSOLE_URL` au moment du build (URL publique uniquement, sans paramètres ni fragment). Ne pas utiliser une URL de test en production.
- Exécuter `node --test admin-console/*.test.cjs`. Tester ensuite HTTPS, refus d’un compte standard, expulsion après révocation et affichage admin réel sur un environnement isolé explicitement autorisé.
