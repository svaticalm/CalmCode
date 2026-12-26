"""Fail without printing credential contents. Run against tracked files only."""
from pathlib import Path
import re, subprocess, sys
pattern = re.compile(rb'(?<![a-zA-Z0-9])(?:-----BEGIN (?:OPENSSH |RSA |EC |DSA |ENCRYPTED )?PRIVATE KEY-----|(?:gh[pousr]_|github_pat_)[a-zA-Z0-9_]{35,}|(?:AKIA|ASIA)[0-9A-Z]{16}|(?:sk-proj-|sk_live_|xox[baprs]-)[\w-]{25,})(?![a-zA-Z0-9])')
bad = []
for name in subprocess.check_output(['git','ls-files','-z']).decode().split('\0'):
    if not name:
        continue
    file = Path(name)
    if file.is_symlink() or not file.is_file():
        continue
    data = file.read_bytes()
    if b'\0' not in data[:4096] and any(m[0] != b'AKIAIOSFODNN7EXAMPLE' and not (m[0].startswith(b'sk-proj-') and len(m[0]) < 48 and name.endswith('/tests/replayer.rs')) for m in pattern.finditer(data)):
        bad.append(name)
if bad:
    sys.exit('Possible credentials in: '+', '.join(bad))
