#!/usr/bin/env bash
# Hand-run step 5: build the base image (sshd + Node 24 + pnpm 11 + opencode,
# no agent login state, no SSH host keys) and write non-secret wiring to the
# repo-local state file. Progress goes to stderr; stdout is the state JSON.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

require_cmd node
require_cmd docker
require_docker

context_dir="$REPO_ROOT/infra/docker/orca-ssh"
[ -f "$context_dir/Dockerfile" ] || die "Dockerfile not found at $context_dir/Dockerfile"

log "Building base image $BASE_IMAGE (context: infra/docker/orca-ssh)"
docker build -t "$BASE_IMAGE" -f "$context_dir/Dockerfile" "$context_dir" >&2
check_image_entrypoint "$BASE_IMAGE"

state_set baseImage "$BASE_IMAGE"
state_set authImage "$AUTH_IMAGE"
state_set sshHost "$SSH_HOST"
state_set sshUsername "$SSH_USERNAME"
state_set sshKeyPath "$KEY_REL"
state_set projectRoot "$REMOTE_PROJECT_ROOT"
state_set repoRef "$REPO_REF"
state_set containerPrefix "$CONTAINER_PREFIX"
if [ -n "$REPO_URL" ] && [ -z "$(state_get repoUrl "")" ]; then
  state_set repoUrl "$REPO_URL"
fi
if [ -z "$(state_get authSourceImage "")" ]; then
  state_set authSourceImage ""
fi

cat "$STATE_FILE"
