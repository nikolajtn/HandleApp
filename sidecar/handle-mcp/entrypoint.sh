#!/bin/sh
# Restores the Nemlig login, then serves handle-mcp over streamable HTTP.
#
# The login is created once on your own machine with
#   uvx --from git+https://github.com/NJohansen/handle-mcp handle-mcp login nemlig
# and stored in Secret Manager. Where handle-mcp keeps that login, and whether
# it rewrites it on refresh, is still to be checked (README checklist). Until
# then: set HANDLE_MCP_SESSION_PATH to the file handle-mcp reads, and the
# secret mounted at /secrets/nemlig/session is copied there on every start.
set -eu

if [ -n "${HANDLE_MCP_SESSION_PATH:-}" ] && [ -f /secrets/nemlig/session ]; then
  mkdir -p "$(dirname "$HANDLE_MCP_SESSION_PATH")"
  cp /secrets/nemlig/session "$HANDLE_MCP_SESSION_PATH"
fi

# Bind to localhost only: the Node container is the sidecar's only client.
exec mcp-proxy --host "${HOST:-127.0.0.1}" --port "${PORT:-8081}" -- handle-mcp
