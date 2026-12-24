# Relais de revue Spark sans Google Cloud IAM (recette)
Le processus GitHub Actions s'authentifie via Firebase Authentication comme un
client distinct de l'application. Le propriétaire attribue **uniquement** les
droits Firestore du fragment `spark-relay.rules-fragment.txt` à cette identité
technique, via UID et adresse exacts dans la console privée du projet de
recette. Le modèle public est désactivé ; aucun identifiant ni mot de passe
privé n'est dans le code. Ce n'est pas un compte de service Google Cloud et il
ne reçoit pas de droits administratifs Authentication. Il ne peut ni lister
les profils, ni consulter les sauvegardes, ni modifier des signalements,
suspendre des utilisateurs, changer les droits ou écrire dans les flux
techniques. Le flux des utilisateurs non consentants est interdit.

Le worker lit l'intervalle de revue configuré (1 à 168 heures, 168 heures
par défaut), traite la prochaine fenêtre UTC clôturée sans chevauchement,
pagine les flux techniques consentis, limite la charge à 50 comptes et
3 000 événements par passage (au plus 300 par heure de fenêtre pour protéger le quota Spark), signale les limites atteintes. Il ne transmet
aucun UID/nom, ni message, ni donnée métier dans le rapport : uniquement trois
compteurs techniques. Il écrit le rapport et son historique atomiquement
avec précondition de version ; une reprise du job ne double pas le rapport.
Le mot de passe technique est exclusivement dans le secret du dépôt privé
`FRAM_SPARK_RECIPE_CREDENTIALS`. Le programme n'affiche que son reçu de
résultat agrégé, jamais les identifiants, réponses d'authentification ni
contenu brut. Le mode recette refuse le projet de production. Le mode production exige un drapeau d'approbation séparé, une identité dédiée et un secret distinct; le secret de recette ne peut pas être réutilisé.

Le déclenchement GitHub Actions de recette est manuel, et le mode production prévoit ensuite
une cadence horaire bornée si et seulement si le budget bloquant à 0 $ est
confirmé. Les heures choisies dans FramManager déterminent la fenêtre de revue,
pas une garantie de lancement à la minute près. Les pannes non transmises,
les appareils hors ligne et les utilisateurs ayant refusé le consentement
ne sont pas couverts. Une lecture vide ne certifie donc pas la bonne santé
de toute l'application.

L'affichage d'un dernier bilan planifié dans le mobile est prévu sous
`EXPO_PUBLIC_FRAMMANAGER_SPARK_RELAY=true` après raccordement réel de production.
La revue/PDF manuelle existante reste fonctionnelle sans ce drapeau.
L'IA distante et les notifications push restent indépendantes, non activées par
ce lot. Les clés IA sur l'appareil ne sont pas transférées automatiquement.

Tests : `node --test admin-console/spark-scheduled-review.test.cjs` et
`firebase/spark-scheduled-relay.emulator.cjs` via les émulateurs Auth/Firestore.
Tester sur recette : compte distinct, publication atomique et relecture,
103 événements sur plusieurs pages, exclusion des événements à la borne finale
et des comptes non consentants, refus de lecture des sauvegardes, révocation.
