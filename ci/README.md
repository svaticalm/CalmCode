# CalmCode releases

Push changes to dev. Pull requests and pushes check the CLI, desktop rules, localization, credentials and website links. All desktop guardrails must pass. Run `bun scripts/guardrails/run.mjs` from packages/desktop.

## When Windows runs

Only standard GitHub-hosted runners are used. A dev push or human PR builds Windows unless the entire change is limited to the public site, docs or the listed readmes and changelog in `ci/plan.py`. Unknown diffs trigger a full build. The generated offline manual ships with the next build. Dependabot and main run fast checks. The site still publishes from dev after Linux validation. The server verifies the GitHub identity, repository, workflow, ref, event and revision. No PR can deploy. Set DEPLOY_ENABLED to false to pause publication.

On Windows the CLI and manual build in a separate PowerShell job while Cargo fetches and compiles. Both must succeed before packaging. Only a trusted dev push can save the Rust cache. It contains registry downloads, Rune checkouts, fingerprints, build scripts and compiled dependencies. It excludes incremental state, credentials and installers. The key changes with Rust, the desktop lockfile, workspace configuration, build scripts or Rune patches. GitHub automatically removes unused entries after seven days and evicts the least recently used at the 10 GB repository limit. Keep the default cap and the zero paid Actions budget.

## Publish a version

1. Update package.json and CHANGELOG.md, commit, push dev and wait for the full workflow to succeed, including Windows packaging.
2. Push a lightweight tag matching the version, e.g. git tag v2.6.17 and git push origin v2.6.17. Wait for the CalmCode workflow. The tag looks up a successful dev push for exactly the same SHA. An expired or missing artifact triggers a fresh build. Artifacts expire after one day.
3. On the Windows signing machine at that exact clean revision, run python ci/release.py RUN_ID with the tag workflow run ID to verify. The script resolves the original dev artifact on reuse. Use Python 3.11+, requests, cryptography, PowerShell 7, Git Credential Manager and 7-Zip.
4. To sign and publish, run python ci/release.py RUN_ID --publish. The command checks the GitHub artifact digest, installer, portable archive, version, tag and ancestry, adds generated notes, signs the update manifest locally, verifies draft uploads, then marks the release latest. Only sign reviewed changes. Never send the DPAPI key to CI.

For a dry run, dispatch CalmCode on dev. Check `force_build` to compile with the dependency cache even when a verified package exists. Otherwise the planning step reports the matching dev run and skips Windows on a hit. No release is published. A failed publish can resume if draft assets match. Re-run the tag workflow if artifacts expire.
