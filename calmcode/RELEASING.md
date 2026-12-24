# Windows updates

CalmCode checks the latest **stable** GitHub release. Automated downloads are disabled in offline and isolated runs. The client accepts only the Ed25519 public key compiled from `update-key.hex`, a strictly newer numeric version and a matching installer size and SHA-256. It constructs the download URL itself.

1. Choose a new X.Y.Z in the root package.json, update CHANGELOG.md, and build from clean sources with `pwsh -File calmcode/build.ps1`.
2. Run `pwsh -File calmcode/package-windows.ps1 -Build <build-folder> -Compiler <path-to-makensis.exe> -Output <release-folder>`. Package the full build as `CalmCode-Windows-x64.zip` with CalmCode.exe in the CalmCode directory.
3. On the release machine run `python calmcode/sign-update.py <release-folder>` with Python 3.11+, cryptography 41+ and PowerShell 7. Confirm that the installer version matches package.json. Generate SHA256SUMS.txt for the installer and ZIP.
4. Upload CalmCode-Setup-x64.exe, CalmCode-Windows-x64.zip, SHA256SUMS.txt and update.txt to the same draft. Verify all four digests before publishing the release as latest under the tag vX.Y.Z. Keep the asset names and tags stable. Never change a published payload in place.
5. Check the public downloads, manual check and upgrade from the prior version. If a rollback is needed, publish a corrected build with a higher version.

The key is protected by Windows DPAPI for the signing user in `%LOCALAPPDATA%\CalmCodeRelease\signing.dpapi`. Never commit or distribute it. Keep a recoverable encrypted backup of the signing environment. Losing access to this key requires a manual installation to establish a new trust root. The initialization option is only for a new independent distribution before its first release. Signing the update metadata is separate from Windows Authenticode.
