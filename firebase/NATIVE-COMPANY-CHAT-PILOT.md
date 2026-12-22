# Chat d’entreprise partagé — pilote texte uniquement
Pas d'hébergement web ni SDK natif supplémentaire. L'accès HTTPS va directement
à Firestore. L'interface est désactivée par défaut
(`EXPO_PUBLIC_FRAMMANAGER_SHARED_CHAT=true` exclusivement dans une recette isolée).

Depuis Chat > Chats partagés, le compte Firebase doit être vérifié.
Les conversations SQLite et PDF locaux restent séparés : aucun transfert
automatique de l'historique, aucune déduction d'une adhésion distante.
Le premier pilote ne crée ni entreprise distante ni invitation.

Un opérateur de confiance doit valider explicitement les identités et leurs
autorisations avant de créer les enregistrements suivants (exemple fictif) :

- `organisations/farm`: `{active:true}` (préserver tous les autres champs légitimes).
- `organisations/farm/members/alice`: `{active:true,chatLabel:"Alice"}`, avec les vrais droits métier déjà établis ; pareil pour Bob.
- `organisations/farm/conversations/company`: `{scope:"organisation",nativeChatEnabled:true,nativeChatTitle:"Ferme de test"}`.
- `users/alice/chatRooms/farm`: `{active:true}`, ainsi que Bob. Ne mettre ni titre d'entreprise ni données privées dans cet index individuel : la vérification de l'adhésion et le titre sont obtenus séparément sur la conversation.

Ces documents ne peuvent pas être créés/modifiés par le client. Ne pas
créer de données à partir d'identités locales, de noms similaires ou de simples
codes d'entreprise. Les règles réévaluent, à chaque accès, l'adresse vérifiée,
la société active, l'adhésion active, la projection de liaison active et le fil
explicitement activé. Le client ne peut pas usurper le libellé d'auteur,
le UID, le timestamp ou ajouter des fichiers. Messages immuables de 1 à 2000
caractères : la transaction associe une preuve de débit par auteur et room,
un nouveau message toutes les cinq secondes au maximum.

Le mobile charge jusqu'à 20 liaisons, vérifie le fil autorisé, affiche les 40
derniers messages ; actualisation silencieuse toutes les 30 secondes sur le fil
au premier plan et bouton Actualiser. Le changement de session vide l'affichage,
et les réponses tardives d'une ancienne session sont écartées. Pas de service
temps réel garanti ni de notification push. La révocation interdit les prochains
accès mais ne fait pas disparaître des copies déjà vues/exportées.

Intégrer `native-company-chat.rules-fragment.txt` à la règle support pilote avant
le fallback final. Ne jamais déployer sur le projet de sauvegarde réel sans
validation distincte. Les tests `node --test mobile/features/companyChat/native-chat.test.cjs`
simulent le transport et l'idempotence. `firebase/native-company-chat.emulator.cjs`
exécute les ACL sur l'émulateur Firestore avec données/identités fictives.
L'ajout des PDF, du push et la recette entre deux vrais Android restent à faire.
