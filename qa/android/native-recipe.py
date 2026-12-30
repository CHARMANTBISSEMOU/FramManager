"""Real Android UIAutomator smoke, only against the demo Firebase emulator.
No fixture is inserted into the application's SQLite database. Every action below
uses the same entry points and buttons as a normal user.
"""
import os, re, subprocess, time, xml.etree.ElementTree as ET
from pathlib import Path
PACKAGE="com.charmantbissemou.frammanagerrecette"
OUT=Path(__file__).resolve().parent/"evidence"
OUT.mkdir(exist_ok=True)
assert os.environ.get("GCLOUD_PROJECT")=="demo-frammanager"
assert os.environ.get("FIREBASE_AUTH_EMULATOR_HOST")=="127.0.0.1:9099"

class Device:
 def __init__(self,serial): self.serial=serial; self.last_xml=""
 def adb(self,*args,check=True,binary=False):
  return subprocess.run(["adb","-s",self.serial,*args],capture_output=True,text=not binary,check=check,timeout=45).stdout
 def dump(self):
  self.adb("shell","uiautomator","dump","/sdcard/framqa.xml",check=False)
  raw=self.adb("shell","cat","/sdcard/framqa.xml",check=False)
  self.last_xml=raw
  try:return ET.fromstring(raw)
  except ET.ParseError:return ET.Element("hierarchy")
 def screenshot(self,name):
  (OUT/(name+".png")).write_bytes(self.adb("exec-out","screencap","-p",binary=True))
 def bounds(self,node):
  a=list(map(int,re.findall(r"\d+",node.attrib.get("bounds",""))))
  if len(a)!=4 or a[2]<=a[0] or a[3]<=a[1]:return None
  return ((a[0]+a[2])//2,(a[1]+a[3])//2)
 def search(self,root,query,editable=False):
  regex=re.compile(query,re.I) if isinstance(query,str) else query
  candidates=[]
  for n in root.iter("node"):
   a=n.attrib
   if editable and "EditText" not in a.get("class",""):continue
   text=a.get("text","").strip(); desc=a.get("content-desc","").strip()
   if (regex.search(text) or regex.search(desc)) and self.bounds(n):
    score=10 if a.get("clickable")=="true" else 0
    if regex.fullmatch(text) or regex.fullmatch(desc):score+=20
    candidates.append((score,n))
  return max(candidates,key=lambda x:x[0])[1] if candidates else None
 def swipe(self,down=False):
  size=self.adb("shell","wm","size")
  wh=re.findall(r"(\d+)x(\d+)",size)
  w,h=map(int,wh[-1]) if wh else (1080,1920)
  self.adb("shell","input","swipe",str(w//2),str(int(h*(.28 if down else .76))),str(w//2),str(int(h*(.76 if down else .28))),"350")
 def wait(self,query,seconds=30,editable=False,scroll=False):
  until=time.time()+seconds; attempts=0
  while time.time()<until:
   root=self.dump(); n=self.search(root,query,editable)
   if n is not None:return n
   attempts+=1
   if scroll and attempts in (3,6,9,12):self.swipe(down=attempts==12)
   time.sleep(.4)
  self.screenshot(self.serial+"-failure")
  (OUT/(self.serial+"-failure.xml")).write_text(self.last_xml)
  raise AssertionError(f"{self.serial}: control absent: {query}")
 def tap(self,query,scroll=True,seconds=35):
  node=self.wait(query,seconds,scroll=scroll)
  x,y=self.bounds(node);self.adb("shell","input","tap",str(x),str(y))
  time.sleep(.45)
 def tap_at_bottom(self,label):
  for attempt in range(14):
   if self.search(self.dump(),label) is not None:
    self.tap(label,scroll=False);return
   self.swipe()
  self.screenshot(self.serial+"-bottom-failure")
  (OUT/(self.serial+"-bottom-failure.xml")).write_text(self.last_xml)
  raise AssertionError("Action absente après défilement complet : "+label)
 def enable_switch(self,label):
  pattern=re.compile(label,re.I)
  until=time.time()+60
  while time.time()<until:
   for n in self.dump().iter("node"):
    if n.attrib.get("class")=="android.widget.Switch" and pattern.search(n.attrib.get("content-desc","")) and self.bounds(n):
     if n.attrib.get("checked")!="true":
      x,y=self.bounds(n);self.adb("shell","input","tap",str(x),str(y));time.sleep(.5)
     for updated in self.dump().iter("node"):
      if updated.attrib.get("class")=="android.widget.Switch" and pattern.search(updated.attrib.get("content-desc","")) and updated.attrib.get("checked")=="true":return
   self.swipe()
  self.screenshot(self.serial+"-switch-failure")
  (OUT/(self.serial+"-switch-failure.xml")).write_text(self.last_xml)
  raise AssertionError("Impossible d’activer le droit ou le module : "+label)
 def fill(self,label,value):
  node=self.wait(label,editable=True,scroll=True)
  x,y=self.bounds(node);self.adb("shell","input","tap",str(x),str(y));time.sleep(.25)
  self.adb("shell","input","keyevent","123")
  self.adb("shell","input","keyevent",*(["67"]*40))
  if value:self.adb("shell","input","text",str(value).replace(" ","%s"))
  time.sleep(.25);self.hide_keyboard()
 def hide_keyboard(self):
  state=self.adb("shell","dumpsys","input_method",check=False)
  if re.search(r"mInputShown=true|mIsInputViewShown=true",state):self.adb("shell","input","keyevent","4");time.sleep(.3)
 def back(self):self.tap(r"^Retour$")
 def home(self):
  for _ in range(7):
   root=self.dump()
   if self.search(root,r"^Accueil$"):
    self.tap(r"^Accueil$",scroll=False);return
   self.back()
  raise AssertionError(f"{self.serial}: impossible de rejoindre l’accueil")
 def launch(self):
  self.adb("shell","am","force-stop",PACKAGE)
  self.adb("shell","monkey","-p",PACKAGE,"-c","android.intent.category.LAUNCHER","1")
  # Fresh installations display an explicit optional tutorial. It is not part
  # of the collaboration path; selecting Plus tard is the real user action.
  self.wait(r"Bienvenue dans FramManager|Entreprises|Recette uniquement|RECETTE.*DONNÉES FICTIVES",seconds=60)
  end=time.time()+60
  while time.time()<end:
   root=self.dump()
   if self.search(root,r"^Plus tard$"):
    self.screenshot(self.serial+"-accueil-guide")
    self.tap(r"^Plus tard$",scroll=False)
    continue
   if self.search(root,r"Entreprises") and self.search(root,r"Créer une entreprise"):break
   time.sleep(.5)
  self.wait(r"Entreprises",seconds=15)
  self.screenshot(self.serial+"-accueil")
 def login(self,role):
  self.home();self.tap(r"^Paramètres$")
  self.tap(r"^Connexion$")
  self.fill(r"Adresse e-mail","native-"+role+"@example.invalid")
  self.fill(r"Mot de passe","FramQANative1234")
  self.tap(r"^Me connecter$")
  self.wait(r"Compte et sauvegarde",seconds=45)
  self.screenshot(role+"-connexion")
  self.home()

owner=Device("emulator-5554");member=Device("emulator-5556")
def checkpoint(name):
 print("PASS:",name,flush=True)
def run_setup():
 owner.launch();member.launch();checkpoint("deux APK natifs distincts lancés")
 # Owner builds its actual local business hierarchy.
 owner.tap(r"Créer une entreprise");owner.fill(r"Votre nom","PDG Native");owner.tap(r"Créer et continuer")
 owner.fill(r"Nom de l’entreprise","Entreprise Native QA");owner.tap(r"Créer l’entreprise")
 owner.tap(r"Créer ma première ferme");owner.fill(r"Nom de la ferme","Ferme Native QA");owner.tap(r"Créer la ferme")
 owner.tap(r"Nouvelle bande");owner.fill(r"Nom de la bande","Bande Native QA")
 owner.fill(r"Nombre de sujets reçus","100");owner.tap(r"Créer la bande");owner.wait(r"100 sujets")
 owner.screenshot("01-bande-owner");checkpoint("création locale entreprise/ferme/bande")
 owner.login("owner");member.login("member");checkpoint("authentification native initiale")
 owner.tap(r"Entreprise Native QA")
 owner.tap(r"Paramètres de l’entreprise")
 owner.tap(r"Fiche publique.*Annuaire")
 owner.fill(r"Description publique","Fiche fictive de recette")
 owner.tap(r"Publier dans l’annuaire");owner.tap(r"^Publier$")
 owner.wait(r"Fiche publiée et vérifiée en ligne",seconds=45)
 owner.screenshot("02-publie");checkpoint("publication dans annuaire de recette")
 member.home();member.wait(r"Entreprise Native QA",seconds=45);member.screenshot("02b-annuaire-auto");member.tap(r"Entreprise Native QA")
 member.tap(r"Envoyer une demande d’intégration")
 member.fill(r"Votre nom complet","Membre Native");member.fill(r"Votre message au PDG","Demande native fictive")
 member.tap(r"^Envoyer la demande$");member.wait(r"En attente de réponse");member.screenshot("03-demande")
 owner.home();owner.wait(r"Alertes.*1 demande",seconds=45);owner.screenshot("04-badge")
 owner.tap(r"Entreprise Native QA");owner.tap(r"Demandes d’intégration");owner.tap(r"Membre Native")
 owner.tap(r"Modèles de droits");owner.tap(r"^Gestionnaire$")
 owner.tap(r"Fermes et bandes accessibles");owner.enable_switch(r"^Ferme Native QA$");owner.enable_switch(r"^Bande Native QA$")
 owner.screenshot("05-droits");owner.tap_at_bottom(r"Accepter et attribuer les droits");owner.tap(r"^Confirmer$")
 owner.wait(r"Mettre à jour les droits",seconds=45,scroll=True)
 for _ in range(7):
  if owner.search(owner.dump(),r"Demande acceptée"):break
  owner.swipe(down=True)
 owner.wait(r"Demande acceptée",seconds=30);owner.screenshot("05b-acceptee");checkpoint("demande et acceptation avec droits")
 member.home();member.wait(r"Entreprise Native QA.*Membre.*Gestionnaire|Membre.*Gestionnaire",seconds=45)
 member.screenshot("06-membre")

def run_core():
 run_setup()
 member.tap(r"Entreprise Native QA.*Membre.*Gestionnaire")
 member.tap(r"Ferme Native QA");member.tap(r"Bande Native QA");member.tap(r"^Rapports$")
 member.tap(r"Ouvrir cette journée")
 member.fill(r"Mortalités","2");member.fill(r"Aliment consommé \(sacs\)","3.5");member.tap(r"Enregistrer la journée")
 member.wait(r"Enregistré en ligne et relu depuis Firebase",seconds=45);member.screenshot("07-rapport-distant")
 owner.home();owner.tap(r"Entreprise Native QA");owner.tap(r"Ferme Native QA");owner.tap(r"Bande Native QA")
 owner.wait(r"98 sujets",seconds=60);owner.screenshot("08-rapport-recu");checkpoint("rapport appareil distant -> PDG, stock 98")
 member.back();member.back();member.tap(r"^Ventes$");member.tap(r"Ouvrir cette journée")
 member.fill(r"Client / libellé","Client QA");member.fill(r"Quantité","10");member.fill(r"Prix unitaire","3500")
 member.tap(r"Enregistrer la journée");member.wait(r"Enregistré en ligne et relu depuis Firebase",seconds=45)
 owner.wait(r"88 sujets",seconds=60);owner.wait(r"35[\s\u202f]*000 FCFA",seconds=30,scroll=True)
 owner.screenshot("09-vente-recue");checkpoint("vente appareil distant -> PDG, 88 sujets et 35 000 FCFA")
 # Cold process restart, no password typed again.
 owner.launch();member.launch()
 member.wait(r"Membre.*Gestionnaire",seconds=45);member.screenshot("10-apres-redemarrage")
 owner.tap(r"Entreprise Native QA");owner.tap(r"Ferme Native QA");owner.tap(r"Bande Native QA")
 owner.wait(r"88 sujets",seconds=40);checkpoint("connexion et écritures conservées après redémarrage")
 # Change only the role of the same member; its selected farm and band remain.
 owner.home();owner.tap(r"Entreprise Native QA");owner.tap(r"Demandes d’intégration");owner.tap(r"Membre Native")
 owner.tap(r"Modèles de droits");owner.tap(r"^Comptable$");owner.tap_at_bottom(r"Mettre à jour les droits");owner.tap(r"^Confirmer$")
 owner.wait(r"Mettre à jour les droits",seconds=45,scroll=True)
 for _ in range(7):
  if owner.search(owner.dump(),r"Demande acceptée"):break
  owner.swipe(down=True)
 owner.wait(r"Demande acceptée",seconds=30)
 member.home();member.wait(r"Membre.*Comptable",seconds=45)
 member.tap(r"Entreprise Native QA.*Membre.*Comptable");member.tap(r"Ferme Native QA");member.tap(r"Bande Native QA")
 member.wait(r"Dépenses");member.wait(r"Résultat");member.screenshot("11-droits-comptable")
 assert not member.search(member.dump(),r"^Rapports$"),"Le comptable ne doit pas voir la saisie des rapports"
 grouped_expenses=member.search(member.dump(),r"^Dépenses$") is not None
 if grouped_expenses:
  member.tap(r"^Dépenses$");member.wait(r"Coût de l’aliment");member.screenshot("11b-depenses-groupees")
 member.tap(r"Dépenses manuelles");member.tap(r"Nouvelle dépense")
 member.fill(r"Date de la dépense",time.strftime("%Y-%m-%d"));member.fill(r"Libellé de la dépense","Transport QA");member.fill(r"Montant \(FCFA\)","12000")
 member.tap(r"Enregistrer la dépense");member.wait(r"Enregistré en ligne et relu depuis Firebase",seconds=45)
 member.screenshot("12-depense-saisie")
 owner.home();owner.tap(r"Entreprise Native QA");owner.tap(r"Ferme Native QA");owner.tap(r"Bande Native QA")
 owner.wait(r"12[\s\u202f]*000 FCFA",seconds=60,scroll=True);owner.screenshot("13-depense-recue")
 member.back();member.back()
 if grouped_expenses:member.back()
 member.tap(r"^Résultat$")
 member.wait(r"23[\s\u202f]*000 FCFA.*Provisoire",seconds=60,scroll=True);member.screenshot("14-bilan-comptable")
 checkpoint("réattribution des droits, dépense comptable distante, bilan 23 000 FCFA")

if __name__=="__main__":
 import sys
 if "--setup-only" in sys.argv:run_setup()
 else:run_core()
