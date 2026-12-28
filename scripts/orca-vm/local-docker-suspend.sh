#!/usr/bin/env bash
# Orca suspend step: stop the workspace container. The container, its host
# keys, port mapping, and writable filesystem are retained across suspend.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

require_docker

payload="$(cat)"
resource_id="$(printf '%s' "$payload" | payload_resource_id)"
instance_id="$(printf '%s' "$payload" | payload_instance_id)"

if [ -z "$resource_id" ]; then
  [ -n "$instance_id" ] || die "No resourceId or instanceId in lifecycle payload"
  resource_id="$(container_name_for_instance "$instance_id")"
fi

container_exists "$resource_id" || die "Container '$resource_id' not found"
if container_running "$resource_id"; then
  # The random host port is released while stopped and may change on resume;
  # remove the matching endpoint entry now while the container key is readable.
  forget_container_known_host "$resource_id"
  docker_nc stop -t 10 "$resource_id" >/dev/null
  log "Stopped container $resource_id"
else
  log "Container $resource_id is already stopped"
fi

node_nc -e '
  const [id] = process.argv.slice(1);
  process.stdout.write(JSON.stringify({ ok: true, resourceId: id, state: "stopped" }) + "\n");
' "$resource_id"
