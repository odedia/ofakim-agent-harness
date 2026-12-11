#!/usr/bin/env bash
# Starts the deck + agent harness on http://localhost:8090
# Needs OPENAI_API_KEY in the environment, and JDK 21 or newer.
# Optional: PUBLIC_URL (the address phones use, for QR codes), DEMO_USER / DEMO_PASSWORD (the login through a tunnel).
set -euo pipefail
cd "$(dirname "$0")"
if [ -z "${JAVA_HOME:-}" ] && [ -d /opt/homebrew/opt/openjdk ]; then export JAVA_HOME=/opt/homebrew/opt/openjdk; fi
: "${OPENAI_API_KEY:?Set OPENAI_API_KEY first (export OPENAI_API_KEY=sk-...)}"
exec ./mvnw -q spring-boot:run
