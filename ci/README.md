# CalmCode releases

Push changes to dev. Pull requests and pushes check the CLI, desktop rules, localization, credentials and website links. Known diagnostics in desktop-baseline.txt are exact messages from 2.6.16. Remove each line when resolved. Do not refresh this file to pass CI.

Standard Windows runners compile Rust and package the app for dev, human PRs, stable tags and manual builds. Dependabot runs the fast checks. The public website publishes from dev after Linux validation. The server verifies the GitHub identity, repository, workflow, ref, event and revision. No PR can deploy. Set the DEPLOY_ENABLED Actions variable to false to pause publication.

1. Update package.json and CHANGELOG.md, commit, push dev and check verification.
2. Push a lightweight tag matching the version, e.g. git tag v2.6.17 and git push origin v2.6.17. Wait for the CalmCode workflow. Windows artifacts expire in one day.
3. On the Windows signing machine at that exact clean revision, run python ci/release.py RUN_ID to verify. Use Python 3.11+, requests, cryptography, PowerShell 7, Git Credential Manager and 7-Zip.
4. To sign and publish, run python ci/release.py RUN_ID --publish. The command checks the GitHub artifact digest, installer, portable archive, version, tag and ancestry, adds generated notes, signs the update manifest locally, verifies draft uploads, then marks the release latest. Only sign reviewed changes. Never send the DPAPI key to CI.

For manual Windows validation choose Run workflow on dev. No release is published. A failed publish can resume if draft assets match. Re-run the tag workflow if artifacts expire.
