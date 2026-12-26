#!/bin/bash
set -euo pipefail
umask 077
key=$(mktemp)
hosts=$(mktemp)
trap 'rm -f "$key" "$hosts"' EXIT
printf '%s\n' "$DEPLOY_KEY" > "$key"
printf '%s\n' "$DEPLOY_HOST_KEY" > "$hosts"
unset DEPLOY_KEY
ssh -T -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$hosts" -i "$key" "root@$DEPLOY_HOST" "$GITHUB_SHA"
