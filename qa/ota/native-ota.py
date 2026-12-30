"""One installed QA APK, real expo-updates transfer, no APK reinstall."""
import importlib.util,os,time
from pathlib import Path
spec=importlib.util.spec_from_file_location("native_recipe",Path(__file__).parents[1]/"android/native-recipe.py")
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)
owner,member=recipe.owner,recipe.member
assert os.environ.get("FRAMMANAGER_QA_OTA")=="1"
assert os.environ.get("GCLOUD_PROJECT")=="demo-frammanager"
marker=Path("/tmp/fram-ota-enable")
assert not marker.exists()
for d in (owner,member):
    assert d.serial in ("emulator-5554","emulator-5556")
    d.adb("reverse","tcp:8765","tcp:8765")
# Real prior build: both accounts and records are created by visible actions.
recipe.run_core()
for d in (owner,member):
    d.wait(r"Recette uniquement.*APK INITIAL",seconds=30)
    d.screenshot("ota-before-"+d.serial)
marker.touch()
for d in (owner,member):
    d.launch()
    d.wait(r"Mise à jour téléchargée",seconds=120)
    d.screenshot("ota-downloaded-"+d.serial)
    d.tap(r"Redémarrer l’application")
    if d.search(d.dump(),r"^Redémarrer$"):d.tap(r"^Redémarrer$")
    d.wait(r"Recette uniquement.*OTA APPLIQUÉE",seconds=90)
    d.screenshot("ota-applied-"+d.serial)
    d.launch()
    d.wait(r"Recette uniquement.*OTA APPLIQUÉE",seconds=45)
owner.tap(r"Entreprise Native QA");owner.tap(r"Ferme Native QA");owner.tap(r"Bande Native QA")
owner.wait(r"88 sujets",seconds=60);owner.wait(r"12[\s\u202f]*000 FCFA",seconds=45,scroll=True)
owner.screenshot("ota-owner-records-preserved")
member.home();member.wait(r"Membre.*Comptable",seconds=60);member.screenshot("ota-member-still-authenticated")

def reachable(d):
    command="printf 'GET / HTTP/1.0\\r\\nHost: 10.0.2.2\\r\\n\\r\\n' | toybox nc -w 2 10.0.2.2 9099"
    return "HTTP/" in d.adb("shell",command,check=False)

for d in (owner,member):assert reachable(d),"The Auth emulator must be reachable before testing network loss"
try:
    for d in (owner,member):
        d.adb("shell","cmd","connectivity","airplane-mode","enable")
        d.adb("shell","svc","wifi","disable")
        d.adb("shell","svc","data","disable")
    time.sleep(3)
    for d in (owner,member):
        assert not reachable(d),"Network remains available; offline test is not valid"
        d.launch();d.wait(r"Recette uniquement.*OTA APPLIQUÉE",seconds=45)
        assert not d.search(d.dump(),r"^Me connecter$"),"Interactive login appeared offline"
        d.screenshot("ota-offline-"+d.serial)
    owner.tap(r"Entreprise Native QA");owner.tap(r"Ferme Native QA");owner.tap(r"Bande Native QA")
    owner.wait(r"88 sujets",seconds=45);owner.screenshot("ota-offline-local-ledger")
finally:
    for d in (owner,member):
        d.adb("shell","cmd","connectivity","airplane-mode","disable")
        d.adb("shell","svc","wifi","enable")
        d.adb("shell","svc","data","enable")
for d in (owner,member):
    end=time.time()+60
    while not reachable(d) and time.time()<end:time.sleep(2)
    assert reachable(d),"Network has not recovered"
member.home();member.wait(r"Membre.*Comptable",seconds=75)
member.tap(r"Entreprise Native QA.*Membre.*Comptable");member.tap(r"Ferme Native QA");member.tap(r"Bande Native QA")
member.tap(r"^Dépenses$");member.tap(r"Dépenses manuelles");member.tap(r"Nouvelle dépense")
member.fill(r"Date de la dépense",time.strftime("%Y-%m-%d"));member.fill(r"Libellé de la dépense","Transport OTA QA");member.fill(r"Montant \(FCFA\)","1000")
member.tap(r"Enregistrer la dépense");member.wait(r"Enregistré en ligne et relu depuis Firebase",seconds=60)
owner.home();owner.tap(r"Entreprise Native QA");owner.tap(r"Ferme Native QA");owner.tap(r"Bande Native QA")
owner.wait(r"13[\s\u202f]*000 FCFA",seconds=90,scroll=True);owner.screenshot("ota-reconnect-exact-total")
owner.launch();owner.tap(r"Entreprise Native QA");owner.tap(r"Ferme Native QA");owner.tap(r"Bande Native QA")
owner.wait(r"13[\s\u202f]*000 FCFA",seconds=60,scroll=True)
owner.screenshot("ota-restart-no-double-expense")
member.launch();member.wait(r"Membre.*Comptable",seconds=60);member.screenshot("ota-reconnect-member")
print("PASS: mise à jour réelle téléchargée et appliquée, session et données préservées, hors ligne confirmé et dépense unique après reconnexion",flush=True)
