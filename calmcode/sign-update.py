"""Sign the final Windows installer. Requires Python cryptography and PowerShell 7."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

root = Path(__file__).resolve().parents[1]
public = root / "packages/desktop/apps/desktop/src/surfaces/update-key.hex"
secret = Path(os.environ["LOCALAPPDATA"]) / "CalmCodeRelease" / "signing.dpapi"


def dpapi(action, data):
    command = f"""
    $ErrorActionPreference='Stop'
    $bytes=[Convert]::FromHexString([Console]::ReadLine())
    $out=[Security.Cryptography.ProtectedData]::{action}($bytes,$null,'CurrentUser')
    [Console]::Write([Convert]::ToHexString($out))
    """
    return bytes.fromhex(subprocess.check_output(
        ["pwsh", "-NoProfile", "-NonInteractive", "-Command", command],
        input=data.hex(), text=True))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--init", action="store_true")
    parser.add_argument("folder", type=Path, nargs="?")
    args = parser.parse_args()
    if args.init:
        if secret.exists() or public.exists():
            parser.error("Refusing to overwrite release keys")
        key = Ed25519PrivateKey.generate()
        secret.parent.mkdir(exist_ok=True)
        with secret.open("xb") as file:
            file.write(dpapi("Protect", key.private_bytes_raw()))
        public.write_text(key.public_key().public_bytes_raw().hex() + "\n", encoding="ascii")
        return
    if not args.folder:
        parser.error("Provide the release folder")
    key = Ed25519PrivateKey.from_private_bytes(dpapi("Unprotect", secret.read_bytes()))
    if key.public_key().public_bytes_raw().hex() != public.read_text().strip():
        raise ValueError("This key does not match the application")
    version = json.loads((root / "package.json").read_text(encoding="utf-8"))["version"]
    file = args.folder / "CalmCode-Setup-x64.exe"
    with file.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    message = f"CalmCode/windows-x64/{version}/{file.stat().st_size}/{digest}"
    signature = key.sign(message.encode()).hex()
    (args.folder / "update.txt").write_bytes(f"{message}/{signature}\n".encode())


if __name__ == "__main__":
    main()
