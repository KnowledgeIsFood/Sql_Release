#!/usr/bin/env bash
#
# Per-boot Cloud Agent start step for the Sql_Release environment.
# Starts the PostgreSQL cluster and waits until it is ready to serve queries.
# Must be idempotent (tolerate an already-running server) and return.

set -euo pipefail

CLUSTER_VER="$(pg_lsclusters -h | awk 'NR==1{print $1}')"
CLUSTER_NAME="$(pg_lsclusters -h | awk 'NR==1{print $2}')"

echo "==> Ensuring PostgreSQL cluster ${CLUSTER_VER}/${CLUSTER_NAME} is running ..."
sudo pg_ctlcluster "$CLUSTER_VER" "$CLUSTER_NAME" start 2>/dev/null || true

for _ in $(seq 1 30); do
  if pg_isready -q; then
    echo "==> PostgreSQL is ready."
    exit 0
  fi
  sleep 1
done

echo "!! PostgreSQL did not become ready in time." >&2
pg_isready || true
exit 1
