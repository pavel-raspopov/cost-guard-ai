#!/usr/bin/env bash
# Orca resume step: start the workspace container, verify/refresh its
# known_hosts entry for the published endpoint, and re-emit fresh SSH recipe
# connection JSON (the port may be re-read after start).
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

require_cmd node
require_cmd ssh
require_cmd ssh-keygen
require_docker

payload="$(cat)"
resource_id="$(printf '%s' "$payload" | payload_resource_id)"
instance_id="$(printf '%s' "$payload" | payload_instance_id)"

if [ -z "$resource_id" ]; then
  [ -n "$instance_id" ] || die "No resourceId or instanceId in lifecycle payload"
  resource_id="$(container_name_for_instance "$instance_id")"
fi

container_exists "$resource_id" || die "Container '$resource_id' not found"
name="$(container_name "$resource_id")"
old_port=""
old_fields=""

if ! container_running "$name"; then
  # Docker Desktop may publish a fresh random host port when a stopped
  # container starts again; remember the old endpoint + key so the stale
  # known_hosts entry can be removed after verifying it is this container.
  old_port="$(container_port "$name" 2>/dev/null || true)"
  old_fields="$(container_host_key "$name" 2>/dev/null || true)"
  docker_nc start "$name" >/dev/null
  log "Started container $name"
else
  log "Container $name is already running"
fi

port="$(container_port "$name")" || die "Could not read published SSH port for $name"
new_endpoint="$(known_hosts_endpoint "$SSH_HOST" "$port")"
if [ -n "$old_port" ] && [ -n "$old_fields" ]; then
  old_endpoint="$(known_hosts_endpoint "$SSH_HOST" "$old_port")"
  if [ "$old_endpoint" != "$new_endpoint" ]; then
    read -r old_key_type old_key_data <<<"$old_fields"
    known_hosts_remove_if_matches "$old_endpoint" "$old_key_type" "$old_key_data"
  fi
fi
record_container_known_host "$name" "$port"
wait_for_ssh "$name" "$port" || die "SSH to $name on ${SSH_HOST}:${port} did not become ready"

if [ -z "$instance_id" ]; then
  instance_id="$(docker_nc inspect --format '{{index .Config.Labels "orca.instance"}}' "$name" 2>/dev/null || true)"
fi

emit_recipe_result "$port" "$name" "$instance_id"
