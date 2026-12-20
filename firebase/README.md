# Contrat de stockage Firebase (premier lot)

Aucun projet n'est sélectionné dans le dépôt. Ne pas déployer ces règles sur une base existante. Elles ne couvrent que le parcours de lecture et bloquent toutes les écritures clientes, invitations comprises. L'administration, la création, les modifications et les exports restent hors de ce lot.

- Annuaire : requête `publicOrganisations` filtrée par `published == true`. La projection publique contient uniquement nom, description et date d'inscription volontairement publics. Le service de confiance doit supprimer ou dépublier cette projection à la désactivation. Ne jamais y recopier les références de membre ou les chiffres.
- Entreprises : index `users/{uid}/myOrganisations` → lectures par ID de `organisations/{org}`.
- Fermes et bandes : sous-index `myFarms` puis `myBands` → lectures par ID des documents métier. L'index ne doit contenir que des références, jamais des noms ou des chiffres confidentiels. Le serveur retire les index à la révocation. Un index ancien n'accorde aucun droit sur les données.
- Chaque lecture privée exige adhésion active à l'entreprise, puis une autorisation explicite à la ferme et à la bande quand elle est nécessaire. Le rôle propriétaire ou administrateur n'est pas déduit d'un code d'invitation. Le service de confiance attribuera les droits.
- Sync future : écrire la saisie et la file locale dans une même transaction SQLite ; identifiant de mutation stable et révision de départ. Le serveur traite en transaction et renvoie un accusé déjà enregistré pour une mutation rejouée. Si un contenu incompatible a changé depuis la révision connue, garder les deux valeurs et afficher « Comparer les versions » ; ne jamais écraser silencieusement. L'écran OTA ne contrôle pas cette file et ne la réinitialise pas.
- Pharmacie et Magasin restent optionnels. Les écritures du cœur emportent le libellé, l'unité et le coût retenus au moment de la saisie ; les prix historiques ne sont pas relus dans un catalogue désactivé.

À vérifier dans l'émulateur avant activation : anonyme lit uniquement la projection publiée, membre d'une autre entreprise refusé, membre sans droit ferme refusé, droits révoqués immédiatement malgré un index ancien, aucun client ne peut rédiger ou s'attribuer un droit.
