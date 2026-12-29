#!/usr/bin/env bash
set -euo pipefail

STACK_DIRS=(
  "$HOME/postgresdb"
  "$HOME/qdrant"
  "$HOME/valkey"
)

action="${1:-}"

case "$action" in
  up|start)
    for dir in "${STACK_DIRS[@]}"; do
      echo "=== starting $dir ==="
      docker compose --project-directory "$dir" -f "$dir/docker-compose.yml" up -d
    done
    ;;
  down|stop)
    for dir in "${STACK_DIRS[@]}"; do
      echo "=== stopping $dir ==="
      docker compose --project-directory "$dir" -f "$dir/docker-compose.yml" down
    done
    ;;
  status|ps)
    for dir in "${STACK_DIRS[@]}"; do
      echo "=== status $dir ==="
      docker compose --project-directory "$dir" -f "$dir/docker-compose.yml" ps
    done
    ;;
  *)
    echo "usage: $0 {up|down|status}" >&2
    exit 1
    ;;
esac
