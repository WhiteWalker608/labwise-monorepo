#!/bin/sh
# Nginx's default entrypoint runs this before starting the server. Printing the
# host URL here makes the app port discoverable from `docker compose up` logs
# alone, without requiring the README or `docker compose ps`.
set -eu

cat <<'EOF'

============================================================
  Labwise is ready

    Open the app:      http://localhost:3000
    API health check:  http://localhost:3000/api/config
    Demo Mode:         no API key or .env file required

  Port 3000 is the frontend. Port 8787 is the backend JSON API.
============================================================

EOF
