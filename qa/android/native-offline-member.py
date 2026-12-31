"""Native Android: verified partner grants and records in SQLite; cut only
the member's network (owner remains online), cold restart, save two versions,
then reconnect and observe the authoritative owner / audit workflow."""
import importlib.util,time,re
from pathlib import Path
spec=importlib.util.spec_from_file_location("native_recipe",Path(__file__).with_name("native-recipe.py"))
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)
owner,member=recipe.owner,recipe.member
def band(d,remote=False):
 d.home();d.tap(r"Entreprise Native QA.*Membre.*Gestionnaire" if remote else r"Entreprise Native QA")
 d.tap(r"Ferme Native QA");d.tap(r"Bande Native QA")
def value(d,label,expected,seconds=90):
 until=time.time()+seconds
 while time.time()<until:
  n=d.search(d.dump(),label,True)
  if n is not None and n.get('text')==str(expected):return
  if n is None:d.swipe(down=True)
  time.sleep(.5)
 d.screenshot('failed-value-'+d.serial)
 raise AssertionError((label,expected,d.last_xml[:5000]))
def sale():
 band(member,True);member.tap(r"^Ventes$");member.tap(r"^Aujourd’hui$");member.wait(r"Quantité",editable=True,seconds=80,scroll=True)
def save_sale():
 member.tap_at_bottom(r"^Enregistrer la journée$");member.wait(r"^Vente enregistrée$",seconds=80,scroll=True)
def network(cut):
 package=recipe.PACKAGE
 raw=member.adb("shell","cmd","package","list","packages","-U",package)
 uid=re.search(r'uid:(\d+)',raw).group(1)
 args=['OUTPUT','-m','owner','--uid-owner',uid,'-d','10.0.2.2','-j','REJECT']
 if cut:member.adb('shell','iptables','-I','OUTPUT','1',*args[1:])
 else:member.adb('shell','iptables','-D',*args)
recipe.run_setup()
# Download the band's verified status and both entry forms at least once, and
# open an existing online shared report before severing the connection.
band(member,True);member.tap(r'^Rapports$');member.tap(r'^Aujourd’hui$')
member.fill(r'Mortalités','1');member.tap_at_bottom(r'^Enregistrer la journée$')
member.wait(r'Enregistré en ligne|Modification transmise',seconds=75,scroll=True)
band(owner);owner.wait(r'99 sujets',seconds=90)
owner.screenshot('01-online-report')
sale();member.home()
network(True)
try:
 # Kill process while disconnected, not just screen navigation.
 member.launch();member.wait(r'Entreprise Native QA.*Membre.*Gestionnaire',seconds=90);member.screenshot('02-offline-company')
 band(member,True);member.screenshot('03-offline-band')
 member.tap(r'^Rapports$');member.tap(r'^Aujourd’hui$');value(member,r'Mortalités','1');member.screenshot('04-cached-report')
 member.fill(r'Mortalités','2');member.tap_at_bottom(r'^Enregistrer la journée$');member.wait(r'Enregistré sur cet appareil',seconds=70,scroll=True)
 sale();member.fill(r'Quantité','5');member.fill(r'Prix unitaire','3500');save_sale();member.wait(r'Enregistré sur cet appareil',seconds=70,scroll=True);member.screenshot('05-offline-sale-saved')
 sale();value(member,r'Quantité','5');member.fill(r'Quantité','6');save_sale()
 member.launch();sale();value(member,r'Quantité','6');member.screenshot('06-offline-after-restart')
 print('PASS: membership, cached report, offline report and two sale versions preserved across process death',flush=True)
 # Owner receives no writes while the member is disconnected.
 band(owner);owner.tap(r'^Ventes$');owner.tap(r'Enregistrer des ventes');owner.tap(r'Ouvrir les formulaires')
 owner.wait(r'Quantité de la ligne 1',editable=True,seconds=45)
 assert owner.search(owner.dump(),r'Quantité de la ligne 1',True).get('text') not in ['5','6']
finally:network(False)
# No login or manual synchronization: retry from automatic queue.
value(owner,r'Quantité de la ligne 1','5',seconds=160)
owner.wait(r'17[\s\u202f]*500 FCFA',seconds=45,scroll=True);owner.screenshot('07-automatic-owner-sale')
owner.home();owner.wait(r'Alertes.*[1-9] demande',seconds=90);owner.tap(r'^Alertes');owner.tap(r'Modifications des collaborateurs')
owner.wait(r'Membre Native.*Ventes',seconds=90,scroll=True);owner.tap(r'Membre Native.*Ventes')
owner.wait(r'Modification à valider.*6 poulets',seconds=90,scroll=True)
owner.wait(r'Nouvelle saisie.*5 poulets',seconds=60,scroll=True);owner.screenshot('08-offline-versions-arrived')
owner.tap(r'Modification à valider.*6 poulets');owner.tap_at_bottom(r'Accepter la modification');owner.tap(r'^Accepter$')
owner.wait(r'Modification acceptée',seconds=60,scroll=True);owner.tap_at_bottom(r'Ouvrir la saisie actuelle');value(owner,r'Quantité de la ligne 1','6')
owner.screenshot('09-owner-approved')
owner.home();owner.tap(r'^Alertes');owner.tap(r'Modifications des collaborateurs')
owner.tap(r'Membre Native.*Rapports',seconds=90)
owner.wait(r'Modification à valider.*2 mortalité',seconds=90,scroll=True)
owner.screenshot('10-offline-report-proposal')
owner.tap(r'Modification à valider.*2 mortalité');owner.tap_at_bottom(r'Accepter la modification');owner.tap(r'^Accepter$')
owner.wait(r'Modification acceptée',seconds=60,scroll=True)
band(owner);owner.wait(r'92 sujets',seconds=90);owner.screenshot('11-owner-stock-after-both-approvals')
member.home();member.wait(r'Entreprise Native QA.*Membre.*Gestionnaire',seconds=45);member.screenshot('12-member-reconnected')
print('PASS: automatic reconnect, first sale delivered, second version proposed, owner approval and member company intact',flush=True)
