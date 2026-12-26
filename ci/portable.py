import hashlib,sys,zipfile
from pathlib import Path
src,out=map(Path,sys.argv[1:])
archive=out/'CalmCode-Windows-x64.zip'
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as z:
 for f in sorted(src.rglob("*")):
  if f.is_file(): z.write(f,"CalmCode/"+f.relative_to(src).as_posix())
with zipfile.ZipFile(archive) as z:
 for name in z.namelist():
  with z.open(name) as a,(src/name[9:]).open("rb") as b:
   assert hashlib.file_digest(a,"sha256").digest()==hashlib.file_digest(b,"sha256").digest(),name
 print("Verified portable",len(z.namelist()),flush=True)
with (out/'SHA256SUMS.txt').open('w',newline='\n') as sums:
 for f in [out/'CalmCode-Setup-x64.exe',archive]:
  with f.open('rb') as stream: print(hashlib.file_digest(stream,'sha256').hexdigest()+'  '+f.name,file=sums)
