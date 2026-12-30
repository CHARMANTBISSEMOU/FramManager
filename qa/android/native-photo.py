"""Native public image verification after the core two-device scenario.
The owner selects a synthetic image via Android UI. The other device starts
fresh and visits the public directory without signing into Firebase.
"""
import re,struct,time,zlib,sys,importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location("native_recipe",Path(__file__).with_name("native-recipe.py"))
recipe=importlib.util.module_from_spec(spec);spec.loader.exec_module(recipe)
owner,member,OUT=recipe.owner,recipe.member,recipe.OUT

# This synthetic image contains a high contrast 4-quadrant pattern, without
# any private data or external image dependencies.
def chunk(tag,data):
 return struct.pack(">I",len(data))+tag+data+struct.pack(">I",zlib.crc32(tag+data)&0xffffffff)
def fixture(path):
 w=h=200
 palette=[(220,30,150),(255,210,0),(15,120,210),(40,210,100)]
 raw=b"".join(b"\x00"+b"".join(bytes(palette[(y>=h//2)*2+(x>=w//2)]) for x in range(w)) for y in range(h))
 path.write_bytes(b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(raw))+chunk(b"IEND",b""))

def optional_tap(device,pattern):
 r=device.dump();n=device.search(r,pattern)
 if n is None:return False
 x,y=device.bounds(n);device.adb("shell","input","tap",str(x),str(y));time.sleep(.5);return True

def select_photo():
 image=OUT/"photo-recette.png";fixture(image)
 path="/sdcard/Download/fram-photo-recette.png"
 owner.adb("shell","mkdir","-p","/sdcard/Download")
 owner.adb("push",str(image),path)
 owner.adb("shell","am","broadcast","-a","android.intent.action.MEDIA_SCANNER_SCAN_FILE","-d","file://"+path,check=False)
 owner.home();owner.tap(r"Entreprise Native QA");owner.tap(r"Paramètres de l’entreprise")
 owner.tap(r"Ajouter une photo de profil")
 # Depending on Android image-picker implementation, accept a permission,
 # open the Downloads provider, or choose the indexed media thumbnail.
 opened=set()
 selected_attempts=0
 for attempt in range(18):
  root=owner.dump()
  if owner.search(root,r"Changer la photo de profil"):break
  owner.screenshot("photo-picker-"+str(attempt))
  row=owner.search(root,r"^fram-photo-recette\.png(?:,|$)")
  if row is not None:
   if "list-view" not in opened and owner.search(root,r"^List view$") is not None:
    optional_tap(owner,r"^List view$");opened.add("list-view");continue
   # Choose the filename/thumbnail itself, away from the separate preview overlay.
   bounds=list(map(int,re.findall(r"\d+",row.attrib["bounds"])))
   x1,y1,x2,y2=bounds
   x=x1+int((x2-x1)*.24);y=y1+int((y2-y1)*.65)
   print("Selecting file row",x,y,row.attrib.get("class"),flush=True)
   owner.adb("shell","input","tap",str(x),str(y));time.sleep(1.8)
   selected_attempts+=1
   if selected_attempts==3:
    owner.adb("shell","input","keyevent","23");time.sleep(1.2)
   continue
  if optional_tap(owner,r"^(Crop|Done|Apply|Enregistrer|Rogner|Valider|Save|OK|Choose|Select|Use photo)$"):continue
  if optional_tap(owner,r"^(Allow|Autoriser|While using the app|While using this app)$"):continue
  for label in [r"^Downloads$",r"^Téléchargements$",r"^Images$",r"^Photos$",r"Show roots|Open navigation drawer|Afficher les racines|Ouvrir le menu"]:
   if label not in opened and optional_tap(owner,label):opened.add(label);break
  else:time.sleep(1)
 else:
  (OUT/"photo-picker-failure.xml").write_text(owner.last_xml)
  raise AssertionError("La sélection Android de la photo fictive n’a pas abouti.")
 owner.wait(r"Changer la photo de profil");owner.screenshot("15-photo-profil")
 owner.tap(r"Fiche publique.*Annuaire")
 owner.wait(r"Photo publique de l’entreprise")
 # New photo must be explicitly included.
 owner.enable_switch(r"^Inclure la photo de profil$")
 owner.tap(r"Mettre à jour la fiche en ligne|Publier dans l’annuaire")
 owner.tap(r"^Publier$");owner.wait(r"Fiche publiée et vérifiée en ligne",seconds=45)
 owner.screenshot("16-photo-publication")

owner.launch()
select_photo()
# Only synthetic QA data on the member device is reset here. This is NOT
# a production command, and the package guard is defined in native-recipe.
member.adb("shell","pm","clear",recipe.PACKAGE)
member.launch()
member.wait(r"Entreprise Native QA",seconds=60);member.screenshot("17-annuaire-sans-compte")
member.tap(r"Entreprise Native QA")
member.wait(r"Photo publique de l’entreprise",seconds=45)
member.wait(r"Envoyer une demande d’intégration",seconds=20)
member.screenshot("18-photo-autre-appareil")
print("PASS: photo publiée et affichée sur un deuxième Android sans connexion",flush=True)
