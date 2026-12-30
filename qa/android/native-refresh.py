"""Native application: actual SecureStore and Firebase emulator, real JWT with production-shaped numeric project response."""
import importlib.util,json,time,urllib.request
from pathlib import Path
spec=importlib.util.spec_from_file_location("native_recipe",Path(__file__).with_name("native-recipe.py"))
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)
owner=recipe.owner
def counts():
 return json.load(urllib.request.urlopen('http://127.0.0.1:9199/health',timeout=5))
def wait_count(minimum,seconds=75):
 end=time.time()+seconds
 while time.time()<end:
  if counts()['refreshes']>=minimum:return
  time.sleep(2)
 raise AssertionError('Numeric project refresh not observed')
def online_account():
 owner.home();owner.tap(r"^Paramètres$");owner.tap(r"Mon profil");owner.tap(r"Compte en ligne connecté",seconds=90)
 owner.wait(r"Compte et sauvegarde",seconds=60)
 assert not owner.search(owner.dump(),r"^Me connecter$"),"Unexpected login form"
def reachable():
 command="printf 'GET /health HTTP/1.0\\r\\nHost: 10.0.2.2\\r\\n\\r\\n' | toybox nc -w 2 10.0.2.2 9199"
 return "HTTP/" in owner.adb("shell",command,check=False)
owner.launch()
owner.tap(r"Créer une entreprise");owner.fill(r"Votre nom","PDG QA");owner.tap(r"Créer et continuer")
owner.fill(r"Nom de l’entreprise","Entreprise Native QA");owner.tap(r"Créer l’entreprise")
owner.tap(r"Créer ma première ferme");owner.fill(r"Nom de la ferme","Ferme Native QA");owner.tap(r"Créer la ferme")
owner.tap(r"Nouvelle bande");owner.fill(r"Nom de la bande","Bande Native QA");owner.fill(r"Nombre de sujets reçus","100");owner.tap(r"Créer la bande")
owner.wait(r"100 sujets");owner.login("owner")
assert counts()['logins']==1
online_account();owner.screenshot("refresh-01-login")
prior=counts()['refreshes']
# Expiry/refresh window is shortened only by the isolated emulator proxy.
owner.adb("shell","input","keyevent","3");time.sleep(7)
owner.adb("shell","monkey","-p",recipe.PACKAGE,"-c","android.intent.category.LAUNCHER","1")
wait_count(prior+1);online_account();owner.screenshot("refresh-02-renewed")
print("PASS: production auth parser accepts numeric Firebase project in native Android",flush=True)
prior=counts()['refreshes'];owner.launch();wait_count(prior+1);online_account();owner.screenshot("refresh-03-cold-restart")
assert counts()['logins']==1
assert reachable()
try:
 owner.adb("shell","cmd","connectivity","airplane-mode","enable")
 owner.adb("shell","svc","wifi","disable");owner.adb("shell","svc","data","disable");time.sleep(3)
 assert not reachable(),"Offline test failed: still reachable"
 owner.launch();owner.tap(r"Entreprise Native QA");owner.tap(r"Ferme Native QA");owner.tap(r"Bande Native QA");owner.wait(r"100 sujets")
 owner.screenshot("refresh-04-offline-ledger")
 owner.home();owner.tap(r"^Paramètres$");owner.tap(r"^Connexion$")
 owner.wait(r"Connexion sauvegardée|Récupération sécurisée",seconds=60)
 assert not owner.search(owner.dump(),r"^Me connecter$"),"Password asked while session saved offline"
 owner.screenshot("refresh-05-offline-session")
finally:
 owner.adb("shell","cmd","connectivity","airplane-mode","disable")
 owner.adb("shell","svc","wifi","enable");owner.adb("shell","svc","data","enable")
end=time.time()+60
while not reachable() and time.time()<end:time.sleep(2)
assert reachable()
owner.home();online_account();owner.screenshot("refresh-06-reconnected")
assert counts()['logins']==1
owner.tap_at_bottom(r"Déconnecter le compte Firebase")
owner.wait(r"^Me connecter$",seconds=45);owner.launch();owner.home();owner.tap(r"^Paramètres$");owner.tap(r"^Connexion$");owner.wait(r"^Me connecter$",seconds=45)
owner.screenshot("refresh-07-explicit-logout")
print("PASS: Android restart, offline recovery, one initial login and deliberate logout",flush=True)
