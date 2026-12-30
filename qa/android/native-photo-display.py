"""Verify native rendering of a synthetic directory image without login.
The separate seed calls the actual authenticated publication transport.
No application SQLite records are inserted.
"""
import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location("native_recipe",Path(__file__).with_name("native-recipe.py"))
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)
member=recipe.member
member.launch()
member.wait(r"Photo native QA",seconds=60);member.screenshot("photo-fixture-home")
member.tap(r"Photo native QA");member.wait(r"Photo publique de l’entreprise",seconds=45)
member.wait(r"Envoyer une demande d’intégration",seconds=20)
member.screenshot("photo-fixture-detail")
print("PASS: vraie interface Android affiche la photo publique publiée depuis Firebase, sans compte",flush=True)
