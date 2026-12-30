"""Run both additional recipes even when the first has a test failure."""
import subprocess,sys
from pathlib import Path
HERE=Path(__file__).parent
results={}
for name in ("native-stock.py","native-photo.py"):
 print("Running",name,flush=True)
 result=subprocess.run([sys.executable,str(HERE/name)],check=False)
 results[name]=result.returncode
 print("RESULT",name,result.returncode,flush=True)
if any(results.values()):sys.exit(1)
