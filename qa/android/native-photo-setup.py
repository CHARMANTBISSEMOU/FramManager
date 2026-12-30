"""Minimal two-device setup for photo regression only, no ledger fixtures."""
import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location("native_recipe",Path(__file__).with_name("native-recipe.py"))
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)
owner=recipe.owner
owner.launch()
owner.tap(r"Créer une entreprise");owner.fill(r"Votre nom","PDG Native");owner.tap(r"Créer et continuer")
owner.fill(r"Nom de l’entreprise","Entreprise Native QA");owner.tap(r"Créer l’entreprise")
owner.login("owner")
owner.tap(r"Entreprise Native QA");owner.tap(r"Paramètres de l’entreprise");owner.tap(r"Fiche publique.*Annuaire")
owner.fill(r"Description publique","Fiche fictive de recette")
owner.tap(r"Publier dans l’annuaire");owner.tap(r"^Publier$")
owner.wait(r"Fiche publiée et vérifiée en ligne",seconds=45)
owner.screenshot("photo-setup-publication")
print("PASS: entreprise fictive publiée pour la recette photo",flush=True)
