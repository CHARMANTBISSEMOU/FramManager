# Worker de synthèse d’incidents (non raccordé)

Usage depuis une routine serveur autorisée, jamais depuis le navigateur :
`const worker = createWorker({analyze}) ; const result = await worker.run(summarize(events));`
Conserver l’instance pour toute la vie de la routine. Entrée fermée :
`{version:1,total,groups:[{event,surface,release,count}]}` du contrat
`diagnostics.cjs`, groupes uniques et chiffres vérifiés. La routine doit
fournir une fenêtre de collecte cohérente et empêcher le rejeu d’une ancienne
fenêtre. Le worker ne collecte, ne répare ni n’exécute aucune action.

Le port optionnel `analyze({version:1,signals}, {signal})` ne reçoit aucun texte
libre ou identifiant. Sa réponse fermée est
`{version:1,hypotheses:[{event,surface,release,code}]}` : codes autorisés
par événement dans `hypothesisCodes`; l’ordre est libre, mais les groupes
doivent avoir été demandés et être uniques. Toute réponse hors contrat est
rejetée entièrement. Les exports `events`, `surfaces`, `releases`
et `hypothesisCodes` facilitent le schéma de sortie structurée du port.
Rien n’autorise le port à faire des appels d’outils ou des écritures.

Seuil par événement de 3 à 8 occurrences, au plus huit signaux par appel,
un seul appel en vol, une minute minimale entre tentatives et quinze
minutes de déduplication par triplet. Délai de huit secondes par défaut,
annulable si l’adaptateur respecte le signal. Les budgets et tentatives sont
en RAM : ne pas considérer cela comme un quota distribué. Avant un usage
multi-processus ou live, ajouter un verrou / quota partagé côté serveur,
des fenêtres non rejouables, une autorisation et des règles de conservation.

Les observations reposent exclusivement sur les comptages. Les hypothèses
éventuelles sont rendues en français à partir d’un lexique fixe, séparées
de l’observation et toujours marquées non vérifiées. Sans adaptateur, s’il
échoue ou s’il répond hors contrat, seules les observations sont rendues.
Aucun secret, fournisseur, planificateur, endpoint ou envoi réel n’est ajouté.
