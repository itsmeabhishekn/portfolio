#!/usr/bin/env bash
# Pull main and rebuild the Throttle Club room server on the API host (EC2), next to squat-api.
# nginx needs deploy/nginx/ installed once (see the README, Throttle Club rooms).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
COMPOSE=(compose -f "$ROOT/deploy/throttle-rooms/docker-compose.yml")
HEALTH_URL="http://127.0.0.1:3002/health"

cd "$ROOT"

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo "Repo has uncommitted changes. Commit or stash them, then retry." >&2
  git status --porcelain --untracked-files=no >&2
  exit 1
fi

if [[ "${SKIP_PULL:-}" != "1" ]]; then
  git pull --ff-only
fi
# The game is a submodule; its server/ folder is what gets built.
if ! git submodule update --init throttle; then
  echo "Could not fetch the throttle submodule. This machine needs read access to" >&2
  echo "github.com/itsmeabhishekn/Throttle-club (see the README, Throttle Club rooms)." >&2
  exit 1
fi

echo "Deploying rooms from throttle $(git -C throttle rev-parse --short HEAD)"

docker_bin() {
  if docker info >/dev/null 2>&1; then
    echo docker
  elif sudo -n docker info >/dev/null 2>&1; then
    echo "sudo docker"
  else
    echo "Cannot talk to Docker. Add this user to the docker group or use sudo." >&2
    exit 1
  fi
}
DOCKER="$(docker_bin)"

# shellcheck disable=SC2086
$DOCKER "${COMPOSE[@]}" up -d --build --remove-orphans

echo "Waiting for $HEALTH_URL"
for _ in $(seq 1 20); do
  if curl -sf "$HEALTH_URL" >/dev/null; then
    echo "throttle-rooms is up: $(curl -s "$HEALTH_URL")"
    exit 0
  fi
  sleep 2
done

echo "throttle-rooms did not become healthy. Recent logs:" >&2
# shellcheck disable=SC2086
$DOCKER "${COMPOSE[@]}" logs --tail 60 throttle-rooms >&2
exit 1
