#!/usr/bin/env bash
# Hand-run step 6 (auth snapshot). The interactive OpenCode login is a
# CHECKPOINT the agent cannot drive:
#   bash scripts/orca-vm/local-docker-auth.sh start
#   docker exec -it orca-local-docker-auth opencode auth login   # owner, own terminal
#   bash scripts/orca-vm/local-docker-auth.sh verify             # exits 0 only if authenticated
#   bash scripts/orca-vm/local-docker-auth.sh commit             # verifies, strips host keys, commits auth image, removes container
# stdout always contains exactly one JSON object; progress goes to stderr.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

require_cmd node
require_cmd ssh-keygen
require_docker

auth_container_name="$(sanitize_component "${CONTAINER_PREFIX}-auth")"
action="${1:-help}"

verify_auth_in_container() {
  local json
  json="$(docker_nc exec "$auth_container_name" opencode auth list --format json --standalone 2>/dev/null)" ||
    die "Could not run 'opencode auth list --format json --standalone' inside $auth_container_name"
  printf '%s' "$json" | node_nc -e '
    let raw = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (raw += chunk));
    process.stdin.on("end", () => {
      try {
        const list = JSON.parse(raw);
        const authed = Array.isArray(list) && list.some(
          (item) => Array.isArray(item.connections) && item.connections.length > 0,
        );
        if (!authed) {
          console.error("[local-docker] OpenCode is NOT authenticated inside " + process.argv[1]);
          process.exit(1);
        }
        const integrations = list
          .filter((item) => Array.isArray(item.connections) && item.connections.length > 0)
          .map((item) => item.name || item.id);
        process.stdout.write(JSON.stringify({ authenticated: true, integrations }) + "\n");
      } catch (error) {
        console.error("[local-docker] Could not parse opencode auth list JSON: " + error.message);
        process.exit(1);
      }
    });
  ' "$auth_container_name"
}

case "$action" in
  start)
    docker_nc image inspect "$BASE_IMAGE" >/dev/null 2>&1 ||
      die "Base image '$BASE_IMAGE' not found. Run: bash scripts/orca-vm/local-docker-base.sh"
    check_image_entrypoint "$BASE_IMAGE"
    ensure_ssh_key
    pubkey="$(ssh_pubkey)"
    if container_exists "$auth_container_name"; then
      if ! container_running "$auth_container_name"; then
        docker_nc start "$auth_container_name" >/dev/null
      fi
      log "Reusing existing auth container $auth_container_name"
    else
      log "Creating auth container $auth_container_name from $BASE_IMAGE"
      docker_nc run -d \
        --name "$auth_container_name" \
        --label "orca.recipe=${RECIPE_ID}" \
        --label "orca.role=auth" \
        --security-opt no-new-privileges \
        --cap-drop ALL \
        --cpus 2 \
        --memory 4g \
        --pids-limit 512 \
        --sysctl net.ipv4.ip_unprivileged_port_start=0 \
        --add-host host.docker.internal:host-gateway \
        -e "ORCA_SSH_PUBLIC_KEY=${pubkey}" \
        "$BASE_IMAGE" >/dev/null
    fi
    login_command="docker exec -it ${auth_container_name} opencode auth login"
    next_command="bash ./scripts/orca-vm/local-docker-auth.sh commit"
    printf '%s\n' \
      "[local-docker] Auth container $auth_container_name is running." \
      "[local-docker] In YOUR OWN terminal run the interactive OpenCode login:" \
      "[local-docker]   $login_command" \
      "[local-docker] When it finishes, run:" \
      "[local-docker]   $next_command" >&2
    node_nc -e '
      const [container, loginCommand, verifyCommand, commitCommand] = process.argv.slice(1);
      process.stdout.write(JSON.stringify({ container, loginCommand, verifyCommand, commitCommand }) + "\n");
    ' "$auth_container_name" "$login_command" "bash ./scripts/orca-vm/local-docker-auth.sh verify" "$next_command"
    ;;
  verify)
    container_exists "$auth_container_name" || die "Auth container '$auth_container_name' does not exist. Run start first."
    if ! container_running "$auth_container_name"; then
      docker_nc start "$auth_container_name" >/dev/null
    fi
    verify_auth_in_container
    ;;
  commit)
    container_exists "$auth_container_name" || die "Auth container '$auth_container_name' does not exist. Run start first."
    if ! container_running "$auth_container_name"; then
      docker_nc start "$auth_container_name" >/dev/null
    fi
    verify_auth_in_container >/dev/null
    log "OpenCode login verified; stripping per-container SSH host keys and authorized_keys before commit"
    docker_nc exec "$auth_container_name" bash -lc \
      'rm -f /home/orca/.ssh/ssh_host_ed25519_key /home/orca/.ssh/ssh_host_ed25519_key.pub /home/orca/.ssh/sshd.pid /home/orca/.ssh/authorized_keys /home/orca/.bash_history' >/dev/null
    # Force the runtime entrypoint back to sshd even if the container was
    # started from an interactive shell.
    log "Committing $auth_container_name as $AUTH_IMAGE"
    docker_nc commit \
      --change='ENTRYPOINT ["/usr/local/bin/orca-docker-ssh-entrypoint"]' \
      "$auth_container_name" "$AUTH_IMAGE" >/dev/null
    check_image_entrypoint "$AUTH_IMAGE"
    docker_nc rm -f "$auth_container_name" >/dev/null
    state_set authImage "$AUTH_IMAGE"
    state_set authSourceImage "$BASE_IMAGE"
    log "Removed auth container $auth_container_name"
    cat "$STATE_FILE"
    ;;
  help|-h|--help)
    printf '%s\n' "Usage: bash scripts/orca-vm/local-docker-auth.sh <start|verify|commit>" >&2
    node_nc -e 'process.stdout.write(JSON.stringify({ actions: ["start", "verify", "commit"] }) + "\n");'
    ;;
  *)
    die "Unknown auth action '$action' (use start, verify, or commit)"
    ;;
esac
