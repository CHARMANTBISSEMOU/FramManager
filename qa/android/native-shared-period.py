"""Two-device visual acceptance for identical period selection in reports and sales."""
import datetime,importlib.util,re,sys,time
from pathlib import Path
spec=importlib.util.spec_from_file_location("native_recipe",Path(__file__).with_name("native-recipe.py"))
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)
owner,member=recipe.owner,recipe.member
sales_only="--sales-only" in sys.argv
today=datetime.date.today();yesterday=today-datetime.timedelta(days=1)
months=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre']
def label(d):
 return rf"^{d.day}\s+{months[d.month-1]}\s+{d.year}"
def top(d):
 for _ in range(3):d.swipe(down=True)
def enter_band(d,member_side=False):
 d.home();d.tap(r"Entreprise Native QA.*Membre.*Gestionnaire" if member_side else r"Entreprise Native QA")
 d.tap(r"Ferme Native QA");d.tap(r"Bande Native QA")
def choose_period(d,kind,marked=False):
 d.tap(r"^"+kind+"$");d.tap(r"Choisir une période");d.tap(r"Date de début")
 if marked:d.wait(label(today)+r".*saisie enregistrée",seconds=75,scroll=True)
 d.screenshot("period-"+kind+"-calendar")
 if yesterday.month!=today.month:d.tap(r"^‹$")
 d.tap(label(yesterday))
 d.tap(r"Ouvrir 2 jours");d.wait(r"1 sur 2",seconds=45);d.screenshot("period-"+kind+"-first-day")
def value(d,name,expected):
 n=d.wait(name,seconds=60,editable=True,scroll=True)
 assert n.attrib.get('text')==expected,(name,n.attrib.get('text'),expected)
def fill_sale(d,name,text):
 # The fields are blank on both new test dates. Do not send MOVE_END, DEL,
 # settings changes or BACK: none is required for a new record.
 n=d.wait(name,seconds=30,editable=True,scroll=True)
 print("INPUT",name,n.attrib,flush=True)
 d.screenshot("sales-"+name.split()[0]+"-before-focus")
 x,y=d.bounds(n);d.adb("shell","input","tap",str(x),str(y));time.sleep(8 if name=="Client / libellé" else 0.8)
 root=d.dump();field=d.search(root,name,editable=True)
 print("FOCUS",name,field.attrib if field is not None else "missing",flush=True)
 d.screenshot("sales-"+name.split()[0]+"-focus")
 if field is None or field.attrib.get("focused")!="true":raise AssertionError("Editable field not focused: "+name)
 current=field.attrib.get("text","")
 if current:raise AssertionError("Unexpected preexisting value "+current)
 d.adb("shell","input","text",text.replace(" ","%s"));time.sleep(0.5)
 d.screenshot("sales-"+name.split()[0]+"-typed")
 value(d,name,text)
 # Keyboard is now visibly active; dismiss before targeting the next field.
 d.hide_keyboard();time.sleep(0.5)
 value(d,name,text)
owner.launch();member.launch()
owner.tap(r"Créer une entreprise");owner.fill(r"Votre nom","PDG QA");owner.tap(r"Créer et continuer")
owner.fill(r"Nom de l’entreprise","Entreprise Native QA");owner.tap(r"Créer l’entreprise")
owner.tap(r"Créer ma première ferme");owner.fill(r"Nom de la ferme","Ferme Native QA");owner.tap(r"Créer la ferme")
owner.tap(r"Nouvelle bande");owner.fill(r"Nom de la bande","Bande Native QA");owner.fill(r"Date d.arrivée",str(today-datetime.timedelta(days=2)))
owner.fill(r"Nombre de sujets reçus","100");owner.tap(r"Créer la bande");owner.wait(r"100 sujets")
owner.login("owner");member.login("member")
owner.tap(r"Entreprise Native QA");owner.tap(r"Paramètres de l’entreprise");owner.tap(r"Fiche publique.*Annuaire")
owner.fill(r"Description publique","Recette calendrier");owner.tap(r"Publier dans l’annuaire");owner.tap(r"^Publier$");owner.wait(r"Fiche publiée et vérifiée en ligne",seconds=45)
member.home();member.wait(r"Entreprise Native QA",seconds=45);member.tap(r"Entreprise Native QA");member.tap(r"Envoyer une demande d’intégration")
member.fill(r"Votre nom complet","Membre Native");member.fill(r"Votre message au PDG","Recette calendrier")
member.tap(r"^Envoyer la demande$");member.wait(r"En attente de réponse")
owner.home();owner.wait(r"Alertes.*1 demande",seconds=45);owner.tap(r"Entreprise Native QA");owner.tap(r"Demandes d’intégration");owner.tap(r"Membre Native")
owner.tap(r"Modèles de droits");owner.tap(r"^Gestionnaire$");owner.tap(r"Fermes et bandes accessibles");owner.enable_switch(r"^Ferme Native QA$");owner.enable_switch(r"^Bande Native QA$")
owner.tap_at_bottom(r"Accepter et attribuer les droits");owner.tap(r"^Confirmer$")
member.home();member.wait(r"Membre.*Gestionnaire",seconds=60)
if not sales_only:
 enter_band(member,True);member.tap(r"^Rapports$");member.tap(r"^Aujourd’hui$")
 member.fill(r"Mortalités","2");member.fill(r"Aliment consommé \(sacs\)","3.5");member.tap_at_bottom(r"Enregistrer la journée")
 member.wait(r"Enregistré en ligne et relu depuis Firebase",seconds=60)
 enter_band(member,True);choose_period(member,"Rapports",True)
 member.fill(r"Mortalités","1");member.fill(r"Aliment consommé \(sacs\)","2")
 top(member);member.tap(r"Jour suivant");member.wait(r"2 sur 2",seconds=45)
 value(member,r"Mortalités","2");value(member,r"Aliment consommé \(sacs\)","3.5");member.screenshot("period-report-prefilled")
 member.fill(r"Aliment consommé \(sacs\)","4.5");member.tap_at_bottom(r"Tout enregistrer")
 member.wait(r"2 jour\(s\) enregistré\(s\)",seconds=90);member.screenshot("period-report-saved")
 enter_band(owner);owner.wait(r"97 sujets",seconds=90);owner.screenshot("period-report-owner")
enter_band(member,True);choose_period(member,"Ventes")
fill_sale(member,r"Client / libellé","Client A");fill_sale(member,r"Quantité","5");fill_sale(member,r"Prix unitaire","3000");top(member);member.tap(r"Jour suivant")
member.wait(r"2 sur 2",seconds=45);fill_sale(member,r"Client / libellé","Client B");fill_sale(member,r"Quantité","10");fill_sale(member,r"Prix unitaire","3500")
member.tap_at_bottom(r"Tout enregistrer");member.wait(r"2 jour\(s\) enregistré\(s\)",seconds=90);member.screenshot("period-sale-saved")
enter_band(owner);owner.wait(r"85 sujets" if sales_only else r"82 sujets",seconds=90);owner.wait(r"50[\s\u202f]*000 FCFA",seconds=90,scroll=True);owner.screenshot("period-sale-owner")
enter_band(member,True);choose_period(member,"Ventes",True)
value(member,r"Client / libellé","Client A");value(member,r"Quantité","5")
top(member);member.tap(r"Jour suivant");value(member,r"Client / libellé","Client B");value(member,r"Quantité","10");member.screenshot("period-sales-prefilled")
print("PASS: calendrier commun des ventes, deux jours groupés et anciennes saisies préchargées, quantités et 50000 FCFA reçus par le PDG" if sales_only else "PASS: calendrier commun des rapports et ventes, calendrier marqué et enregistrement groupé",flush=True)
