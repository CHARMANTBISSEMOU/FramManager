"""Actual two-device stock declaration, after the core recipe.
All records are created with visible application actions.
"""
import importlib.util,time
from pathlib import Path
spec=importlib.util.spec_from_file_location("native_recipe",Path(__file__).with_name("native-recipe.py"))
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)
owner,member,OUT=recipe.owner,recipe.member,recipe.OUT

def company():
 owner.home();owner.tap(r"Entreprise Native QA")

company()
owner.tap(r"Paramètres de l’entreprise");owner.tap(r"^Modules")
owner.enable_switch(r"^Suivre le stock d’aliments$")
company();owner.tap(r"Ferme Native QA");owner.tap(r"Magasin et pharmacie|Magasin et modules liés")
owner.tap(r"Ouvrir le Magasin");owner.tap(r"Ferme Native QA")
owner.tap(r"Ajouter un aliment");owner.fill(r"^Nom$","Aliment QA");owner.tap(r"Créer l’article")
owner.tap(r"Entrée de stock")
owner.fill(r"Quantité en sac","20");owner.fill(r"^Motif$","Entree de recette")
owner.tap(r"Enregistrer le mouvement");owner.wait(r"20 sac.*en stock",seconds=40)
owner.screenshot("19-stock-initial")
company();owner.tap(r"Paramètres de l’entreprise");owner.tap(r"^Invitations");owner.tap(r"Gérer les rôles");owner.tap(r"Créer un rôle")
owner.fill(r"Nom du rôle","Magasinier QA")
owner.enable_switch(r"^Consulter le stock de la ferme$")
owner.enable_switch(r"^Gérer les articles, prix et mouvements de la ferme$")
owner.enable_switch(r"^Consulter les rapports$")
owner.enable_switch(r"^Saisir les rapports$")
owner.tap_at_bottom(r"Enregistrer le rôle")
owner.wait(r"Magasinier QA",seconds=45);owner.screenshot("19b-role-magasinier")
company();owner.tap(r"Demandes d’intégration");owner.tap(r"Membre Native")
owner.tap(r"Modèles de droits");owner.tap(r"^Magasinier QA$");owner.tap_at_bottom(r"Mettre à jour les droits");owner.tap(r"^Confirmer$")
member.home();member.wait(r"Membre.*Magasinier QA",seconds=60);member.tap(r"Entreprise Native QA.*Membre.*Magasinier QA")
member.tap(r"Ferme Native QA");member.tap(r"^Magasin$")
member.wait(r"20 sacs",seconds=60);member.screenshot("20-stock-autre-appareil")
member.tap(r"Aliment QA");member.fill(r"Quantité \(sac\)","25");member.fill(r"Motif du mouvement","Sortie distante QA")
member.tap(r"Enregistrer la déclaration")
member.wait(r"En attente d’intégration|Intégré au stock",seconds=45);member.screenshot("21-stock-transmis")
company();owner.tap(r"Ferme Native QA");owner.tap(r"Magasin et pharmacie|Magasin et modules liés")
owner.tap(r"Déclarations de stock");owner.wait(r"Aliment QA.*Sortie 25 sac",seconds=60)
owner.wait(r"Intégré au stock",seconds=60);owner.screenshot("22-stock-pdg")
member.wait(r"Intégré au stock",seconds=60);member.back();member.wait(r"[-−]5 sacs.*Écart déclaré",seconds=60);member.screenshot("23-ecart-stock-distant")
print("PASS: mouvement de stock 25 sur 20, reçu par le PDG, écart -5 conservé",flush=True)
