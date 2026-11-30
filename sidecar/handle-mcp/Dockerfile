# The handle-mcp sidecar: Nemlig search, orders and cart, exposed over
# streamable HTTP on localhost:8081 for the Node server only.
#
# handle-mcp is pinned to a commit. It uses Nemlig's private website API and
# can break any day: bump HANDLE_MCP_REF only after the contract tests pass.

FROM python:3.12-slim
# v1.12.1. The one place the version is pinned; HANDLE_MCP_REF in GitHub overrides it.
ARG HANDLE_MCP_REF=bcdd372b7c38869ef1399c8d9cd265d9d473c784
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/* \
 && pip install --no-cache-dir uv \
 && useradd --create-home app
USER app
ENV PATH=/home/app/.local/bin:$PATH
# handle-mcp itself, plus mcp-proxy to serve its stdio transport over HTTP.
# If handle-mcp gains a native HTTP transport, drop mcp-proxy and run it directly.
RUN uv tool install "git+https://github.com/NJohansen/handle-mcp@${HANDLE_MCP_REF}" \
 && uv tool install mcp-proxy
COPY --chown=app entrypoint.sh /home/app/entrypoint.sh
EXPOSE 8081
ENTRYPOINT ["/home/app/entrypoint.sh"]
