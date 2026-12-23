# FramManager — recette et stratégie de livraison

## Résultat attendu pour chaque bouton

Ne pas valider un bouton parce qu’un écran s’ouvre. Contrôler : qui le voit,
où il mène, comment Annuler/Retour ferment le parcours, ce qui est enregistré,
ce qui reste visible après réouverture et le comportement sans réseau.
Un test JS ne valide ni le rendu natif ni les permissions d’Android.

| Secteur | Parcours à vérifier jusqu’au résultat | Couverture actuelle |
|---|---|---|
| Accueil, Paramètres et Retour | Créer l’espace → enregistrer l’entreprise → fermer/réouvrir → retrouver la fiche ; taille du texte persistante ; Retour ouvre l’écran précédent sans effacer les champs enregistrés | Composants réels en simulation JS ; premier rendu et erreur du clavier couverts ; règle de 44 dp, à voir sur Android |
| Entreprise et accès | Créer, rejoindre par code, annuaire public sur option, invitation et rôle, accès ferme, retirer seulement l’accès voulu | Simulation création et destinations ; tests métier pour l’accès ; deux comptes/appareils non testés |
| Ferme et bande | Créer ferme et bande, contrôler l’effectif, paramètres, ouvrir les cinq rubriques, annuler l’archivage, retrouver les archives | Simulation création, destinations, annulation et persistance ; vérifier archive confirmée sur appareil |
| Magasin et tarifs | Catalogue vide → créer sans perdre le contexte ; achat quantité × prix ; créer formule, quantités par âge, total ; tarifer par date, choisir bande, confirmer, retrouver le code et le prix ; tester stock nul, bande non sélectionnée, erreur d’âge et changements historiques | Simulation de bout en bout achat et tarif sur une bande ; autres cas couverts par modèles ; tester rendu tablette et tableaux Android |
| Rapports et dépenses | Date/période → enregistrer jours saisis seulement ; chauffage → Suivant → revenir à la dépense ; créer un produit et le lier au brouillon dans la même transaction ; total et origine exacts | Câblage contrôlé et tests métier ; gestes calendrier, photo et clavier à vérifier |
| Pharmacie | Achat en vrac/conditionné → prix unitaire → rapport ; modifier produit, compter stock, prévision, export ; l’absence de stock ne bloque jamais | Tests métier et liens du formulaire ; permissions Android et partage à tester |
| Ventes | Période → jours → plusieurs lignes → enregistré ; dernière saisie incluse ; refus de dépassement atomique ; lecture seule sans bouton Enregistrer | Tests du modèle et de la persistance simulée ; saisie clavier et Retour matériel à tester |
| Résultat et PDF | Résultat global/individuel/ensemble ; responsable et nom de fichier ; annuler conserve le bilan ; télécharger ou partager vers une destination choisie | Tests du modèle et des gestionnaires injectés ; sélecteur Android, facture et feuille de partage à vérifier |
| Chat, alertes et liaisons | Ouvrir uniquement son entreprise ; PDF vers le bon chat avec confirmation ; PDG accepte/refuse ; badges sans fuite ; aucune attente de message distant actuellement | Chemins et droits locaux contrôlés ; pas encore de conversation ni de push entre deux téléphones |
| Agent IA et console créateur | L’agent propose une action et ne l’exécute qu’après validation et contrôle des droits. La console refuse un compte standard/révoqué, authentifie côté serveur et n’affiche que ses sections autorisées | Contrats et tests de contrôle ; aucun fournisseur IA ni données réelles dans la console |

### Lancer la recette JavaScript sans données réelles

`npm ci --prefix qa/ui-smoke` puis `npm test --prefix qa/ui-smoke`. Ce banc
clique les composants réels de l’application avec des primitives natives
simulées, en mémoire, et n’inclut pas le guide natif. Il couvre aussi le
callback de mise en page qui déclenchait la fermeture au démarrage.
Pour les règles métier : exécuter `node --test` sur les fichiers
`*.test.cjs` de `core`, `mobile`, `firebase` et `admin-console`.

### Recette Android à vrais gestes

Première étape : installation, lancement, ouverture de Paramètres et Retour.
Ensuite étendre le scénario par lots : créer une entreprise, une ferme et
une bande fictives, enregistrer un rapport, tarifer l’aliment, exporter un PDF,
désactiver le réseau, relancer et contrôler les données. Tester sur téléphone
et tablette et, pour la récupération OTA, avec les APK signés compatibles,
pas avec Expo Go. Aucun jeu fictif envoyé à la base d’exploitation.

## OTA ou APK ?

| Changement | Livraison à prévoir |
|---|---|
| En-tête plus court, raccourcis, navigation, corrections de formulaires, calculs, PDFs et textes de guide | OTA si le code n’ajoute aucune dépendance native et si l’empreinte correspond exactement à l’APK ciblé |
| Contrat de l’agent, navigation guidée et appel HTTPS à un service déjà autorisé | OTA si JavaScript seulement ; ne jamais intégrer de clé fournisseur dans l’application |
| Ouverture de la console web sécurisée depuis Paramètres | OTA pour le lien ; déploiement de la console et de son serveur HTTPS, identité et habilitations à tester séparément |
| Firebase e-mail/mot de passe et sauvegarde via HTTPS | Aucun module natif ajouté pour ces parcours ; recette Auth + Firestore locale passée. Déployer les règles et vérifier une restauration entre deux appareils avant activation. L’envoi automatique est facultatif et limité à une session Firebase ouverte |
| Google natif, configuration Android Firebase, notifications en arrière-plan, reconnaissance vocale native, permissions/plugins, icône ou nom du lanceur, changement Expo SDK | Nouvel APK signé ; pour push ajouter aussi le service qui envoie les notifications |
| App qui se ferme avant de télécharger le correctif OTA | APK de secours à installer par-dessus l’ancienne version, même identifiant et même signature ; jamais de désinstallation ni d’effacement pour ce test |

**Build à distinguer :** l’APK de secours 1.0.4 répare le démarrage mais
n’inclut pas ce lot de recette, Firebase natif, le guide vocal ou la console
active. La branche de travail peut contenir des extensions natives qui
doivent être exclues d’un lot OTA destiné à un APK plus ancien.
Vérifier l’empreinte native avant de publier ; ne pas changer le canal ou
forcer une empreinte pour faire accepter un paquet incompatible.

## Ordre conseillé

1. Étendre la recette Android et faire valider les parcours existants.
2. Raccorder la connexion Firebase en test et vérifier les droits, la
   synchronisation et les conflits avant un déploiement réel.
3. Brancher l’agent sur des capacités déclarées, d’abord navigation avec
   aperçu. Toute future écriture demande confirmation et contrôle des droits
   métier. Ne jamais lui donner accès aux réglages super-admin.
4. Activer la console distincte seulement avec authentification renforcée,
   habilitation créateur vérifiée côté serveur et journal. Afficher d’abord
   des indicateurs minimaux en lecture seule. La console gère les comptes,
   entreprises, règles et versions **dans FramManager**, pas les téléphones
   des personnes ni leurs données hors application.

**Vérification de l’APK 1.0.4** : Firebase Test Lab Robo a exploré 34 écrans et réalisé 111 actions sur Pixel 5 Android 11 ; verdict 1 réussite, aucun échec. Cela ne prouve ni la conservation des données de l’ancien téléphone ni le rendu de toutes les modifications ultérieures.

### Recette de reprise 1.0.6 — 23 décembre (sans données d'exploitation)
- Vérifier l'OTA de test Android : runtime `bb7c1f27fe3771175f3590ff3d9b854ca0a2e734`,
  ID servi `01a2a02b-8cf0-75f2-a3b0-bf6274bdf6a4`.
  Le manifeste n'est pas une preuve d'installation sur un téléphone.
- Le banc JSX simule le parcours de l'application, la sauvegarde de fichiers
  exportés et l'import sur un appareil vide ainsi que l'exclusion de la
  corbeille. Il ne simule pas la permission native d'accès aux fichiers.
- Sur deux appareils/profils Android **isolés** : créer une bande fictive,
  enregistrer un rapport et une vente, exporter JSON, importer dans le
  profil vide, relancer et rapprocher les valeurs (quantités, dépenses, ventes,
  prix par âge). Mettre une bande fictive en corbeille et vérifier son absence
  des totaux d'évolution puis tester sa restauration.
- La restauration cloud est un test différent : réaliser avec un compte
  synthétique dans un projet isolé ; vérifier la révision et les fragments,
  retrouver la bande sur le deuxième profil, puis vérifier refus d'une
  autre identité et conflits de modifications.
- Ne jamais effacer les données du compte réel, désinstaller l'APK actuel
  ni activer une seconde étape d'authentification sur le compte de sauvegarde
  avant d'avoir testé la reconnexion et la restauration d'un compte isolé.
- Le service distant de liaison est séparé de l'OTA : tests d'authentification,
  des transactions et des règles sur émulateur, puis habilitations, projection
  métier, transport et notifications réels avant de le déclarer opérationnel.
