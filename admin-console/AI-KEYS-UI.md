# Clés IA dans la console de super-administration

La rubrique est un écran Web séparé du mobile. Elle n’apparaît que si la session vérifiée annonce la capacité `ai.keys`. Le formulaire et les actions nécessitent aussi `ai.keys.write` ; le serveur reste responsable de revérifier le MFA récent, les habilitations et l’origine autorisée. En cas de refus, l’écran est effacé et demande une nouvelle connexion.

- Ajouter une clé : choisir Gemini, Grok ou Cerebras, lui donner un libellé distinct et coller la clé. Plusieurs clés du même fournisseur sont possibles, sans slots prédéfinis. La saisie masquée est vidée dès la soumission. La valeur est envoyée uniquement dans le POST relatif, jamais dans l’URL ni dans un cache navigateur.
- Tester la clé : demande explicite de catalogue, sans génération ni test automatique à l’ajout. Une liste de modèles ne permet pas à elle seule de garantir le quota d’inférence disponible.
- Sélectionner le modèle : seul un modèle remonté pour cette clé est proposé. Activer ou désactiver une clé est distinct ; supprimer nécessite une confirmation explicite. La suppression de la configuration ne révoque pas une clé chez le fournisseur.
- Quitter la rubrique, perdre l’habilitation ou masquer l’onglet efface catalogue et métadonnées de l’interface, y compris après une réponse arrivée en retard.

Contrat : GET/POST `/api/admin/ai/keys`, POST `/:id/test` sans corps, POST `/:id/model` et POST `/:id/activation`, DELETE `/:id` sans corps. Les réponses n’exposent que les métadonnées, jamais la clé ou son empreinte. Le test UI utilise un serveur HTTP et un DOM simulé, sans fournisseur réel et sans certificat HTTPS de production. Stockage serveur, filtrage réseau et activation de la configuration réelle se vérifient séparément.
