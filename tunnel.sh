#!/usr/bin/env bash
# Optional: lets phones reach the deck (the audience form, published pages) through a free Cloudflare quick tunnel.
# Prints a random https://xxxx.trycloudflare.com address. Needs cloudflared (brew install cloudflared).
# Through the tunnel the deck asks for a login: set DEMO_USER / DEMO_PASSWORD before ./run.sh.
set -euo pipefail
exec cloudflared tunnel --url http://localhost:8090
