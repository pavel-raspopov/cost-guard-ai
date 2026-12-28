#!/usr/bin/env bash
# Orca destroy step: verify the container's host key against its known_hosts
# entry while it is still reachable, remove that endpoint's entry only if it
# matches, then remove the container with `docker rm -f`.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

require_cmd node
require_cmd ssh-keygen
require_docker

payload="$(cat)"
resource_id="$(printf '%s' "$payload" | payload_resource_id)"
instance_id="$(printf '%s' "$payload" | payload_instance_id)"
derived="0"

if [ -z "$resource_id" ]; then
  [ -n "$instance_id" ] || die "No resourceId or instanceId in lifecycle payload"
  resource_id="$(container_name_for_instance "$instance_id")"
  derived="1"
fi

if ! container_exists "$resource_id"; then
  if [ "$derived" = "1" ]; then
    die "No container '$resource_id' found for instance '$instance_id'"
  fi
  log "Container $resource_id is already gone"
  node_nc -e '
    const [id] = process.argv.slice(1);
    process.stdout.write(JSON.stringify({ ok: true, resourceId: id, removed: false }) + "\n");
  ' "$resource_id"
  exit 0
fi

name="$(container_name "$resource_id")"
forget_container_known_host "$name"

docker_nc rm -f "$name" >/dev/null
log "Removed container $name"

node_nc -e '
  const [id] = process.argv.slice(1);
  process.stdout.write(JSON.stringify({ ok: true, resourceId: id, removed: true }) + "\n");
' "$name"
