"""Recette Android fictive : attribuer au membre existant l'accès à la nouvelle bande."""
import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('native_recipe',Path(__file__).with_name('native-recipe.py'))
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)
owner,member=recipe.owner,recipe.member
recipe.run_setup()
def owner_farm():
 owner.home();owner.tap(r"Entreprise Native QA");owner.tap(r"Ferme Native QA")
def member_farm():
 member.home();member.tap(r"Entreprise Native QA.*Membre.*Gestionnaire");member.tap(r"Ferme Native QA")
def create(name,selected):
 owner_farm();owner.tap(r"Nouvelle bande");owner.fill(r"Nom de la bande",name);owner.fill(r"Nombre de sujets reçus","120")
 if selected:
  owner.tap(r"Membres autorisés à cette bande");owner.enable_switch(r"^Membre Native$");owner.screenshot("band-access-selected")
 owner.tap_at_bottom(r"^Créer la bande$");owner.wait(r"120 sujets",seconds=90);owner.screenshot("band-created-"+name.replace(' ','-'))
create('Bande privee QA',False)
member_farm();member.wait(r"Bande Native QA",seconds=60);assert not member.search(member.dump(),r"Bande privee QA")
create('Bande equipe QA',True)
member_farm();member.wait(r"Bande equipe QA",seconds=90,scroll=True);member.screenshot("band-access-member-list");assert not member.search(member.dump(),r"Bande privee QA")
member.tap(r"Bande equipe QA");member.wait(r"^Rapports$");member.wait(r"^Ventes$");assert not member.search(member.dump(),r"^Dépenses$")
member.tap(r"^Rapports$");member.tap(r"^Aujourd’hui$");member.fill(r"Mortalités","1");member.fill(r"Aliment consommé \(sacs\)","2");member.tap(r"Enregistrer la journée");member.wait(r"Enregistré en ligne et relu depuis Firebase",seconds=60);member.screenshot("band-access-member-report")
owner_farm();owner.tap(r"Bande equipe QA");owner.wait(r"119 sujets",seconds=90);owner.screenshot("band-access-owner-received")
member_farm();member.wait(r"Bande Native QA",seconds=45);member.wait(r"Bande equipe QA",seconds=45);assert not member.search(member.dump(),r"Bande privee QA")
print('PASS: nouvelle bande visible uniquement sur attribution, droits et bande antérieure préservés, rapport transmis au PDG',flush=True)
