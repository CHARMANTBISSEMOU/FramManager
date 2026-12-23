# Recette fonctionnelle de l’assistant avicole

Code applicatif contrôlé à `ca32410`, script d’intégration à `7dac7fc`. Données fictives. « Testé » désigne le périmètre exact de la troisième colonne. « Partiel » distingue les fonctions utilisables de leurs limites. « Externe » indique une validation, une infrastructure ou des essais réels absents. Aucun feu vert de production.

| Fonction | État | Preuve et limite |
|---|---|---|
| Entrées Ferme et Pharmacie | Testé | App.js dans qa/ui-smoke/walkthrough.cjs et écrans montés dans screens.smoke.cjs |
| Accès utilisateur, entreprise, ferme, bande et corbeille | Testé | engine.test, dossiers.test et parcours corbeille. Les droits économiques et cliniques sont distincts |
| Discussion française, reprise et sélection de bande | Testé | screens.smoke ouvre et retrouve le fil de la bande sans le montrer dans le fil du projet |
| Recherche locale et relances | Partiel | knowledge et dialogue classent les résumés selon les termes et le contexte récent. Pas de compréhension générale hors ligne |
| Questions libres distantes | Partiel | Client JSX vers HTTP local, explication originale, hypothèse distincte, relance, reformulation, refus hors corpus et reprise. Aucune mesure de qualité sur modèle réel. Le service ne génère pas de texte clinique libre |
| Données propres à la ferme | Testé | Contexte et calculs locaux. Le serveur n’interroge aucune sauvegarde. Test de non-transmission des montants dans poultry.test |
| Authentification et droits du service | Partiel | Jeton, périmètre, quotas, contrôle après réponse, refus autre entreprise, ferme et bande dans le serveur simulé. Habilitations réelles et règles finales à vérifier |
| Gemini, Grok et Cerebras | Partiel | Trois requêtes via providerTransport et réponses simulées. Coffre et permissions réels non exercés |
| Absence de clé, panne, délai, annulation et reprise | Testé | poultry.test et screens.smoke. Repli local sur réponse non étayée |
| Calculs demandés par le modèle | Partiel | Analyse locale de prix, marge et liquidité. Cas +10 % aliment donnant 614 500 FCFA. Variation explicite signée requise |
| Reprise du devis directement dans la conversation | Testé | interview.test et screens.smoke. Changement de scénario, budget, places, phases, confirmation et réouverture sur la réponse manquante. Seul le dossier local est écrit |
| Projet guidé, choix et questions facultatives | Partiel | Guide et screens.smoke. Souche, couvoir, bâtiment, ambiance, énergie, appareil, prévention, marché. Les tableaux complexes restent en saisie structurée |
| Effectif selon budget, bâtiment et débouché | Testé | sizing.test et parcours Ferme. Plafond simultané en places et kg/m², réserve, sacs entiers et variantes. Limite de densité à fournir par un professionnel |
| Charges fixes et variables, matériel et amortissement | Testé | sizing.test et project.test distinguent décaissements et consommation. Chauffage et santé ajoutés sur choix explicite |
| Chauffage et équipement | Partiel | Consommation et prix, énergie et appareil séparés. Pas de dimensionnement thermique ni de recommandation d’installation |
| Formules A/B/C manuelles et Magasin | Testé | formula.test et App.js. Belgo J1–15 à 7 500 et finition à 7 125 FCFA par sac, code et date, aucune écriture de stock |
| Ingrédients, conditionnements, achats et stock initial | Testé | Besoins cumulés, conversion kg et sacs, coût consommé et reliquat. Stock d’aliment fini manuel par phase. Aucune réservation |
| Besoins par âge et qualité nutritionnelle | Partiel | Grammes par phase renseignés par l’éleveur. Pas de courbe de souche certifiée ni d’optimisation de ration |
| Ventes par lots et crédit | Testé | project.test, prix par tête et kg, dates, acomptes, échéances et contrôles de poids |
| Trésorerie, annulation et arrondis | Testé | A donne 305 000 FCFA de déficit et B garde 47 500 FCFA. Tableau du README, tests financiers et HTML exporté. Soldes de fin de journée |
| Classement selon marge et financement | Testé | project.test, aucune sélection automatique si scénarios trop incomplets. Hypothèses constantes, aucun lien causal |
| Saisonnalité locale | Partiel | period, tests de couverture. Prix médian, bornes observées et volume médian dès trois bandes sur deux années. Ni intervalle prédictif calibré ni modèle de fêtes mobiles |
| Indicateurs et graphiques | Partiel | Mesures et bilan par bande, barres de ferme sur mortalité, kg, ventes, prix moyen, durée, marge et recettes. Recherche textuelle par tags et arrivée. Pas de tableau multi-fermes ni de filtres croisés indépendants |
| Pesées, GMQ, uniformité, CV, IC, IEP, eau et densité | Testé | measures.test, séries par date, correction avec historique, comparabilité conditionnelle, poids manquant. Pas d’IEP si ventes multiples |
| Transferts, réformes et disparus | Partiel | Rapprochement indépendant des ventes datées et sorties déclarées, refus des incohérences pour les ratios concernés. Aucun ajustement du registre métier |
| Capital, dépenses, produits, températures et notes | Partiel | Bilan avec données existantes et observations complémentaires. Température et humidité historisées aux pesées, aucun capteur ni série journalière autonome |
| Prévision figée, réalisé et conseils | Partiel | measures.test, quatre écarts sur bande soldée, pistes de contrôle et export. Un objectif figé par dossier, aucune attribution causale |
| Catégorie pharmacie libre ou absente | Testé | profile.test et intégration c68f574. Limite partagée de 90 caractères, refus au-delà, aucun raccourcissement silencieux |
| Composition, posologie, usage, retrait, source | Testé | Versionnement de déclarations facultatives à l’édition sans réécriture des prix. Posologie exclue de la réponse clinique |
| Achats kg/g/L/ml, prix manquant puis valorisation et chauffage total | Testé en combinaison | Régression de la copie c68f574. Ces changements du chantier mobile ne sont pas intégrés à la branche de l’assistant |
| Recherche de produit et disponibilité | Partiel | Recherche par nom, présentation de famille, stock, prix et péremption. Pas de registre de notices certifiées ou de comparaison de substitutions |
| Consultation et alerte hors ligne | Testé | advice.test et screens.smoke, dernière bande, pesées autorisées, événements et produits, questions successives, signes, urgence, reprise et suivi |
| Orientation préclinique | Partiel | Ambiance, alimentation et maladie à examiner, évolution et baisse de consommation contextualisées. Seuil prudent non validé, pas de diagnostic différentiel clinique certifié |
| Photos | Partiel | Sélection et retrait simulés, affichage temporaire. Aucune conservation dans le dossier, analyse d’image ou pièce jointe PDF |
| Calendrier, contrôle des dates et manque à acheter | Partiel | advice.test et supply. Échéance sur accord déclaré, prix et stock instantanés, péremption. Pas de vérification de signature ni de réservation cumulée |
| Notice vérifiée, protocole authentifié, examen vétérinaire | Externe | Revue professionnelle camerounaise et mécanisme de certification encore requis. Les saisies restent déclaratives |
| Base de références | Partiel | Quatorze fiches originales, édition, URL, thème, révision, validation structurelle, conflits explicitement signalés et abstention. Pas de contrôle automatique de vérité ou de mise à jour en ligne |
| Corpus consenti | Partiel | SQLite sur fichier temporaire, HMAC, reçus et journal chaîné, accord et retrait par HTTP avec réouvertures, refus des observations antérieures ou non approuvées, déduplication et exclusion de la corbeille déclarée. Tests synthétiques uniquement |
| Agrégats de comparaison | Partiel | Dix entreprises fictives minimum, médianes trimestrielles, gel puis suppression au retrait. Pas d’accès brut mobile ni de restitution collective en production |
| Collecte et apprentissage réels | Externe | Désactivés. Gouvernance, sécurité durable, validation juridique et consentements réels absents. Aucun entraînement de modèle |
| SQLite, migration et reprise | Testé | dossiers.test, écriture échouée, reprise, suppression ciblée, changement de compte, réouverture et droits |
| Export et restauration JSON, sauvegarde privée | Testé | Consentement par dossier et compte, export portable en espace vierge, transport cloud fictif. Les fichiers exportés doivent être protégés |
| Réinitialisation globale | Testé en combinaison | Copie détachée avec reset mobile, reprise à froid et refus de mauvais compte. Aucun effacement réel |
| PDF devis, suivi et bilan | Partiel | Génération HTML et partage simulés pour devis et suivi. Bilan testé au niveau des lignes. Contrôle du droit d’export. Impression, pagination et partage natifs à tester |
| Téléphone et tablette | Partiel | App.js avec dimensions simulées 360 × 720 et 900 × 1 200. Aucun contrôle visuel physique, tactile ou clavier réel |
| Compilation Android | Testé | Export Expo hors ligne du bundle Hermes de la branche. Aucun APK, Gradle, OTA ou test iOS |
| Hébergement et recette terrain | Externe | Vérifier le pilote sur appareils, les droits, les sources et les résultats avec des professionnels avant autorisation |

## Résultats reproductibles

- Branche dédiée, 207 tests mobiles et 78 tests de console réussis.
- Combinaison détachée, 217 tests mobiles réussis. Ce total inclut les tests de la branche.
- Dans les deux copies, screens.smoke, les cinq parcours walkthrough et la seconde exécution du parcours principal en dimensions tablette ont réussi.
- Les commandes et exemples sont dans [README](README.md). Les dépendances du pilote sont dans [ACTIVATION](ACTIVATION.md).

## Recette PDF complémentaire du 23 décembre

Le devis utilise désormais des tableaux A4 séparant la comparaison, les quantités et prix, les achats par âge, les charges, les ventes et les échéances de trésorerie. Le logo FramManager est embarqué. La ferme, l'entreprise, éventuellement la bande et le responsable de l'export sont issus du périmètre autorisé ; les marges positives/négatives sont colorées. Les hypothèses et références sont conservées, les champs inconnus ne valent pas zéro. Les rapports vétérinaires et de bilan partagent le cadre graphique, sans changer les règles d'accès.

Recette indépendante : deux scénarios de 1 000 sujets, A = charges 2 405 000 FCFA / recettes 3 135 000 / marge 730 000 / besoin 305 000 ; B = charges 2 352 500 / recettes 3 069 000 / marge 716 500 / solde minimal 47 500 avec acompte avant démarrage. Les deux nouvelles assertions du moteur PDF, le parcours d'écran JSX de la Ferme et de la Pharmacie et le parcours principal réussissent. Exemple HTML converti en PDF A4 avec WeasyPrint ; quatre pages lues et contrôlées par extraction de texte et image. Ce rendu externe valide le contenu et une pagination A4, **pas** l'impression native Expo sur Android.

209 tests mobiles, 75 tests CJS serveur (les tests MJS séparés ne sont pas inclus dans ce nombre), tous réussis. Reste à tester l'intégration avec le dernier Magasin, la génération native, les fournisseurs IA réels et les autres étapes de mise en service.

### Raccordement avec le Magasin du 23 décembre

Recette locale sur la branche mobile-v2 au commit `f6b5a49` (OTA du Magasin 00 h 52). Les tarifs historiques sans composition, y compris les anciens prix de bande repris au Magasin, peuvent servir au devis par âge sans inventer les ingrédients. Calcul par sacs pour ces tarifs ; achats d'ingrédients indisponibles si la composition manque. La source et la date sont conservées. L'intégration locale conserve les champs de rectification des achats vétérinaires, le fond bleu des rapports et la synthèse par âge. 228 tests mobiles combinés et les parcours JSX Ferme/Pharmacie et App.js téléphone/tablette réussis. La combinaison reste une copie de recette, non publiée. Script : `bash mobile/features/assistant/integration-current.sh` depuis une copie contenant les deux commits.

### Export nommé (23 décembre, contrôle nocturne)
Chaque PDF porte désormais le nom de la bande (ou de la ferme pour un devis général), le type du document et le mois/année. Les séparateurs de chemin, contrôles invisibles et longueurs de nom sont traités. Un dossier cache distinct évite les collisions de génération, le bouton est bloqué pendant le traitement, et les droits de partage sont revérifiés après l'impression et après la copie. Les tests unitaires couvrent la révocation pendant les deux opérations ; le parcours Ferme/Pharmacie contrôle le nom du fichier réellement remis au partage simulé. Pas de partage réel ni de données de production.

### Contrôle nocturne 03 h 14
- Le dialogue conserve une réponse documentaire locale en cas de panne. Réessayer améliore cette réponse sur place, sans dupliquer le message ni écraser un autre brouillon. Le bouton de reprise revient après fermeture et réouverture du dossier. Deux échecs successifs et une reprise réussie sont vérifiés avec le parcours réel JSX et le service HTTP simulé.
- 306 tests de code hors émulateurs, 230 tests mobiles dans la combinaison avec f6b5a49, parcours téléphone et tablette réussis.
- Export Expo Android/Hermes de la combinaison avec les corrections de reprise : 884 modules, bytecode 3 171 680 octets (SHA256 85bf9fb5cc1157c082480b8077fd4417fee7dc417c5fe24f1440d7de75b39e89), six fichiers audio. Aucune publication ni installation physique.
- Firestore local : huit réservations concurrentes pour trois autorisées, persistance, jour suivant et refus de lire/modifier/supprimer le compteur et les autorisations depuis un client anonyme, ordinaire ou administrateur simulé. La production et le fournisseur IA réel restent désactivés.

## Contrôle complémentaire du devis A/B/C sur 4dad640

Depuis la racine avec Node 24, Python Playwright, Chromium système Linux et Poppler installés, exécuter uniquement avec les fixtures du dépôt.

```bash
npm ci --prefix qa/ui-smoke --ignore-scripts
FRAM_QA_HTML=/tmp/devis.html NODE_PATH="$PWD/qa/ui-smoke/node_modules" node mobile/features/assistant/screens.smoke.cjs
python3 qa/ui-smoke/check-study-pdf.py /tmp/devis.html /tmp/devis.pdf
pdftoppm -scale-to 1100 -png /tmp/devis.pdf /tmp/devis
```

Parcours JSX depuis Ferme, enregistrement, réouverture, choix A/B/C, question hors ligne avec référence FAO, partage simulé puis contrôle de la catégorie Vitamines dans Pharmacie. Le budget prévention est saisi séparément et ne déclenche aucune administration. Chaque projet alternatif repart des mêmes 120 kg de maïs et 40 kg de son. Le calcul suppose un achat groupé avant démarrage, sans réservation. Les tarifs fictifs passent de 15 000 à 14 500 FCFA par équivalent de 50 kg à J16.

| Projet | Sujets | Consommé FCFA | Achats FCFA | Son restant kg | Marge FCFA | Solde final FCFA |
|---|---:|---:|---:|---:|---:|---:|
| A | 1 000 | 963 000 | 922 000 | 20 | 1 047 000 | 3 383 000 |
| B | 1 000 | 1 022 000 | 976 000 | 0 | 1 015 000 | 3 356 000 |
| C | 900 | 840 600 | 797 600 | 12 | 899 200 | 3 237 200 |

Le script recalcule les résultats indépendamment et contrôle le texte du PDF Chromium, dont les deux versements de B. Six pages A4 relues. Le test formula.test.cjs traite séparément 310 kg sans composition, soit 6,2 équivalents et 7, 5 ou 0 sacs à acheter avec 0, 2 ou 7 sacs en stock. Sans inventaire, l’achat net reste inconnu.

Contrôles réussis sur la branche dédiée (213 tests mobiles, 81 serveur, parcours JSX), puis via integration-current.sh sur copie locale avec f6b5a49 (231 tests mobiles, parcours JSX, export Expo Android Hermes hors ligne). Aucun test sur appareil physique, impression native ou fournisseur distant. La validation vétérinaire reste nécessaire.

### Recette indépendante, contrôle 05 h 14
Le commit de Codex fd6cf7c est repris avec la combinaison de test f6b5a49. Les trois scénarios sont rejoués depuis le vrai JSX simulé, et les douze montants (achats, charges alimentaires, marges et soldes finaux) correspondent aux résultats indépendants. Un tarif historique incomplet est ajouté volontairement à la fixture : le devis indique ce tarif non exploitable, laisse sélectionner un tarif valide ou saisir manuellement, sans toucher aux données du Magasin. Le statut financier ne garantit plus la complétude technique. Pagination légèrement resserrée sans réduire la police ; le PDF A4 fictif, avec avertissement de démonstration, rendu par WeasyPrint comporte six pages lisibles, aucune page orpheline. 232 tests mobiles combinés et 308 tests CJS hors émulateur, tests JSX réussis. L'impression native Android et le fournisseur IA réel restent non vérifiés.

## Du bilan au projet • 387b207 sur la base 861ac70

Cas contrôlé dans le composant Ferme monté avec React et stockage SQLite en mémoire. La bande fictive de 41 jours a reçu 100 poussins et vendu 96 sujets pour 288 000 FCFA. Ses 192 kg vendus donnent 1 500 FCFA de recettes et 500 FCFA de marge par kg. Les 192 000 FCFA de charges incluent déjà 1 000 FCFA de vitamines. Les 4 % de mortalité enregistrée sont distingués de la part non vendue dans le devis.

Après saisie et réouverture, le passage A/B/C donne 1 650, 1 700 et 1 600 FCFA de recettes prévisionnelles par kg. À durée identique et consommation constante par poussin reçu, 320 kg pour 100 donnent un repère de 3 200 kg pour A/B ou 2 880 kg pour C. Cette extrapolation conditionnelle ne remplace pas une ration et ne contrôle pas automatiquement la comparabilité des souches. Une durée différente ou une série incomplète de morts ou d’aliment suspend cette extrapolation.

Pour C, la marge totale augmente de 803 200 FCFA. Le calcul indépendant donne +768 000 FCFA de volume à marge unitaire historique constante, +172 800 FCFA de recettes unitaires et −137 600 FCFA de charges unitaires sur les 864 ventes prévues. Cette décomposition ne démontre aucune causalité. Les achats manuels peuvent inclure un stock restant à rapprocher.

Rejouer depuis la racine après installation des dépendances de qa/ui-smoke.

```sh
node --test mobile/features/assistant/learning.test.cjs
NODE_PATH="$PWD/qa/ui-smoke/node_modules" node mobile/features/assistant/screens.smoke.cjs
bash mobile/features/assistant/integration-current.sh
```

Résultats de cette passe sur données fictives uniquement. 218 tests mobiles, 81 serveur, 236 mobiles sur la copie combinée f6b5a49, parcours simulés téléphone et tablette réussis. Le test couvre aussi les droits distincts du stock, la collision des identifiants entre fermes, une vente absente, les mouvements incomplets et un prix manquant. Le PDF reste inchangé. Pas de nouveau rendu natif, d’essai physique ou d’appel fournisseur.

### Recette de compatibilité du 23 décembre, après simplification des fermes
Combinaison locale de 8682dd5 et b29b94c, sans publier de version mobile : conserver les formulaires et tarifs récents, l'agrégation vétérinaire et le bouton paramètres à droite. Les cinq conflits connus sont résolus au profit des parcours courants, en réintroduisant uniquement les champs facultatifs de la fiche vétérinaire et les entrées de l'assistant. 334 tests CJS, scénarios JSX de l'assistant, téléphone et tablette, corbeille simulée. Le test de sauvegarde des dossiers vérifie aussi que l'UID effectivement authentifié sert à sélectionner les dossiers expressément liés même si l'appelant ne fournit pas d'UID attendu. Le service distant reste désactivé ; aucun fournisseur réel, aucune base de production ni activation vétérinaire.
