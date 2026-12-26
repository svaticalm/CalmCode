"""Run locally on Windows at the tagged commit after the tag workflow succeeds."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

from plan import dev_artifact
import requests
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

repo = 'svaticalm/CalmCode'
api = 'https://api.github.com/repos/'+repo
names = ['CalmCode-Setup-x64.exe','CalmCode-Windows-x64.zip','SHA256SUMS.txt']

def check(ok, message):
    if not ok:
        raise SystemExit(message)

def digest(path):
    with path.open('rb') as src:
        return 'sha256:'+hashlib.file_digest(src,'sha256').hexdigest()

def git(*args):
    return subprocess.check_output(['git',*args],text=True).strip()

def verify(folder):
    expected = [digest(folder/name)[7:]+'  '+name for name in names[:2]]
    check((folder/names[2]).read_text().splitlines()==expected, 'Checksum mismatch')
    with zipfile.ZipFile(folder/names[1]) as portable:
        check(portable.testzip() is None,'Corrupt portable archive')
        check(portable.read('CalmCode/calmcode-cli.version').decode().strip()==version,'Wrong CLI')
    subprocess.run([shutil.which('7z') or 'C:/Program Files/7-Zip/7z.exe','t',str(folder/names[0])],check=True)
    print(*expected,sep='\n')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run', type=int)
    parser.add_argument('--publish',action='store_true')
    args=parser.parse_args()
    sha=git('rev-parse','HEAD')
    check(re.fullmatch(r'\d+\.\d+\.\d+',version),'Expected stable version')
    check(not git('status','--porcelain','--untracked-files=no'),'Commit tracked changes first')
    creds=dict(i.split('=',1) for i in subprocess.check_output(['git','credential','fill'],
        input='protocol=https\nhost=github.com\n\n',text=True).splitlines() if '=' in i)
    client=requests.Session()
    client.headers['Authorization']='Bearer '+creds['password']
    def call(path,method='GET',**kwargs):
        url=api+path if path.startswith('/') else path
        check(url.startswith((api+'/', 'https://uploads.github.com/repos/'+repo+'/releases/')),'Wrong origin')
        response=client.request(method,url,timeout=300,**kwargs)
        response.raise_for_status()
        return response

    path='/actions/runs/'+str(args.run)
    run=call(path).json()
    check(run['path']=='.github/workflows/calmcode.yml' and run['conclusion']=='success'
          and run['head_sha']==sha and run['head_repository']['full_name']==repo,'Wrong run')
    if args.publish:
        check(run['event']=='push' and run['head_branch']==tag,'Use a successful tag push')
        check(call('/commits/'+tag).json()['sha']==sha,'Wrong tag')
        check(call('/compare/'+sha+'...dev').json()['status'] in ('identical','ahead'),'Not on dev')
        latest=call('/releases/latest').json()['tag_name']
        check(tuple(map(int,version.split('.')))>tuple(map(int,latest.lstrip('v').split('.'))),'Not a newer release')
    artifacts=[a for a in call(path+'/artifacts').json()['artifacts'] if a['name']=='windows-x64' and not a['expired']]
    if not artifacts and (run['head_branch']==tag or run['event']=='workflow_dispatch'):
        reused=dev_artifact(lambda p: call(p).json(),sha)
        if reused:
            artifacts=[reused]
    check(len(artifacts)==1,'Missing or ambiguous artifact')
    artifact=artifacts[0]
    with tempfile.TemporaryDirectory() as work:
        folder=Path(work)
        bundle=folder/'bundle.zip'
        with call('/actions/artifacts/'+str(artifact['id'])+'/zip',stream=True) as resp, bundle.open('wb') as out:
            for chunk in resp.iter_content(1024*1024):
                out.write(chunk)
        check(digest(bundle)==artifact['digest'],'Artifact mismatch')
        with zipfile.ZipFile(bundle) as z:
            check(sorted(z.namelist())==sorted(names),'Unexpected artifact layout')
            for name in names:
                with z.open(name) as src,(folder/name).open('xb') as dst:
                    shutil.copyfileobj(src,dst)
        verify(folder)
        if not args.publish:
            return
        subprocess.run([sys.executable,'calmcode/sign-update.py',str(folder)],check=True)
        message,sig=(folder/'update.txt').read_text().strip().rsplit('/',1)
        key=Path('packages/desktop/apps/desktop/src/surfaces/update-key.hex')
        Ed25519PublicKey.from_public_bytes(bytes.fromhex(key.read_text().strip())).verify(bytes.fromhex(sig),message.encode())
        notes=call('/releases/generate-notes','POST',json=dict(tag_name=tag,target_commitish=sha)).json()['body']
        section=Path('CHANGELOG.md').read_text(encoding='utf8').partition('## '+tag+'\n')[2].partition('## ')[0].strip()
        draft=next((x for x in call('/releases').json() if x['tag_name']==tag),None)
        if not draft:
            draft=call('/releases','POST',json=dict(tag_name=tag,name='CalmCode '+version,
                draft=True,target_commitish=sha,body=(section+'\n\n'+notes).strip())).json()
        check(draft['draft'] and draft['target_commitish']==sha,'Wrong release')
        urls=draft['upload_url'].split('{')[0]
        files=names+['update.txt']
        check(all(a['name'] in files for a in draft['assets']),'Unexpected draft assets')
        for name in files:
            asset=next((a for a in draft['assets'] if a['name']==name),None)
            if not asset:
                with (folder/name).open('rb') as data:
                    asset=call(urls,'POST',params={'name':name},data=data,headers={'Content-Type':'application/octet-stream'}).json()
            check(asset['digest']==digest(folder/name),'Release upload mismatch')
        print(call('/releases/'+str(draft['id']),'PATCH',json=dict(draft=False,make_latest='true')).json()['html_url'])

if __name__=='__main__':
    version=json.loads(Path('package.json').read_text())['version']
    tag='v'+version
    main()
