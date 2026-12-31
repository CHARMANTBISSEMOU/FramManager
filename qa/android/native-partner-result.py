"""Native Android: create a partner, link a band, record a sale and withdrawal,
then verify global balance and provisional result through both entry points."""
import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('native_recipe',Path(__file__).with_name('native-recipe.py'))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
d=r.owner
d.launch()
d.tap(r'Créer une entreprise');d.fill(r'Votre nom','PDG QA');d.tap(r'Créer et continuer')
d.fill(r'Nom de l’entreprise','Entreprise QA');d.tap(r'Créer l’entreprise')
d.tap(r'Créer ma première ferme');d.fill(r'Nom de la ferme','Ferme QA');d.tap(r'Créer la ferme')
d.tap(r'Nouvelle bande');d.fill(r'Nom de la bande','Bande QA');d.fill(r'Nombre de sujets reçus','100');d.tap(r'Créer la bande')
d.wait(r'100 sujets')
d.tap(r'Paramètres de la bande');d.tap(r'^Modifier$');d.tap(r'Ajouter un participant');d.fill(r'Nom du participant 1','Partenaire QA');d.fill(r'Sujets du participant 1','100');d.tap_at_bottom(r'Enregistrer la répartition')
d.tap(r'Associer le compte.*Partenaire QA');d.tap(r'Créer un compte pour ce participant');d.fill(r'Capital de départ \(FCFA\)','1000000');d.tap_at_bottom(r'^Créer et associer$')
d.wait(r'Compte global.*Partenaire QA',seconds=45,scroll=True);d.screenshot('00-linked-account')
def band():
 d.home();d.tap(r'Entreprise QA');d.tap(r'Ferme QA');d.tap(r'Bande QA')
def result():
 band();d.tap(r'^Résultat$');d.tap(r'Résultat par participant')
def cash(amount):
 return r'^'+r'[\s\u202f]*'.join(format(amount,',').split(','))+r' FCFA$'
def sale(qty):
 band();d.tap(r'^Ventes$');d.tap(r'Enregistrer des ventes');d.tap_at_bottom(r'Ouvrir les formulaires')
 d.fill(r'Quantité de la ligne 1',str(qty));d.fill(r'Prix unitaire de la ligne 1','3500');d.tap_at_bottom(r'^Enregistrer$')
 d.wait(r'Ventes enregistrées|Vente enregistrée',seconds=55,scroll=True);print('PASS: sale',qty,flush=True)
sale(5)
result();d.tap_at_bottom(r'Modifier le capital et les retraits');d.fill(r'Capital initial \(FCFA\)','1000000');d.fill(r'Montant retiré.*FCFA','5000');d.tap_at_bottom(r'^Enregistrer$')
d.wait(cash(1012500),seconds=45,scroll=True);d.screenshot('01-band-balance')
d.tap_at_bottom(r'Compte global.*Partenaire QA')
d.wait(r'Capital global actualisé');d.wait(cash(1012500));d.wait(r'Dont résultat provisoire net');d.wait(cash(17500));d.screenshot('02-global-balance')
d.wait(r'Capital hors résultats provisoires',scroll=True);d.wait(cash(995000),scroll=True);d.wait(r'Bénéfice provisoire de la bande',seconds=50,scroll=True);d.screenshot('03-result-movement')
sale(6)
d.launch();d.home();d.tap(r'^Paramètres$');d.tap(r'Comptes des partenaires');d.tap(r'Entreprise QA');d.tap(r'Partenaire QA')
d.wait(cash(1016000),seconds=60);d.wait(cash(21000),scroll=True);d.wait(cash(995000),scroll=True);d.screenshot('04-after-restart')
print('PASS: native linked band result, withdrawal, revised sale, updated global amount and cold restart',flush=True)
