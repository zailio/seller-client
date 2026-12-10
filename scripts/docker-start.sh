#!/bin/sh
# npm start → build the Docker image (runs `npm run build` inside) and start it on port 4800.
set -e
NAME=sellers-nextjs
PORT=4800
cd "$(dirname "$0")/.."

echo "[$NAME] building image..."
docker build -t "$NAME" .

docker rm -f "$NAME" >/dev/null 2>&1 || true

ENV_FILE=""
[ -f .env ] && ENV_FILE="--env-file .env"

echo "[$NAME] starting on http://localhost:$PORT"
# shellcheck disable=SC2086
docker run -d --name "$NAME" --restart unless-stopped -p "$PORT:$PORT" $ENV_FILE "$NAME" >/dev/null

echo "[$NAME] following logs (Ctrl+C stops following; the container keeps running)"
docker logs -f "$NAME"
