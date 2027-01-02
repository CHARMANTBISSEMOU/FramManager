"""Two native emulators: report-only collaborator sends a private photo,
PDG sees the actual photo from Alerts, creates a product from the report,
the same photo remains attached and its consumption is not duplicated.
Use only fresh fictitious QA APKs/server. Camera hardware is not simulated
as real photography here: this recipe exercises the actual gallery picker.
"""
import importlib.util,re,struct,time,zlib,datetime
from pathlib import Path
spec=importlib.util.spec_from_file_location("native_recipe",Path(__file__).with_name("native-recipe.py"))
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)
owner,member,OUT=recipe.owner,recipe.member,recipe.OUT

def fixture(path,variant=0):
    from PIL import Image, ImageDraw, ImageChops
    w,h=4200,3100
    palette=((20,120,190),(220,230,20),(120,20,160)) if variant==0 else ((225,40,40),(30,210,160),(25,35,200))
    im=Image.new("RGB",(w,h),(230,250,255));draw=ImageDraw.Draw(im)
    for i,col in enumerate(palette):
        draw.rectangle((250,250+i*850,w-250,250+(i+1)*850),fill=col)
    noise=Image.effect_noise((w,h),55).convert("RGB")
    im=Image.blend(im,noise,0.38)
    im.save(path,"JPEG",quality=94)
    assert Image.open(path).size==(w,h)
    print("FIXTURE camera-size",w,h,path.stat().st_size,flush=True)
def optional_tap(d,pattern):
    n=d.search(d.dump(),pattern)
    if n is None:return False
    x,y=d.bounds(n);d.adb("shell","input","tap",str(x),str(y));time.sleep(.6);return True
def is_app(root):
    return any(n.get("package")==recipe.PACKAGE for n in root.iter("node"))
def camera_picker(d,filename):
    # Real camera intent on the AVD, not a mock attachment. No coordinates
    # guessed for the camera: choose accessibility-described controls.
    opened=False
    for i in range(20):
        root=d.dump();d.screenshot("vet-camera-"+filename+"-"+str(i))
        if opened and is_app(root) and d.search(root,r"Voir la photo du produit") is not None:
            return True
        if optional_tap(d,r"^(Allow|Autoriser|While using the app|While using this app|Only this time|OK)$"):
            continue
        if optional_tap(d,r"^(Take photo|Take picture|Capture photo|Capture|Shutter|Camera shutter|Prendre une photo|Prendre photo)$"):
            opened=True;time.sleep(2);continue
        if optional_tap(d,r"^(Done|Use photo|Use this photo|OK|Save|Confirm|Valider|Utiliser la photo|Accept|Accept photo)$"):
            opened=True;time.sleep(2);continue
        time.sleep(1)
    (OUT/("vet-camera-failure-"+filename+".xml")).write_text(d.last_xml)
    return False
def file_picker(d,filename='fram-vet-qa.jpg',existing=False):
    opened=set();selected=False;attempts=0;camera=False;selected_at=None;picker_seen=False
    for i in range(60):
        root=d.dump()
        if i < 8: print("PICKER", i, sorted({n.get("package","") for n in root.iter("node")}),flush=True)
        if not is_app(root) and any('documentsui' in n.get('package','').lower() for n in root.iter('node')):
            picker_seen=True
        if is_app(root):
            choose=d.search(root,r"^Choisir une image existante$")
            see=d.search(root,r"^Voir la photo du produit$")
            if choose is not None and choose.get("enabled")=="true" and see is not None and d.search(root,r"Photo enregistrée sur cet appareil") is not None:
                # Replacing an existing photo initially leaves its old preview button
                # visible. Wait for processing to finish before opening the new one.
                elapsed=time.monotonic()-(selected_at or time.monotonic())
                print("METRIC first visible local photo, gallery tap to UI seconds",round(elapsed,2), 'selection timestamp measured' if selected_at is not None else 'selection time unavailable',flush=True)
                time.sleep(.3)
                root=d.dump()
                choose=d.search(root,r"^Choisir une image existante$")
                see=d.search(root,r"^Voir la photo du produit$")
                if choose is not None and choose.get("enabled")=="true" and see is not None:
                    assert d.search(root,r"Cette photo dépasse|Impossible de lire cette photo|Impossible d’ajouter la photo|format.*non pris en charge") is None,"Image processing failed"
                    d.screenshot("vet-local-attachment-"+filename)
                    print("PASS: camera-size JPEG selected via Android gallery",filename,flush=True);return
        d.screenshot("vet-photo-picker-"+filename+"-"+str(i))
        # If Android opened a preview, choose its explicit confirmation.
        if optional_tap(d,r"^(Allow|Autoriser|While using the app|While using this app|Choose|Select|Use photo|Done|OK|Crop|Apply|Enregistrer|Rogner|Valider|Save|Open)$"):
            selected=True;selected_at=time.monotonic();time.sleep(.3);continue
        row=d.search(root,r"^"+re.escape(filename)+r"(?:,|$)")
        if row is not None:
            attempts+=1
            selected_at=time.monotonic()
            item=next((n for n in root.iter("node") if n.get("resource-id","").endswith("/item_root") and row in list(n.iter("node"))),row)
            x1,y1,x2,y2=map(int,re.findall(r"\d+",item.attrib["bounds"]))
            if attempts==1:
                # Prefer the thumbnail/body, away from the preview icon.
                d.adb("shell","input","tap",str(x1+int((x2-x1)*.20)),str((y1+y2)//2));selected=True
            elif attempts==2:
                d.adb("shell","input","tap",str(x1+int((x2-x1)*.45)),str((y1+y2)//2));selected=True
                d.adb("shell","input","keyevent","23")
            elif attempts<=12:
                # Android DocumentsUI has focusable item_root even though it
                # is not exposed as clickable. Navigate with actual keyboard,
                # and press Enter only after the correct file row has focus.
                focused=next((n for n in root.iter("node") if n.get("focused")=="true"),None)
                if focused is not None and (focused is item or focused in list(item.iter("node"))) and not focused.get("resource-id","").endswith("/preview_icon"):
                    d.adb("shell","input","keyevent","66");selected=True
                else:d.adb("shell","input","keyevent","61")
            elif attempts==13:
                optional_tap(d,r"^Preview the file "+re.escape(filename)+r"$")
            elif attempts==14 and d.search(root,r"^Grid view$") is not None:
                optional_tap(d,r"^Grid view$")
            elif attempts<=16:
                d.adb("shell","input","tap",str(x1+int((x2-x1)*.25)),str(y1+int((y2-y1)*.35)));selected=True
                d.adb("shell","input","keyevent","23")
            else:break
            time.sleep(1.5);continue
        for label in [r"^Downloads$",r"^Téléchargements$",r"^Images$",r"^Photos$",r"Show roots|Open navigation drawer|Afficher les racines|Ouvrir le menu"]:
            if label not in opened and optional_tap(d,label):opened.add(label);break
        else:time.sleep(1)
    (OUT/("vet-picker-failure-"+filename+".xml")).write_text(d.last_xml)
    d.screenshot("vet-picker-failure-"+filename)
    raise AssertionError("Le sélecteur natif n’a pas confirmé la photo JPEG haute résolution.")
def show_image(d,name,expected=None):
    from PIL import Image
    # A prior wait(scroll=True) may have left the form at its very bottom.
    # Search toward the top first, then down; a visible preview must contain
    # the expected pixels, not just an attachment marker.
    def check_picture(root):
        picture=d.search(root,r"^Photo privée du produit vétérinaire$")
        if picture is None:return False
        d.screenshot(name)
        if not expected:return True
        box=list(map(int,re.findall(r"\d+",picture.get("bounds"))))
        im=Image.open(OUT/(name+".png")).convert("RGB").crop(tuple(box))
        count=sum(1 for r,g,b in im.getdata() if r>g+45 and r>b+25) if expected=="red" else sum(1 for r,g,b in im.getdata() if b>r+40 and b>g+20)
        return count>=500
    for attempt in range(18):
        root=d.dump()
        if check_picture(root):return
        show=d.search(root,r"^Voir la photo du produit$")
        hide=d.search(root,r"^Masquer la photo$")
        if show is not None and show.get("enabled")=="true":
            x,y=d.bounds(show);d.adb("shell","input","tap",str(x),str(y));time.sleep(2);continue
        if hide is not None:
            d.swipe();time.sleep(.4);continue
        d.swipe(down=attempt<7);time.sleep(.4)
    (OUT/(name+"-failure.xml")).write_text(d.last_xml)
    d.screenshot(name+"-failure")
    raise AssertionError("Photo preview missing or wrong image: "+name)
def network(cut):
    raw=member.adb("shell","cmd","package","list","packages","-U",recipe.PACKAGE)
    uid=re.search(r'uid:(\d+)',raw).group(1)
    args=['OUTPUT','-m','owner','--uid-owner',uid,'-d','10.0.2.2','-j','REJECT']
    if cut:member.adb('shell','iptables','-I','OUTPUT','1',*args[1:])
    else:member.adb('shell','iptables','-D',*args)

def enter_band(d,remote=False):
    d.home();d.tap(r"Entreprise Native QA.*Membre.*Rapports QA" if remote else r"Entreprise Native QA")
    d.tap(r"Ferme Native QA");d.tap(r"Bande Native QA")
now=datetime.date.today();months=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre']
day_label=rf"^{now.day}\s+{months[now.month-1]}\s+{now.year}"
owner.launch();member.launch()
owner.tap(r"Créer une entreprise");owner.fill(r"Votre nom","PDG QA");owner.tap(r"Créer et continuer")
owner.fill(r"Nom de l’entreprise","Entreprise Native QA");owner.tap(r"Créer l’entreprise")
owner.tap(r"Créer ma première ferme");owner.fill(r"Nom de la ferme","Ferme Native QA");owner.tap(r"Créer la ferme")
owner.tap(r"Nouvelle bande");owner.fill(r"Nom de la bande","Bande Native QA");owner.fill(r"Nombre de sujets reçus","100");owner.tap(r"Créer la bande");owner.wait(r"100 sujets")
owner.login("owner");member.login("member")
owner.home();owner.tap(r"Entreprise Native QA");owner.tap(r"Paramètres de l’entreprise");owner.tap(r"^Modules")
owner.enable_switch(r"^Pharmacie$")
owner.home();owner.tap(r"Entreprise Native QA");owner.tap(r"Paramètres de l’entreprise");owner.tap(r"Fiche publique.*Annuaire")
owner.fill(r"Description publique","Recette photo veterinaire");owner.tap(r"Publier dans l’annuaire");owner.tap(r"^Publier$");owner.wait(r"Fiche publiée et vérifiée en ligne",seconds=45)
member.home();member.wait(r"Entreprise Native QA",seconds=45);member.tap(r"Entreprise Native QA");member.tap(r"Envoyer une demande d’intégration")
member.fill(r"Votre nom complet","Collaborateur Photo QA");member.fill(r"Votre message au PDG","Rapports seulement")
member.tap(r"^Envoyer la demande$");member.wait(r"En attente de réponse")
owner.home();owner.wait(r"Alertes.*1 demande",seconds=45);owner.tap(r"Entreprise Native QA");owner.tap(r"Demandes d’intégration");owner.tap(r"Collaborateur Photo QA")
owner.fill(r"Poste / fonction","Rapports QA");owner.tap(r"^Rapports.*cochées");owner.tap(r"Enregistrer et corriger les rapports")
# The two checked report rights and other groups' zero counters were visible
# in the native accessibility tree, while the total header was offscreen.
for _ in range(6):
    root=owner.dump()
    group=owner.search(root,r"^Rapports, 2/2 cochées")
    read=owner.search(root,r"^Consulter les rapports$")
    write=owner.search(root,r"^Enregistrer et corriger les rapports$")
    if group is not None and read is not None and write is not None:
        checkboxes={n.get("content-desc"):n.get("checked") for n in root.iter("node") if n.get("checked")=="true"}
        assert checkboxes.get("Consulter les rapports")=="true" and checkboxes.get("Enregistrer et corriger les rapports")=="true",checkboxes
        break
    owner.swipe(down=True)
else:raise AssertionError("Les deux droits de rapport ne sont pas visibles cochés.")
owner.screenshot("vet-report-only-rights")
for label,total in [("Ventes",2),("Dépenses",2),("Magasin et pharmacie",2),("Résultat",1)]:
    owner.wait(r"^"+label+r", 0/"+str(total)+r" cochées",seconds=45,scroll=True)
owner.tap(r"Fermes et bandes accessibles");owner.enable_switch(r"^Ferme Native QA$");owner.enable_switch(r"^Bande Native QA$")
owner.tap_at_bottom(r"Accepter et attribuer les droits");owner.tap(r"^Confirmer$")
member.home();member.wait(r"Membre.*Rapports QA",seconds=60);member.tap(r"Entreprise Native QA.*Membre.*Rapports QA")
member.tap(r"Ferme Native QA");assert member.search(member.dump(),r"^Pharmacie$") is None,"Le droit de rapport ne doit pas donner l’accès à la pharmacie"
member.tap(r"Bande Native QA");member.tap(r"^Rapports$");member.tap(r"^Aujourd’hui$")
print("PASS: exact report-only scope; pharmacy inaccessible",flush=True)
member.tap(r"Ajouter un produit vétérinaire");member.wait(r"Prendre une photo du produit",seconds=30,scroll=True)
image=OUT/"fram-vet-qa.jpg";fixture(image);target="/sdcard/Download/fram-vet-qa.jpg"
member.adb("shell","mkdir","-p","/sdcard/Download");member.adb("push",str(image),target)
member.adb("shell","am","broadcast","-a","android.intent.action.MEDIA_SCANNER_SCAN_FILE","-d","file://"+target,check=False)
network(True)
try:
    member.tap(r"Choisir une image existante");file_picker(member)
    member.wait(r"Photo enregistrée sur cet appareil",seconds=45,scroll=True)
    show_image(member,"vet-photo-01-local-before-save","blue")
    member.tap(r"Masquer la photo");member.fill(r"Quantité consommée","5")
    assert member.search(member.dump(),r"Créer la fiche dans la pharmacie") is None
    member.launch();enter_band(member,True);member.tap(r"^Rapports$");member.tap(r"^Aujourd’hui$")
    member.wait(r"Brouillon conservé",seconds=60,scroll=True)
    show_image(member,"vet-photo-02-offline-draft-after-process-death","blue")
    member.tap(r"Masquer la photo")
    t=time.monotonic();member.tap_at_bottom(r"Enregistrer la journée");member.wait(r"Enregistré sur cet appareil",seconds=45,scroll=True)
    print("METRIC save local including UI navigation seconds",round(time.monotonic()-t,2),flush=True)
    member.launch();enter_band(member,True);member.tap(r"^Rapports$");member.tap(r"^Aujourd’hui$")
    member.wait(r"Dernière saisie sur cet appareil",seconds=45,scroll=True)
    show_image(member,"vet-photo-03-offline-saved-after-process-death","blue")
    print("PASS: local photo capture, draft and saved report survive process death and no network",flush=True)
finally:network(False)
# No manual sync, owner automatically receives the image.
owner.home();owner.tap(r"^Alertes");owner.wait(r"Modifications des collaborateurs",seconds=90);owner.tap(r"Modifications des collaborateurs")
owner.tap(r"Collaborateur Photo QA.*Rapports")
# When there is only one affected day/revision, the UI opens its detail
# directly. That is the expected layout observed in the previous run.
if owner.search(owner.dump(),r"Produit à identifier") is None:
    if owner.search(owner.dump(),day_label+r".*modification reçue") is not None:
        owner.tap(day_label+r".*modification reçue")
    if owner.search(owner.dump(),r"Produit à identifier") is None:
        owner.tap(r"Nouvelle saisie.*Photo vétérinaire")
owner.wait(day_label+r".*Rapports",seconds=45)
owner.wait(r"Produit à identifier",seconds=45,scroll=True);owner.tap(r"Voir la photo du produit")
owner.wait(r"Photo privée du produit vétérinaire",seconds=45,scroll=True);owner.screenshot("vet-photo-02-owner-alert")
owner.tap(r"Masquer la photo");owner.tap(r"Ouvrir la saisie actuelle");owner.wait(r"Saisir le rapport",seconds=30)
owner.wait(r"Voir la photo du produit",seconds=35,scroll=True);owner.tap(r"Créer dans la pharmacie")
owner.fill(r"^Nom du produit$","Vitamine Photo QA");owner.fill(r"Quantité directe .*facultatif","10");owner.fill(r"Prix unitaire .*facultatif","20")
owner.tap(r"Créer et utiliser");owner.wait(r"Catalogue de cette ferme",seconds=45,scroll=True);owner.screenshot("vet-photo-03-owner-association");print("PASS: owner identified product from report",flush=True)
owner.tap_at_bottom(r"^Enregistrer$");owner.wait(r"1 rapport enregistré",seconds=60,scroll=True)
member.launch();enter_band(member,True);member.tap(r"^Rapports$");member.tap(r"^Aujourd’hui$")
member.wait(r"Produit vétérinaire 1",seconds=75,scroll=True,editable=True)
member.wait(r"Vitamine Photo QA",seconds=75,scroll=True);member.tap(r"Voir la photo du produit")
member.wait(r"Photo privée du produit vétérinaire",seconds=60,scroll=True);member.screenshot("vet-photo-04-member-restart")
# Replace the first image on the authoritative report with a distinct synthetic
# photo, making a real proposal rather than updating the official revision.
member.tap(r"Masquer la photo")
for _ in range(4):member.swipe(down=True)
revision_node=member.wait(r"Version en ligne : [0-9]+",seconds=60,scroll=True)
revision=int(re.search(r"Version en ligne : (\d+)",revision_node.attrib.get("text","")+" "+revision_node.attrib.get("content-desc","")).group(1))
new_name="fram-vet-qa-2.jpg";new_image=OUT/new_name;fixture(new_image,1)
new_target="/sdcard/Download/"+new_name
member.adb("push",str(new_image),new_target)
member.adb("shell","am","broadcast","-a","android.intent.action.MEDIA_SCANNER_SCAN_FILE","-d","file://"+new_target,check=False)
member.tap(r"Choisir une image existante");file_picker(member,new_name,existing=True)
show_image(member,"vet-photo-06-member-proposed","red")
member.tap(r"Masquer la photo");member.tap_at_bottom(r"Enregistrer la journée")
member.wait(r"Enregistré sur cet appareil|Modification transmise au PDG",seconds=60,scroll=True)
for _ in range(4):member.swipe(down=True)
member.wait(r"Modification en attente du PDG",seconds=60);member.wait(r"Version en ligne : "+str(revision)+r"$",seconds=35)
member.screenshot("vet-photo-07-official-revision-unchanged")
show_image(member,"vet-photo-08-official-image-while-pending","blue")

owner.home();owner.tap(r"^Alertes");owner.wait(r"Modifications des collaborateurs",seconds=90);owner.tap(r"Modifications des collaborateurs")
owner.wait(r"Collaborateur Photo QA.*Rapports.*1 modification",seconds=90,scroll=True);owner.tap(r"Collaborateur Photo QA.*Rapports")
if owner.search(owner.dump(),r"Avant / Après") is None:
    if owner.search(owner.dump(),day_label+r".*modification reçue") is not None:
        owner.tap(day_label+r".*modification reçue")
    if owner.search(owner.dump(),r"Avant / Après") is None:
        owner.tap(r"Modification à valider.*Photo vétérinaire")
owner.wait(r"Avant / Après",seconds=45,scroll=True);owner.wait(r"Avant · Vitamine Photo QA",seconds=45,scroll=True)
owner.tap(r"Voir la photo du produit");owner.wait(r"Photo privée du produit vétérinaire",seconds=45,scroll=True);owner.screenshot("vet-photo-09-owner-before")
owner.wait(r"Proposition · Vitamine Photo QA",seconds=45,scroll=True);owner.tap(r"Voir la photo du produit")
owner.wait(r"Photo privée du produit vétérinaire",seconds=45,scroll=True);owner.screenshot("vet-photo-10-owner-proposed")
owner.tap_at_bottom(r"Accepter la modification");owner.tap(r"^Accepter$")
owner.wait(r"Modification acceptée en ligne|Modification acceptée",seconds=90,scroll=True)
owner.screenshot("vet-photo-11-owner-accepted")
# The member keeps the existing connection and receives the new official
# revision after polling; the stock consumption is still exactly five grams.
member.launch();enter_band(member,True);member.tap(r"^Rapports$");member.tap(r"^Aujourd’hui$")
member.wait(r"Modification acceptée",seconds=90,scroll=True)
for _ in range(3):member.swipe(down=True)
member.wait(r"Version en ligne : "+str(revision+1)+r"$",seconds=60)
member.tap(r"Voir la photo du produit");member.wait(r"Photo privée du produit vétérinaire",seconds=45,scroll=True);member.screenshot("vet-photo-12-member-accepted-photo")
owner.home();owner.tap(r"Entreprise Native QA");owner.tap(r"Ferme Native QA");owner.tap(r"Magasin et pharmacie|Magasin et modules liés")
owner.tap(r"Ouvrir la Pharmacie");owner.tap(r"Ferme Native QA")
owner.wait(r"Vitamine Photo QA.*5 g en stock",seconds=75,scroll=True);owner.screenshot("vet-photo-05-stock-only-once")
print("PASS: report-only private photo, owner identification, second image proposed without changing official report, before/after viewed, accepted revision reaches collaborator; stock stays 5 g.",flush=True)
