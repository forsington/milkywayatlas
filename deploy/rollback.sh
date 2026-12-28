#!/usr/bin/env bash
# Start the release before the current one again (or the one named), with its own viewer and image.
#   deploy/rollback.sh             the previous release
#   deploy/rollback.sh <release>   a named one (deploy/rollback.sh --status lists them)
#   deploy/rollback.sh --beta ...  the same for the beta site (deploy.sh --beta)
# Each release reads its own data folder on the server (data/ before 2.0, data-2.0/ for 2.0): a rollback starts the
# earlier release on its own data, which no later deploy changed.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . deploy/.env; set +a
: "${ATLAS_SSH:?}" "${ATLAS_REMOTE_DIR:?}" "${ATLAS_BIND:?}"
NAME=milkywayatlas DIR=$ATLAS_REMOTE_DIR BIND=$ATLAS_BIND PARENT=.
if [ "${1:-}" = --beta ]; then
  shift
  NAME=stardb-beta DIR=$ATLAS_REMOTE_DIR/beta PARENT=..
  BIND=${ATLAS_BETA_BIND:-${ATLAS_BIND%:*}:$((${ATLAS_BIND##*:} + 1))}
fi
cmd="rollback ${1:-}"
[ "${1:-}" = "--status" ] && cmd=status
ssh "$ATLAS_SSH" "ATLAS_NAME='$NAME' ATLAS_DATA_PARENT='$PARENT' ATLAS_BIND='$BIND' ATLAS_PROXY_CONTAINER='${ATLAS_PROXY_CONTAINER:-}' ATLAS_DATA_ORIGIN='$(printf '%s' "${ATLAS_DATA_URL:-}" | sed -E 's|^(https://[^/]+).*|\1|')' bash $DIR/remote.sh $cmd"
