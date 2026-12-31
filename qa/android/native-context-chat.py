"""Actual two-emulator UI: operational form -> private anchored chat -> date -> back.
Only demo accounts and fictitious records, no direct data insertion.
"""
import datetime,importlib.util,re
from pathlib import Path
spec=importlib.util.spec_from_file_location("native_recipe",Path(__file__).with_name("native-recipe.py"))
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)
owner,member=recipe.owner,recipe.member
day=datetime.date.today();iso=str(day)
months=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre']
localdate=rf"{day.day}\s+{months[day.month-1]}"
def field_value(d,label,expected):
    n=d.wait(label,seconds=60,editable=True,scroll=True)
    assert n.attrib.get('text')==expected,(label,n.attrib.get('text'),expected)
def top(d):
    for _ in range(5):d.swipe(down=True)
def member_band():
    member.home();member.tap(r"Entreprise Native QA.*Membre.*Gestionnaire");member.tap(r"Ferme Native QA");member.tap(r"Bande Native QA")
def owner_chat(kind):
    owner.home();owner.tap(r"^Chat$");owner.tap(r"Discussions sur les saisies");owner.tap(r"Entreprise Native QA")
    owner.tap(r"^"+kind+r"s · Bande Native QA")
    owner.wait(r"Discussion de la bande",seconds=40)
def link(d,kind):
    d.tap(r"^"+kind+" du "+re.escape(iso)+r" · Ferme Native QA / Bande Native QA$",seconds=60)
recipe.run_setup()
member_band();member.tap(r"^Rapports$");member.tap(r"^Aujourd’hui$")
member.fill(r"^Mortalités$","2");member.fill(r"Aliment consommé","3");member.tap(r"Enregistrer la journée")
member.wait(r"Enregistré en ligne et relu depuis Firebase",seconds=60,scroll=True)
# Preserve an unsent report edit and an independent unsent chat draft.
member.fill(r"^Mortalités$","3")
top(member);member.tap(r"Chat de cette journée")
member.wait(r"Rapport du "+re.escape(iso),seconds=55)
member.fill(r"Message de discussion","Mortalite a verifier QA")
member.screenshot("context-chat-01-draft")
member.back();field_value(member,r"^Mortalités$","3")
top(member);member.tap(r"Chat de cette journée");field_value(member,r"Message de discussion","Mortalite a verifier QA")
member.tap(r"^Envoyer le message$");member.wait(r"^Mortalite a verifier QA$",seconds=60,scroll=True)
member.screenshot("context-chat-02-sent")
owner_chat("Rapport");owner.wait(r"^Mortalite a verifier QA$",seconds=60,scroll=True)
owner.screenshot("context-chat-03-received");link(owner,"Rapport")
owner.wait(r"Saisir le rapport",seconds=60);owner.wait(localdate+rf"\s+{day.year}",seconds=30)
field_value(owner,r"^Mortalité$","2");owner.screenshot("context-chat-04-exact-report")
owner.back();owner.wait(r"^Mortalite a verifier QA$",seconds=60,scroll=True)
owner.tap(r"Répondre sur cette journée");top(owner);owner.fill(r"Message de discussion","Je verifie le rapport QA")
owner.tap(r"^Envoyer le message$");owner.wait(r"^Je verifie le rapport QA$",seconds=60,scroll=True)
top(member);member.tap(r"Actualiser les échanges");member.wait(r"^Je verifie le rapport QA$",seconds=60,scroll=True)
member.screenshot("context-chat-05-owner-reply")
# Independently discover the answer from the main Chat tab on member phone.
member.home();member.tap(r"^Chat$");member.tap(r"Discussions sur les saisies")
member.tap(r"Entreprise Native QA");member.tap(r"^Rapports · Bande Native QA")
member.wait(r"^Je verifie le rapport QA$",seconds=60,scroll=True);link(member,"Rapport")
member.wait(re.escape(iso)+r" · Saisie partagée",seconds=60)
field_value(member,r"^Mortalités$","3")
member.screenshot("context-chat-05b-member-exact-report-draft")
member.back();member.wait(r"^Je verifie le rapport QA$",seconds=60,scroll=True)
# Same date but different activity: report and sale chat remain distinct.
member_band();member.tap(r"^Ventes$");member.tap(r"^Aujourd’hui$")
member.fill(r"Client / libellé","Client QA");member.fill(r"Quantité","2");member.fill(r"Prix unitaire","3000")
member.tap(r"Enregistrer la journée");member.wait(r"Enregistré en ligne et relu depuis Firebase",seconds=60,scroll=True)
top(member);member.tap(r"Chat de cette journée");member.wait(r"Vente du "+re.escape(iso),seconds=55)
member.fill(r"Message de discussion","Prix de vente a verifier QA")
member.tap(r"^Envoyer le message$");member.wait(r"^Prix de vente a verifier QA$",seconds=60,scroll=True)
assert not member.search(member.dump(),r"^Mortalite a verifier QA$")
owner_chat("Vente");owner.wait(r"^Prix de vente a verifier QA$",seconds=60,scroll=True);link(owner,"Vente")
owner.wait(r"Enregistrer des ventes",seconds=45);owner.wait(localdate,seconds=30,scroll=True)
field_value(owner,r"Quantité de la ligne 1","2");field_value(owner,r"Prix unitaire de la ligne 1","3000")
owner.screenshot("context-chat-06-exact-sale")
owner.back();owner.wait(r"^Prix de vente a verifier QA$",seconds=60,scroll=True)
owner.screenshot("context-chat-07-back-from-sale")
print("PASS: contextual report/sale messages on two devices, exact date links, original report draft preserved, official unchanged, owner reply, back to chat",flush=True)
