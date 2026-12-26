"""Route Windows builds and find an already verified dev artifact for the exact commit."""
import json
import os
from pathlib import Path
import subprocess
from urllib.request import Request, urlopen

WORKFLOW = '.github/workflows/calmcode.yml'
REPO = 'svaticalm/CalmCode'


def dev_artifact(get, sha):
    runs = get(f'/actions/workflows/calmcode.yml/runs?branch=dev&event=push&status=success&head_sha={sha}')
    for run in runs['workflow_runs']:
        if not (run['head_sha'] == sha and run['head_branch'] == 'dev'
                and run['event'] == 'push' and run['conclusion'] == 'success'
                and run['path'] == WORKFLOW and (run.get('head_repository') or {}).get('full_name') == REPO):
            continue
        items = get(f"/actions/runs/{run['id']}/artifacts")['artifacts']
        matches = [a for a in items if a['name'] == 'windows-x64' and not a['expired']
                   and (a.get('digest') or '').startswith('sha256:')]
        if len(matches) == 1:
            print(f"Using verified dev run {run['id']} for {sha}, artifact {matches[0]['id']}")
            return matches[0]
    return None


def docs_only(base):
    if not base or not base.strip('0'):
        return False
    # Compare both sides of renames. A shallow checkout can lack the previous push.
    result = subprocess.run(['git', 'diff', '--name-only', '--no-renames', '-z', base, 'HEAD', '--'],
                            stdout=subprocess.PIPE)
    if result.returncode:
        return False
    paths = result.stdout.decode().strip('\0').split('\0')
    return all(p.startswith(('calmcode/website/', 'docs/')) or p in
               ('README.md', 'README.ru.md', 'CHANGELOG.md', 'ci/README.md') for p in paths)


def get(path):
    req = Request('https://api.github.com/repos/' + REPO + path,
                  headers={'Authorization': 'Bearer ' + os.environ['GH_TOKEN']})
    with urlopen(req, timeout=20) as res:
        return json.load(res)


def plan():
    env = os.environ
    event = env['GITHUB_EVENT_NAME']
    if event == 'push' and env['GITHUB_REF_TYPE'] == 'tag':
        if env['GITHUB_REF_NAME'] != 'v' + json.loads(Path('package.json').read_text())['version']:
            raise SystemExit('Version mismatch')
    elif event == 'workflow_dispatch':
        if env.get('FORCE_BUILD') == 'true':
            return 'build'
    elif event == 'pull_request':
        if env['GITHUB_ACTOR'] == 'dependabot[bot]':
            return 'skip'
        return 'docs' if docs_only(env.get('PR_BASE')) else 'build'
    elif env['GITHUB_REF'] == 'refs/heads/dev':
        return 'docs' if docs_only(env.get('BEFORE')) else 'build'
    else:
        return 'skip'
    try:
        if dev_artifact(get, env['GITHUB_SHA']):
            return 'reuse'
    except (OSError, ValueError, KeyError) as error:
        print('Artifact lookup failed, rebuilding:', type(error).__name__)
    return 'build'


if __name__ == '__main__':
    mode = plan()
    print('Windows:', mode)
    with open(os.environ['GITHUB_OUTPUT'], 'a') as out:
        print('mode=' + mode, file=out)
