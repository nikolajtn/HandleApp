#!/bin/sh
# Restores the Nemlig login, then serves handle-mcp over streamable HTTP.
#
# The login is created once on your own machine with
#   HANDLE_CONFIG_DIR=.local/nemlig uvx handle-mcp@1.12.1 login nemlig --from-env
# which writes the store's session (not the password) as nemlig.json. Saved as
# .local/nemlig/session locally and as the secret madplan-nemlig-session in the
# cloud, it is mounted read-only at /secrets/nemlig/session.
#
# handle-mcp reads ~/.config/handle-mcp/nemlig.json and refuses it unless only its
# owner can read it, so the copy is chmod 600. It never rewrites a session file;
# a nemlig session lasts about a year, then log in again and update the secret.
set -eu

SESSION_PATH="${HANDLE_MCP_SESSION_PATH:-$HOME/.config/handle-mcp/nemlig.json}"

if [ -d /secrets/nemlig ] && [ ! -x /secrets/nemlig ]; then
  echo "entrypoint: cannot open /secrets/nemlig as $(id -un); make the mounted folder readable to the container" >&2
  exit 1
fi

if [ -f /secrets/nemlig/session ]; then
  if [ ! -r /secrets/nemlig/session ]; then
    echo "entrypoint: /secrets/nemlig/session is not readable by $(id -un); make the mounted file readable to the container" >&2
    exit 1
  fi
  mkdir -p "$(dirname "$SESSION_PATH")"
  chmod 700 "$(dirname "$SESSION_PATH")"
  (umask 077 && cp /secrets/nemlig/session "$SESSION_PATH")
  chmod 600 "$SESSION_PATH"
else
  echo "entrypoint: no Nemlig login at /secrets/nemlig/session; search and orders will fail" >&2
fi

# Bind to localhost only: the Node container is the sidecar's only client.
exec mcp-proxy --host "${HOST:-127.0.0.1}" --port "${PORT:-8081}" -- handle-mcp --no-telemetry
