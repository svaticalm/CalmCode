#!/bin/bash
set -euo pipefail
umask 077
key=$(mktemp)
hosts=$(mktemp)
trap 'rm -f "$key" "$hosts"' EXIT
printf '%s\n' "$DEPLOY_KEY" > "$key"
printf '%s\n' "$DEPLOY_HOST_KEY" > "$hosts"
unset DEPLOY_KEY
jwt=$(curl -fsS -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=svatic-deploy" | jq -er .value)
{ printf '%s\n' "$jwt"; cat; } | ssh -T -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$hosts" -i "$key" "root@$DEPLOY_HOST" "$GITHUB_SHA"
