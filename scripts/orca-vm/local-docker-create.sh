#!/usr/bin/env bash
# Orca create step: boot a disposable local Docker container from the
# authenticated image, verify its host key through trusted local docker exec,
# record it per endpoint, clone/fetch the repo over SSH-ready container, and
# print the SSH recipe-result JSON object.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

require_cmd node
require_cmd ssh
require_cmd ssh-keygen
require_docker

instance_id="${ORCA_VM_INSTANCE_ID:-}"
[ -n "$instance_id" ] || die "ORCA_VM_INSTANCE_ID is not set; run create via Orca (or export it for a manual test)"
name="$(container_name_for_instance "$instance_id")"
created="0"
success="0"
cleanup() {
  if [ "$success" != "1" ] && [ "$created" = "1" ]; then
    log "Cleaning up failed container $name"
    docker_nc rm -f "$name" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

docker_nc image inspect "$AUTH_IMAGE" >/dev/null 2>&1 ||
  die "Authenticated image '$AUTH_IMAGE' not found. Build the base image and complete the auth checkpoint (scripts/orca-vm/local-docker-auth.sh) first."
check_image_entrypoint "$AUTH_IMAGE"

[ -n "$REPO_URL" ] || die "Could not resolve repository URL (set repoUrl in $STATE_FILE, LOCAL_DOCKER_REPO_URL, or configure git remote origin)."

ensure_ssh_key
pubkey="$(ssh_pubkey)"
[ -n "$pubkey" ] || die "SSH public key is empty: ${SSH_KEY_POSIX}.pub"

if container_exists "$name"; then
  log "Removing existing container $name from an earlier attempt"
  forget_container_known_host "$name"
  docker_nc rm -f "$name" >/dev/null
fi

visibility="$(repo_visibility)"
token=""
case "$visibility" in
  public)
    log "Repository is public (gh repo view); no GitHub token required or passed to the container"
    ;;
  private)
    token="$(resolve_gh_token)"
    [ -n "$token" ] || die "Repository is private and no GitHub token is available (set GH_TOKEN or GITHUB_TOKEN, or run gh auth login on the desktop)."
    log "Repository is private; token will be passed only to the one-off clone exec (never container env/image/state)"
    ;;
  *)
    if command -v gh >/dev/null 2>&1; then
      log "Could not determine repo visibility with gh; attempting public clone first"
    else
      log "gh CLI not found; attempting public clone first"
    fi
    ;;
esac

run_args=(
  -d
  --name "$name"
  --label "orca.recipe=${RECIPE_ID}"
  --label "orca.instance=${instance_id}"
  --security-opt no-new-privileges
  --cap-drop ALL
  --cpus 2
  --memory 4g
  --pids-limit 512
  --sysctl net.ipv4.ip_unprivileged_port_start=0
  --add-host host.docker.internal:host-gateway
  -p "${SSH_HOST}::22"
  -e "ORCA_SSH_PUBLIC_KEY=${pubkey}"
)

log "Starting container $name from $AUTH_IMAGE"
docker_nc run "${run_args[@]}" "$AUTH_IMAGE" >/dev/null
created="1"

docker_nc ps --format '{{.Names}}' | grep -Fxq "$name" || {
  docker_nc logs "$name" >&2 || true
  die "Container $name exited immediately; see its logs above"
}

port="$(container_port "$name")" || die "Could not read published SSH port for $name"
log "Container $name is listening on ${SSH_HOST}:${port}"

record_container_known_host "$name" "$port"
wait_for_ssh "$name" "$port" || die "SSH to $name on ${SSH_HOST}:${port} did not become ready"

if ! sync_repo_in_container "$name" ""; then
  if [ "$visibility" = "unknown" ]; then
    token="$(resolve_gh_token)"
    if [ -n "$token" ]; then
      log "Unauthenticated clone failed; retrying with one-off token via GIT_ASKPASS"
      sync_repo_in_container "$name" "$token" || die "Failed to sync repository in $name even with a GitHub token"
    else
      die "Failed to clone repository in $name; if it is private set GH_TOKEN or GITHUB_TOKEN"
    fi
  else
    die "Failed to sync repository in $name"
  fi
fi

emit_recipe_result "$port" "$name" "$instance_id"
success="1"
