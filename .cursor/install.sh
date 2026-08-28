#!/usr/bin/env bash
#
# Idempotent Cloud Agent install step for the Sql_Release environment.
# Installs the SQL toolchain (PostgreSQL + SQLite), provisions a local dev
# database owned by the OS user, and applies the repo schema.
#
# This script must be safe to run repeatedly and must terminate.

set -euo pipefail

DB_NAME="${SQL_RELEASE_DB:-sql_release_dev}"
OS_USER="$(id -un)"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "==> Installing SQL toolchain (PostgreSQL, SQLite) ..."
export DEBIAN_FRONTEND=noninteractive
sudo apt-get update -y
sudo apt-get install -y --no-install-recommends \
  postgresql \
  postgresql-client \
  sqlite3

# Detect the installed PostgreSQL cluster (version/name), created by the package.
CLUSTER_VER="$(pg_lsclusters -h | awk 'NR==1{print $1}')"
CLUSTER_NAME="$(pg_lsclusters -h | awk 'NR==1{print $2}')"
echo "==> Detected PostgreSQL cluster ${CLUSTER_VER}/${CLUSTER_NAME}"

echo "==> Starting PostgreSQL cluster (needed to provision the dev database) ..."
sudo pg_ctlcluster "$CLUSTER_VER" "$CLUSTER_NAME" start 2>/dev/null || true

# Wait until the server accepts connections.
for _ in $(seq 1 30); do
  if sudo -u postgres pg_isready -q; then break; fi
  sleep 1
done
sudo -u postgres pg_isready

echo "==> Provisioning local role '${OS_USER}' (peer auth, no password) ..."
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='${OS_USER}'" | grep -q 1; then
  sudo -u postgres psql -c "CREATE ROLE \"${OS_USER}\" LOGIN SUPERUSER;"
fi

echo "==> Provisioning dev database '${DB_NAME}' ..."
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
  sudo -u postgres createdb -O "${OS_USER}" "${DB_NAME}"
fi

if [ -f "${REPO_ROOT}/db/schema.sql" ]; then
  echo "==> Applying db/schema.sql (idempotent) ..."
  psql -v ON_ERROR_STOP=1 -d "${DB_NAME}" -f "${REPO_ROOT}/db/schema.sql"
fi

echo "==> Install complete. Connect with: psql -d ${DB_NAME}"
