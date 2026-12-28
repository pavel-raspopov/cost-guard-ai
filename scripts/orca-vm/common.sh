#!/usr/bin/env bash
# Shared helpers for the Orca local-docker recipe scripts (run on the desktop
# through Git Bash). Every script keeps stdout for ONE final JSON object;
# progress and errors always go to stderr.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
STATE_FILE="${LOCAL_DOCKER_STATE_FILE:-$SCRIPT_DIR/local-docker-state.json}"

log() { printf '[local-docker] %s\n' "$*" >&2; }
die() {
  printf '[local-docker] ERROR: %s\n' "$*" >&2
  exit 1
}

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "Required command '$1' not found on PATH"
}

require_docker() {
  require_cmd docker
  docker version >/dev/null 2>&1 || die "Docker Desktop is not running (docker version failed). Start Docker Desktop and retry."
}

# Git Bash/MSYS rewrites arguments that look like POSIX paths before handing
# them to native Windows binaries (docker.exe, node.exe). Container-side paths
# (/workspace/..., /etc/ssh/...) must survive untouched; host-side paths passed
# to node.exe use native_path.
native_path() {
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -m "$1"
  else
    printf '%s' "$1"
  fi
}

docker_nc() {
  MSYS_NO_PATHCONV=1 docker "$@"
}

node_nc() {
  MSYS_NO_PATHCONV=1 node "$@"
}

repo_root_win() {
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -m "$REPO_ROOT"
  elif (cd "$REPO_ROOT" && pwd -W >/dev/null 2>&1); then
    (cd "$REPO_ROOT" && pwd -W)
  else
    printf '%s' "$REPO_ROOT"
  fi
}

state_get() { # key [fallback]
  local key="$1" fallback="${2:-}" value state_native
  if [ -f "$STATE_FILE" ]; then
    state_native="$(native_path "$STATE_FILE")"
    value="$(node_nc -e '
      const fs = require("node:fs");
      const [file, key] = process.argv.slice(1);
      try {
        const data = JSON.parse(fs.readFileSync(file, "utf8"));
        const value = data[key];
        if (value !== undefined && value !== null) process.stdout.write(String(value));
      } catch {}
    ' "$state_native" "$key")"
    if [ -n "$value" ]; then
      printf '%s' "$value"
      return 0
    fi
  fi
  printf '%s' "$fallback"
}

state_set() { # key value
  local key="$1" value="$2" state_native
  state_native="$(native_path "$STATE_FILE")"
  node_nc -e '
    const fs = require("node:fs");
    const [file, key, value] = process.argv.slice(1);
    let data = {};
    try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
    data[key] = value;
    fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  ' "$state_native" "$key" "$value"
}

resolve_value() { # ENV_NAME stateKey fallback
  local env_name="$1" state_key="$2" fallback="${3:-}" from_env
  from_env="${!env_name:-}"
  if [ -n "$from_env" ]; then
    printf '%s' "$from_env"
    return 0
  fi
  state_get "$state_key" "$fallback"
}

RECIPE_ID="${ORCA_RECIPE_ID:-local-docker}"
BASE_IMAGE="$(resolve_value LOCAL_DOCKER_BASE_IMAGE baseImage costguard-orca-local-docker-base:latest)"
AUTH_IMAGE="$(resolve_value LOCAL_DOCKER_AUTH_IMAGE authImage costguard-orca-local-docker-auth:latest)"
SSH_HOST="$(resolve_value LOCAL_DOCKER_SSH_HOST sshHost 127.0.0.1)"
SSH_USERNAME="$(resolve_value LOCAL_DOCKER_SSH_USERNAME sshUsername orca)"
REMOTE_PROJECT_ROOT="$(resolve_value LOCAL_DOCKER_PROJECT_ROOT projectRoot /workspace/cost-guard-ai)"
CONTAINER_PREFIX="$(resolve_value LOCAL_DOCKER_CONTAINER_PREFIX containerPrefix orca-local-docker)"
REPO_REF="$(resolve_value LOCAL_DOCKER_REPO_REF repoRef main)"
KNOWN_HOSTS_FILE="${LOCAL_DOCKER_KNOWN_HOSTS:-$HOME/.ssh/known_hosts}"

KEY_REL="$(resolve_value LOCAL_DOCKER_SSH_KEY sshKeyPath scripts/orca-vm/local-docker-ssh-key)"
case "$KEY_REL" in
  /*|[A-Za-z]:/*) SSH_KEY_POSIX="$KEY_REL" ;;
  *) SSH_KEY_POSIX="$REPO_ROOT/$KEY_REL" ;;
esac

REPO_URL="$(resolve_value LOCAL_DOCKER_REPO_URL repoUrl "")"
if [ -z "$REPO_URL" ] && [ -n "${ORCA_REPO_URL:-}" ]; then
  REPO_URL="$ORCA_REPO_URL"
fi
if [ -z "$REPO_URL" ]; then
  REPO_URL="$(git -C "$REPO_ROOT" remote get-url origin 2>/dev/null || true)"
fi
case "$REPO_URL" in
  git@*:*)
    _host="${REPO_URL#git@}"
    _host="${_host%%:*}"
    _path="${REPO_URL#*:}"
    REPO_URL="https://${_host}/${_path}"
    ;;
esac

sanitize_component() {
  local value
  value="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9_.-]+/-/g; s/^-+//; s/-+$//')"
  printf '%s' "${value:-x}"
}

container_name_for_instance() {
  local instance="$1" prefix part
  prefix="$(sanitize_component "$CONTAINER_PREFIX")"
  part="$(sanitize_component "$instance" | cut -c1-48)"
  printf '%s-%s' "$prefix" "$part"
}

ensure_ssh_key() {
  mkdir -p "$(dirname "$SSH_KEY_POSIX")"
  if [ ! -f "$SSH_KEY_POSIX" ] || [ ! -f "$SSH_KEY_POSIX.pub" ]; then
    log "Generating repo-local SSH key at $SSH_KEY_POSIX"
    ssh-keygen -q -t ed25519 -N '' -C 'orca-local-docker' -f "$SSH_KEY_POSIX"
  fi
  chmod 600 "$SSH_KEY_POSIX" 2>/dev/null || true
  chmod 644 "$SSH_KEY_POSIX.pub" 2>/dev/null || true
}

ssh_pubkey() {
  tr -d '\r\n' < "$SSH_KEY_POSIX.pub"
}

identity_file_for_orca() {
  case "$SSH_KEY_POSIX" in
    [A-Za-z]:/*) printf '%s' "$SSH_KEY_POSIX" ;;
    /*) cygpath -m "$SSH_KEY_POSIX" 2>/dev/null || printf '%s' "$SSH_KEY_POSIX" ;;
    *) printf '%s' "$SSH_KEY_POSIX" ;;
  esac
}

container_exists() {
  docker_nc inspect "$1" >/dev/null 2>&1
}

container_running() {
  [ "$(docker_nc inspect --format '{{.State.Running}}' "$1" 2>/dev/null || true)" = "true" ]
}

container_name() {
  docker_nc inspect --format '{{.Name}}' "$1" 2>/dev/null | sed 's|^/||'
}

container_port() {
  local name="$1" mapping
  mapping="$(docker_nc port "$name" 22/tcp 2>/dev/null | head -n 1 || true)"
  if [ -z "$mapping" ]; then
    mapping="$(docker_nc inspect --format '{{(index (index .NetworkSettings.Ports "22/tcp") 0).HostPort}}' "$name" 2>/dev/null || true)"
    [ -n "$mapping" ] || return 1
    printf '%s' "$mapping"
    return 0
  fi
  printf '%s' "${mapping##*:}"
}

check_image_entrypoint() {
  local image="$1" ep
  ep="$(docker_nc image inspect "$image" --format '{{json .Config.Entrypoint}}' 2>/dev/null || true)"
  case "$ep" in
    *orca-docker-ssh-entrypoint*) ;;
    *)
      die "Image '$image' does not use /usr/local/bin/orca-docker-ssh-entrypoint as its entrypoint (got: ${ep:-<missing>}). Rebuild the base image or commit the auth image with --change='ENTRYPOINT [\"/usr/local/bin/orca-docker-ssh-entrypoint\"]'."
      ;;
  esac
}

wait_for_container_host_key() { # container -> "keytype keydata"
  local name="$1" pub key_type key_data i=0
  while [ "$i" -lt 200 ]; do
    pub="$(docker_nc exec "$name" cat /home/orca/.ssh/ssh_host_ed25519_key.pub 2>/dev/null | tr -d '\r' || true)"
    if [ -n "$pub" ]; then
      read -r key_type key_data _ <<<"$pub"
      if [ -n "$key_type" ] && [ -n "$key_data" ]; then
        printf '%s %s' "$key_type" "$key_data"
        return 0
      fi
    fi
    sleep 0.1
    i=$((i + 1))
  done
  return 1
}

# Read the container's public host key for destroy even when the container is
# stopped (docker cp works on a stopped container; docker exec does not).
container_host_key() { # container -> "keytype keydata"
  local name="$1" pub key_type key_data tmp_dir tmp_file tmp_native
  if container_running "$name"; then
    wait_for_container_host_key "$name"
    return $?
  fi
  tmp_dir="$(mktemp -d)"
  tmp_file="$tmp_dir/ssh_host_ed25519_key.pub"
  tmp_native="$(native_path "$tmp_file")"
  if docker_nc cp "$name:/home/orca/.ssh/ssh_host_ed25519_key.pub" "$tmp_native" >/dev/null 2>&1; then
    pub="$(tr -d '\r' < "$tmp_file" || true)"
    rm -f "$tmp_file"
    rmdir "$tmp_dir" 2>/dev/null || true
    read -r key_type key_data _ <<<"$pub"
    if [ -n "$key_type" ] && [ -n "$key_data" ]; then
      printf '%s %s' "$key_type" "$key_data"
      return 0
    fi
  else
    rm -f "$tmp_file"
    rmdir "$tmp_dir" 2>/dev/null || true
  fi
  return 1
}

known_hosts_endpoint() {
  local host="$1" port="$2"
  if [ "$port" = "22" ]; then
    printf '%s' "$host"
  else
    printf '[%s]:%s' "$host" "$port"
  fi
}

known_hosts_has_endpoint() {
  [ -f "$KNOWN_HOSTS_FILE" ] && ssh-keygen -F "$1" -f "$KNOWN_HOSTS_FILE" >/dev/null 2>&1
}

known_hosts_upsert() { # endpoint key_type key_data
  local endpoint="$1" key_type="$2" key_data="$3"
  mkdir -p "$(dirname "$KNOWN_HOSTS_FILE")"
  touch "$KNOWN_HOSTS_FILE"
  if known_hosts_has_endpoint "$endpoint"; then
    if ssh-keygen -F "$endpoint" -f "$KNOWN_HOSTS_FILE" 2>/dev/null | grep -Fq " $key_type $key_data"; then
      log "known_hosts entry for $endpoint already matches the container host key"
      return 0
    fi
    log "Replacing stale known_hosts entry for $endpoint"
    ssh-keygen -R "$endpoint" -f "$KNOWN_HOSTS_FILE" >/dev/null 2>&1 || true
    rm -f "$KNOWN_HOSTS_FILE.old"
  fi
  printf '%s %s %s\n' "$endpoint" "$key_type" "$key_data" >> "$KNOWN_HOSTS_FILE"
  log "Recorded $key_type host key for $endpoint in $KNOWN_HOSTS_FILE"
}

known_hosts_remove_if_matches() { # endpoint key_type key_data
  local endpoint="$1" key_type="$2" key_data="$3"
  [ -f "$KNOWN_HOSTS_FILE" ] || return 0
  if ssh-keygen -F "$endpoint" -f "$KNOWN_HOSTS_FILE" 2>/dev/null | grep -Fq " $key_type $key_data"; then
    ssh-keygen -R "$endpoint" -f "$KNOWN_HOSTS_FILE" >/dev/null 2>&1 || true
    rm -f "$KNOWN_HOSTS_FILE.old"
    log "Removed known_hosts entry for $endpoint"
  else
    log "Keeping known_hosts entry for $endpoint (does not match the container)"
  fi
}

forget_container_known_host() { # container (running or stopped)
  local name="$1" port fields key_type key_data
  port="$(container_port "$name" 2>/dev/null || true)"
  [ -n "$port" ] || return 0
  fields="$(container_host_key "$name" 2>/dev/null || true)"
  [ -n "$fields" ] || return 0
  read -r key_type key_data <<<"$fields"
  known_hosts_remove_if_matches "$(known_hosts_endpoint "$SSH_HOST" "$port")" "$key_type" "$key_data"
}

record_container_known_host() { # container port
  local name="$1" port="$2" fields key_type key_data endpoint
  fields="$(wait_for_container_host_key "$name")" || die "Timed out waiting for the SSH host key inside $name"
  read -r key_type key_data <<<"$fields"
  endpoint="$(known_hosts_endpoint "$SSH_HOST" "$port")"
  known_hosts_upsert "$endpoint" "$key_type" "$key_data"
}

wait_for_ssh() { # container port
  local name="$1" port="$2" attempt=0
  while [ "$attempt" -lt 60 ]; do
    if ssh -i "$SSH_KEY_POSIX" -p "$port" \
        -o IdentitiesOnly=yes \
        -o BatchMode=yes \
        -o StrictHostKeyChecking=yes \
        -o UserKnownHostsFile="$KNOWN_HOSTS_FILE" \
        -o ConnectTimeout=3 \
        "${SSH_USERNAME}@${SSH_HOST}" 'exit 0' >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.5
    attempt=$((attempt + 1))
  done
  docker_nc logs "$name" >&2 || true
  return 1
}

resolve_gh_token() {
  local token="${GH_TOKEN:-${GITHUB_TOKEN:-}}"
  if [ -z "$token" ] && command -v gh >/dev/null 2>&1; then
    token="$(gh auth token 2>/dev/null || true)"
  fi
  printf '%s' "$token"
}

repo_visibility() { # prints public | private | unknown
  local visibility=""
  if command -v gh >/dev/null 2>&1; then
    visibility="$(gh repo view --json visibility --jq .visibility 2>/dev/null || true)"
  fi
  case "$(printf '%s' "$visibility" | tr '[:upper:]' '[:lower:]')" in
    public) printf 'public' ;;
    private|internal) printf 'private' ;;
    *) printf 'unknown' ;;
  esac
}

sync_repo_in_container() { # container [token]
  local name="$1" token="${2:-}"
  local -a env_args=(
    -e "PROJECT_ROOT=$REMOTE_PROJECT_ROOT"
    -e "REPO_URL=$REPO_URL"
    -e "REPO_REF=$REPO_REF"
  )
  if [ -n "$token" ]; then
    env_args+=(-e "GH_TOKEN=$token")
  fi
  docker_nc exec -i "${env_args[@]}" "$name" bash -s >&2 <<'REMOTE_SYNC'
set -euo pipefail
export GIT_TERMINAL_PROMPT=0
askpass="$(mktemp)"
cleanup_askpass() { rm -f "$askpass"; }
trap cleanup_askpass EXIT
cat > "$askpass" <<'ASKPASS_EOF'
#!/bin/sh
case "$1" in
  Username*) printf '%s\n' "x-access-token" ;;
  Password*) printf '%s\n' "${GH_TOKEN:-}" ;;
  *) printf '\n' ;;
esac
ASKPASS_EOF
chmod 700 "$askpass"
export GIT_ASKPASS="$askpass"
mkdir -p "$(dirname "$PROJECT_ROOT")"
if [ ! -d "$PROJECT_ROOT/.git" ]; then
  git clone "$REPO_URL" "$PROJECT_ROOT"
else
  git -C "$PROJECT_ROOT" remote set-url origin "$REPO_URL"
fi
cd "$PROJECT_ROOT"
git fetch origin "$REPO_REF"
git checkout -B "$REPO_REF" FETCH_HEAD
rm -f "$askpass"
trap - EXIT
REMOTE_SYNC
}

emit_recipe_result() { # port resource_id instance_id
  local port="$1" resource_id="$2" instance_id="$3" identity_file label
  identity_file="$(identity_file_for_orca)"
  label="${LOCAL_DOCKER_LABEL:-local-docker}"
  node_nc -e '
    const [label, host, port, username, identityFile, projectRoot, resourceId, instanceId, containerName] = process.argv.slice(1);
    const target = { label, host, port: Number(port), username, identityFile, identitiesOnly: true };
    const result = {
      schemaVersion: 1,
      connection: { type: "ssh", projectRoot, target },
      userData: {
        provider: "local-docker",
        resourceId,
        instanceId,
        containerName,
        port: Number(port)
      }
    };
    process.stdout.write(JSON.stringify(result) + "\n");
  ' "$label" "$SSH_HOST" "$port" "$SSH_USERNAME" "$identity_file" "$REMOTE_PROJECT_ROOT" "$resource_id" "$instance_id" "$resource_id"
}

payload_resource_id() {
  node_nc -e '
    let raw = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (raw += chunk));
    process.stdin.on("end", () => {
      try {
        const payload = JSON.parse(raw);
        const id = payload?.recipeResult?.userData?.resourceId;
        if (id) process.stdout.write(String(id));
      } catch {}
    });
  '
}

payload_instance_id() {
  node_nc -e '
    let raw = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (raw += chunk));
    process.stdin.on("end", () => {
      try {
        const payload = JSON.parse(raw);
        const id = payload?.instanceId ?? payload?.recipeResult?.userData?.instanceId;
        if (id) process.stdout.write(String(id));
      } catch {}
    });
  '
}
