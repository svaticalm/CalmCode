"""Keep existing 2.6.16 diagnostics visible. Any additional error blocks CI."""
from pathlib import Path
import re, subprocess, sys

base = Path(__file__).with_name('desktop-baseline.txt').read_text().splitlines()
run = subprocess.run(['bun','scripts/guardrails/run.mjs'], cwd='packages/desktop',
                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf8')
print(run.stdout)
if run.returncode:
    errors = [s.strip() for s in run.stdout.splitlines() if s.strip().startswith('ERROR')]
    failures = re.findall(r'FAIL\s+([\w-]+) \(exit 1,',run.stdout)
    if (not errors or set(errors)-set(base) or not failures or
            set(failures)-{'arch-check','tables-check'} or run.stdout.count('  FAIL ') != len(failures)
            or 'guardrails:' not in run.stdout):
        sys.exit(1)
    print(f'::warning::{len(errors)} existing desktop diagnostics from 2.6.16. See ci/desktop-baseline.txt')
