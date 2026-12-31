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
def unread(d,number=1):
    d.wait(r"^Chat · "+str(number)+r" message",seconds=90)
def inbox(d,new=False):
    d.home()
    if new:unread(d)
    d.tap(r"^Chat(?: · [0-9]+ message.*)?$",seconds=45,scroll=False)
    d.wait(r"^Messages$",seconds=40)
def inbox_link(d,kind):
    d.tap(r"^"+kind+" du "+re.escape(iso)+r" · Voir la journée$",seconds=60)
def thread(d,body):
    d.tap(re.escape(body),seconds=60,scroll=True)
    d.wait(r"Discussion de la bande",seconds=40)
def link(d,kind):
    d.tap(r"^"+kind+" du "+re.escape(iso)+r" · Ferme Native QA / Bande Native QA$",seconds=60)
recipe.run_setup()
owner.home()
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
unread(owner);owner.screenshot("context-chat-03-badge-home")
inbox(owner,new=True);owner.wait(r"Mortalite a verifier QA",seconds=60,scroll=True)
owner.screenshot("context-chat-03-received");inbox_link(owner,"Rapport")
owner.wait(r"Saisir le rapport",seconds=60);owner.wait(localdate+rf"\s+{day.year}",seconds=30)
field_value(owner,r"^Mortalité$","2");owner.screenshot("context-chat-04-exact-report")
owner.back();owner.wait(r"Mortalite a verifier QA",seconds=60,scroll=True)
owner.wait(r"^Chat$",seconds=30,scroll=False);owner.screenshot("context-chat-04b-read-badge-cleared")
# Cold restart persists read state, then reopen the message to reply.
owner.launch();owner.wait(r"^Chat$",seconds=30,scroll=False);inbox(owner);thread(owner,"Mortalite a verifier QA")
top(owner);owner.fill(r"Message de discussion","Je verifie le rapport QA")
member.home()
owner.tap(r"^Envoyer le message$");owner.wait(r"^Je verifie le rapport QA$",seconds=60,scroll=True)
unread(member);inbox(member,new=True);member.wait(r"Je verifie le rapport QA",seconds=60,scroll=True)
member.screenshot("context-chat-05-owner-reply")
# Open exactly the anchored report directly from the chronological inbox.
inbox_link(member,"Rapport")
member.wait(re.escape(iso)+r" · Saisie partagée",seconds=60)
field_value(member,r"^Mortalités$","3")
member.screenshot("context-chat-05b-member-exact-report-draft")
member.back();member.wait(r"Je verifie le rapport QA",seconds=60,scroll=True)
# Same date but different activity: report and sale chat remain distinct.
owner.home();member_band();member.tap(r"^Ventes$");member.tap(r"^Aujourd’hui$")
member.fill(r"Client / libellé","Client QA");member.fill(r"Quantité","2");member.fill(r"Prix unitaire","3000")
member.tap(r"Enregistrer la journée");member.wait(r"Enregistré en ligne et relu depuis Firebase",seconds=60,scroll=True)
member.tap(r"Modifier cette journée");top(member);member.tap(r"Chat de cette journée");member.wait(r"Vente du "+re.escape(iso),seconds=55)
member.fill(r"Message de discussion","Prix de vente a verifier QA")
member.tap(r"^Envoyer le message$");member.wait(r"^Prix de vente a verifier QA$",seconds=60,scroll=True)
assert not member.search(member.dump(),r"^Mortalite a verifier QA$")
unread(owner);inbox(owner,new=True);owner.wait(r"Prix de vente a verifier QA",seconds=60,scroll=True)
# Main inbox includes both report and sale messages without having to choose a scope.
owner.screenshot("context-chat-06-combined-inbox");inbox_link(owner,"Vente")
owner.wait(r"Enregistrer des ventes",seconds=45);owner.wait(localdate,seconds=30,scroll=True)
field_value(owner,r"Quantité de la ligne 1","2");field_value(owner,r"Prix unitaire de la ligne 1","3000")
owner.screenshot("context-chat-06-exact-sale")
owner.back();owner.wait(r"Prix de vente a verifier QA",seconds=60,scroll=True)
owner.screenshot("context-chat-07-back-from-sale")
print("PASS: automatic contextual messages in chronological inbox, unread badges on both home screens, read survives restart, exact report and sale links, original draft preserved, no manual refresh",flush=True)
