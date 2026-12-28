#!/usr/bin/env bash
# Run on the server, with sudo, to put StarDB behind the existing Caddy:
#   sudo ~/milkywayatlas/install-caddy.sh
#   sudo ~/milkywayatlas/beta/install-caddy.sh --beta    the beta site's block only (deploy.sh --beta)
# deploy.sh copies this file and caddy.env (the settings) beside each other in the milkywayatlas folder (for the
# beta, in milkywayatlas/beta). The production block and the beta block are separate: each run changes only its own.
# It backs up the Caddyfile, takes out any block an earlier run of this script added (also under the old
# name, mw3d), appends the site block, validates, reloads Caddy gracefully, and puts the backup back if
# validation or the reload fails. ATLAS_OLD_DOMAINS, the site's earlier names, redirect to ATLAS_DOMAIN.
# Running it twice changes nothing.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
BETA=no
case "${1:-}" in
  --beta) BETA=yes ;;
  "") ;;
  *) echo "usage: install-caddy.sh [--beta]" >&2; exit 2 ;;
esac
[ "$(id -u)" = 0 ] || { echo "run with sudo: sudo $0 $*" >&2; exit 1; }
[ -f "$HERE/caddy.env" ] || { echo "$HERE/caddy.env missing: run deploy.sh first" >&2; exit 1; }
. "$HERE/caddy.env"
: "${ATLAS_PROXY_CONTAINER:?}" "${ATLAS_CADDYFILE:?}"
IN=${ATLAS_CADDYFILE_IN_CONTAINER:-/etc/caddy/Caddyfile}
CF=$ATLAS_CADDYFILE
C=$ATLAS_PROXY_CONTAINER
if [ "$BETA" = yes ]; then
  # the beta: one name, no redirects, kept out of search engines
  : "${ATLAS_BETA_DOMAIN:?run deploy.sh --beta first}" "${ATLAS_BETA_BIND:?run deploy.sh --beta first}"
  DOMAIN=$ATLAS_BETA_DOMAIN BIND=$ATLAS_BETA_BIND OLD="" LABEL=stardb-beta
  NAMES=$DOMAIN
  MARK='^# stardb-beta [(]added .* by install-caddy[.]sh[)]$'
else
  : "${ATLAS_DOMAIN:?}" "${ATLAS_BIND:?}"
  DOMAIN=$ATLAS_DOMAIN BIND=$ATLAS_BIND OLD=${ATLAS_OLD_DOMAINS:-} LABEL=milkywayatlas
  NAMES="$DOMAIN www.$DOMAIN"
  for d in $OLD; do NAMES="$NAMES $d www.$d"; done
  MARK='^# (mw3d|milkywayatlas) [(]added .* by install-caddy[.]sh[)]$'
fi

# the block this script would write, without its dated marker line
block() {
  if [ "$BETA" = yes ]; then
    cat <<B
$DOMAIN {
    @compress not path /stars.bin
    encode @compress zstd gzip
    header X-Robots-Tag "noindex, nofollow"
    reverse_proxy $BIND
}
B
    return
  fi
  cat <<B
$DOMAIN {
    @compress not path /stars.bin
    encode @compress zstd gzip
    reverse_proxy $BIND
}

www.$DOMAIN {
    redir https://$DOMAIN{uri} permanent
}
B
  for d in $OLD; do
    printf '\n%s, www.%s {\n    redir https://%s{uri} permanent\n}\n' "$d" "$d" "$DOMAIN"
  done
}

# the Caddyfile without what earlier runs added: their marker lines, and every top-level site block
# whose first address is one of this site's names (new or old, with or without www.; for the beta, its one name).
# strip keep: only those blocks, in the order they are in
strip() {
  awk -v mark="$MARK" -v names="$NAMES" -v keep="${1:-}" '
    BEGIN { n = split(names, a, " "); for (i = 1; i <= n; i++) ours[a[i]] = 1 }
    $0 ~ mark { next }
    !skip && /^[^ \t#]/ { first = $1; sub(/,$/, "", first); if (first in ours) skip = 1 }
    skip { if (/^}/) skip = 0; if (keep) print; next }
    !keep { print }
  ' "$CF"
}

# compared without marker lines and blank lines, so a second run changes nothing; only this site's blocks are
# compared, so where the other site's blocks are (the production and the beta) does not matter
norm() { grep -vE "$MARK" | grep -v '^[[:space:]]*$' || true; }
WANT=$( { strip | cat -s | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}'; printf '\n# %s (added %s by install-caddy.sh)\n' "$LABEL" "$(date +%Y-%m-%d)"; block; } )
if [ "$(strip keep | norm)" = "$(block | norm)" ] && [ "$(grep -cE "$MARK" "$CF")" -le 1 ]; then
  echo "$DOMAIN is already in $CF as wanted: nothing to do"
  exit 0
fi

# the server must answer before Caddy is pointed at it
if ! docker exec "$C" wget -qO- "http://$BIND/healthz" >/dev/null 2>&1; then
  echo "$C cannot reach http://$BIND/healthz: deploy first" >&2
  exit 1
fi

BACKUP="$CF.bak-$(date +%Y%m%d-%H%M%S)"
cp -p "$CF" "$BACKUP"
echo "backup: $BACKUP"

restore() {
  echo "putting the backup back" >&2
  cat "$BACKUP" > "$CF"   # in place: the container mounts this very file
  docker exec "$C" caddy reload --config "$IN" --adapter caddyfile >/dev/null 2>&1 || true
}

# written in place (>), so the file keeps its inode and the bind mount sees the change.
# stars.bin is not compressed: it is binary, and compressing it would drop Content-Length (the loading bar)
printf '%s\n' "$WANT" > "$CF"

if ! docker exec "$C" caddy validate --config "$IN" --adapter caddyfile; then
  echo "validation failed" >&2
  restore
  exit 1
fi
if ! docker exec "$C" caddy reload --config "$IN" --adapter caddyfile; then
  echo "reload failed" >&2
  restore
  exit 1
fi
echo "Caddy reloaded with $DOMAIN${OLD:+ (redirected: $OLD)}"

# the certificate can take a little while on first use; asked of the Caddy on this machine
for _ in $(seq 1 12); do
  if curl -fsS --max-time 5 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/healthz" >/dev/null 2>&1; then
    echo "https://$DOMAIN answers"
    exit 0
  fi
  sleep 5
done
echo "https://$DOMAIN does not answer yet: check the DNS records and 'docker logs $C'" >&2
echo "(to go back: cat $BACKUP > $CF && docker exec $C caddy reload --config $IN --adapter caddyfile)" >&2
