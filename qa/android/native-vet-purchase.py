"""Two independent Android clients: the reported purchase becomes an actual priced receipt."""
import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location("native_recipe",Path(__file__).with_name("native-recipe.py"))
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)
owner,member=recipe.owner,recipe.member

def company():
    owner.home();owner.tap(r"Entreprise Native QA")

company()
owner.tap(r"Paramètres de l’entreprise");owner.tap(r"^Modules")
owner.enable_switch(r"^Pharmacie$")
company()
owner.tap(r"Ferme Native QA");owner.tap(r"Magasin et pharmacie|Magasin et modules liés")
owner.tap(r"Ouvrir la Pharmacie");owner.tap(r"Ferme Native QA")
owner.tap(r"Ajouter un produit vétérinaire");owner.fill(r"Nom du produit","Vitamine QA")
owner.tap_at_bottom(r"Créer le produit")
owner.wait(r"Vitamine QA",seconds=40);owner.screenshot("24-produit-pharmacie-pdg")

member.home();member.tap(r"Entreprise Native QA.*Membre.*Magasinier QA")
member.tap(r"Ferme Native QA");member.tap(r"^Pharmacie$")
member.wait(r"Vitamine QA",seconds=60);member.tap(r"Vitamine QA")
member.tap(r"Enregistrer un achat")
member.tap(r"^kg$")
member.fill(r"Quantité \(kg\)","0.5")
member.fill(r"Prix total d’achat", "5000")
member.screenshot("25-achat-distant-formulaire")
member.tap_at_bottom(r"Enregistrer la déclaration")
member.wait(r"En attente d’intégration|Intégré au stock",seconds=60)
member.wait(r"Intégré au stock",seconds=90);member.screenshot("26-achat-distant-integre")
member.back()
member.wait(r"500 g.*10 FCFA / g",seconds=75);member.screenshot("27-pharmacie-distante-valorisee")
company();owner.tap(r"Ferme Native QA");owner.tap(r"Magasin et pharmacie|Magasin et modules liés")
owner.tap(r"Ouvrir la Pharmacie");owner.tap(r"Ferme Native QA")
owner.wait(r"500 g en stock.*10 FCFA / g",seconds=60,scroll=True);owner.tap(r"Vitamine QA")
owner.wait(r"500 g en stock",seconds=60,scroll=True);owner.screenshot("28-pharmacie-pdg-valorisee")
print("PASS: achat vétérinaire distant 0.5 kg pour 5000 FCFA, les deux appareils affichent 500 g et 10 FCFA/g",flush=True)
