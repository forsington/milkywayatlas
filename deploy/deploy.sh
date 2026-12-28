#!/usr/bin/env bash
# Deploy StarDB: build the viewer, send it and the data to the server, (re)start the container, check health.
#   deploy/deploy.sh               (or: make deploy)
#   deploy/deploy.sh --no-data     skip the data files (only the viewer and server changed)
#   deploy/deploy.sh --stage DIR   only lay out the server's data folder in DIR, as links to the files here, for a local
#                                  check with server/serve.py (ATLAS_DATA=DIR); sends nothing
#   deploy/deploy.sh --beta        the beta site (beta.<domain>): its own container, port, releases and logs, on the
#                                  production data folder, read-only; sends no data and never touches production
# Settings come from deploy/.env (see deploy/.env.example). See deploy/README.md.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
MODE=deploy
case "${1:-}" in
  --no-data) MODE=no-data ;;
  --stage) MODE=stage; STAGE_TO=${2:?usage: deploy.sh --stage DIR} ;;
  --beta) MODE=beta ;;
  "") ;;
  *) echo "usage: deploy.sh [--no-data | --stage DIR | --beta]" >&2; exit 2 ;;
esac
if [ -f deploy/.env ]; then set -a; . deploy/.env; set +a
elif [ "$MODE" != stage ]; then echo "deploy/.env missing: copy deploy/.env.example and fill it in" >&2; exit 1; fi

# The release's data has a folder of its own on the server, named in releases/<release>/datadir (remote.sh), so a
# rollback to an earlier release still finds the files it reads: 1.3 and earlier read data/, 2.0 reads data-2.0/.
# A release whose data no earlier release can read gets a new folder here.
DATADIR=data-2.0
# Where the files are here: under ATLAS_DATA_ROOT, by default data/ of this checkout
SRC=${ATLAS_DATA_ROOT:-$ROOT/data}
LIGHT=$SRC/farstars-members3         # Light: stars.bin, meta.json, names.json, the star types, cards/, summary.json
FILMS=$SRC/look                      # the landing page's film (#71), optional
VALUES=$SRC/farstars/maps-1.4/today  # Light's Metallicity and Age (#99)
TILES=$SRC/layers-1.4/all-farstars3  # Measured and Full (#100), and beside it the build's value maps, glow and shares
TILE_MAPS=$SRC/maps-1.4/all-farstars3
TILE_GLOW=$SRC/maps-1.4/glow-farstars3
TILE_SHARES=$SRC/maps-1.4/shares-farstars3

# stage DIR: the server's data folder, as links to the files here. The tiles themselves come from the CDN; the server
# keeps of them only what the cards and search read (viewer/cards.py): tiles.json, the row maps, each tree's index and
# its short cards (.c, which a search for a Gaia DR4 id reads)
stage() {
  local d=$1 build t f
  for f in "$LIGHT/look/stars.bin" "$LIGHT/look/meta.json" "$LIGHT/look/names.json" "$LIGHT/look/star-types.bin" \
           "$LIGHT/look/star-types.json" "$LIGHT/look/sources/ident2.doc.gz" "$LIGHT/look_structures.json" \
           "$LIGHT/stars/summary.json" "$LIGHT/stars/naked_eye_unmeasured.parquet" "$VALUES/values.json" \
           "$VALUES/mh.bin" "$VALUES/age.bin" "$VALUES/card-values.parquet" "$TILES/tiles.json"; do
    [ -f "$f" ] || { echo "$f missing (ATLAS_DATA_ROOT names the data folder)" >&2; exit 1; }
  done
  build=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["build"])' "$TILES/tiles.json")
  [[ $build =~ ^stars-[0-9a-f]{16}$ ]] || { echo "$TILES/tiles.json names no build" >&2; exit 1; }
  rm -rf "$d"
  mkdir -p "$d/look/cards" "$d/look/sources" "$d/structures" "$d/stars" "$d/maps-1.4/today" "$d/tiles/$build/rows"
  for f in stars.bin meta.json names.json star-types.bin star-types.json; do ln -s "$LIGHT/look/$f" "$d/look/$f"; done
  ln -s "$LIGHT"/look/cards/*.parquet "$d/look/cards/"
  ln -s "$LIGHT/look/sources/ident2.doc.gz" "$d/look/sources/"
  ln -s "$LIGHT/look_structures.json" "$d/structures/look_structures.json"
  ln -s "$LIGHT/stars/summary.json" "$LIGHT/stars/naked_eye_unmeasured.parquet" "$d/stars/"
  ln -s "$VALUES/values.json" "$VALUES/mh.bin" "$VALUES/age.bin" "$VALUES/card-values.parquet" "$d/maps-1.4/today/"
  for f in atlas.mp4 atlas.webm atlas-phone.mp4 atlas-phone.webm atlas-poster.jpg; do
    if [ -f "$FILMS/$f" ]; then ln -s "$FILMS/$f" "$d/look/$f"; else echo "$FILMS/$f missing: the landing page shows its still picture"; fi
  done
  ln -s "$TILES/tiles.json" "$d/tiles/"
  ln -s "$TILES/$build"/rows/*.bin "$d/tiles/$build/rows/"
  for t in $(python3 -c 'import json, sys; print(*json.load(open(sys.argv[1])).get("trees", ["v"]))' "$TILES/tiles.json"); do
    mkdir -p "$d/tiles/$build/$t"
    ln -s "$TILES/$build/$t/index.bin" "$d/tiles/$build/$t/"
    # ATLAS_GAIA_SEARCH=no in deploy/.env leaves the short cards out (13 GB for 2.0): a search for a Gaia DR4 id then
    # finds only the stars Light has
    [ "${ATLAS_GAIA_SEARCH:-yes}" = no ] && continue
    find "$TILES/$build/$t" -maxdepth 1 -name '*.c' -exec sh -c 'ln -s "$@" "$0"' "$d/tiles/$build/$t/" {} +
  done
}

if [ "$MODE" = stage ]; then
  stage "$STAGE_TO"
  echo "staged $(du -shL "$STAGE_TO" | cut -f1) in $STAGE_TO ($(find -L "$STAGE_TO" -type f | wc -l | tr -d ' ') files)"
  exit 0
fi

: "${ATLAS_SSH:?}" "${ATLAS_REMOTE_DIR:?}" "${ATLAS_BIND:?}"
# The beta: by default on the next port after production's, at beta.<domain> (ATLAS_BETA_BIND, ATLAS_BETA_DOMAIN)
ATLAS_BETA_BIND=${ATLAS_BETA_BIND:-${ATLAS_BIND%:*}:$((${ATLAS_BIND##*:} + 1))}
ATLAS_BETA_DOMAIN=${ATLAS_BETA_DOMAIN:-beta.${ATLAS_DOMAIN:-stardb.space}}
[ "$ATLAS_BETA_BIND" != "$ATLAS_BIND" ] || { echo "ATLAS_BETA_BIND is production's address" >&2; exit 1; }
# Where this deploy's container lives on the server: production in ATLAS_REMOTE_DIR, the beta in its beta/ folder,
# with its own releases, logs and /stats password, reading production's data folder (one level up) read-only
NAME=milkywayatlas DIR=$ATLAS_REMOTE_DIR BIND=$ATLAS_BIND PARENT=.
if [ "$MODE" = beta ]; then NAME=stardb-beta DIR=$ATLAS_REMOTE_DIR/beta BIND=$ATLAS_BETA_BIND PARENT=..; fi
REMOTE="$ATLAS_SSH:$ATLAS_REMOTE_DIR"
ID="$(date -u +%Y%m%d-%H%M%S)-$(git rev-parse --short HEAD)"
[ -z "$(git status --porcelain)" ] || ID="$ID-dirty"
echo "release $ID of $NAME, data in $DATADIR"
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
stage "$STAGE/data"

if [ "$MODE" = beta ]; then
  # The beta reads production's data folder and sends none: the files here must be the ones there, or the viewer
  # built here would ask for files the server does not have. A dry run lists what a data deploy would change
  echo "check: the data here against $DATADIR on the server"
  ssh "$ATLAS_SSH" "test -d $ATLAS_REMOTE_DIR/$DATADIR" || { echo "no $DATADIR on the server: deploy production first" >&2; exit 1; }
  DIFF=$(rsync -naLi --delete "$STAGE/data/" "$REMOTE/$DATADIR/" | grep -E '^([*]deleting|[<>]f)' || true)
  if [ -n "$DIFF" ]; then
    echo "the data here differs from $DATADIR on the server ($(printf '%s\n' "$DIFF" | wc -l | tr -d ' ') files), for example:" >&2
    printf '%s\n' "$DIFF" | head -10 >&2
    echo "the beta sends no data: deploy it from a checkout with production's data, or deploy production first" >&2
    exit 1
  fi
fi

# The large files from a CDN (deploy/cdn.py, viewer/data.ts), if deploy/.env names one: sent there first, as the
# build needs their names. Without ATLAS_DATA_URL the site serves them itself, and has no tiles to serve
VITE_DATA_URL="" VITE_DATA_FILES="" VITE_TILES_URL="" ATLAS_DATA_ORIGIN=""
if [ -n "${ATLAS_DATA_URL:-}" ]; then
  echo "0/5 the large files and the tiles to the CDN"
  VITE_DATA_FILES=$(uv run --quiet deploy/cdn.py --look "$STAGE/data/look")
  VITE_DATA_URL=$ATLAS_DATA_URL
  # the beta reads production's tiles.json, whose build a production deploy has sent already
  if [ "$MODE" != beta ]; then
    uv run --quiet deploy/cdn.py --tiles "$TILES" --tile-maps "$TILE_MAPS" --tile-glow "$TILE_GLOW" --tile-shares "$TILE_SHARES" >/dev/null
  fi
  VITE_TILES_URL=$ATLAS_DATA_URL
  ATLAS_DATA_ORIGIN=$(printf '%s' "$ATLAS_DATA_URL" | sed -E 's|^(https://[^/]+).*|\1|')
fi
export VITE_DATA_URL VITE_DATA_FILES VITE_TILES_URL

echo "1/5 build the viewer"
(cd viewer && pnpm install --frozen-lockfile --silent && pnpm build >/dev/null)
[ -f viewer/dist/index.html ] || { echo "viewer/dist/index.html missing after build" >&2; exit 1; }

echo "2/5 stage the server image"
mkdir -p "$STAGE/src"
cp deploy/Dockerfile server/serve.py server/stats.py server/pyproject.toml server/uv.lock viewer/cards.py "$STAGE/src/"
echo "$DATADIR" > "$STAGE/datadir"

if [ "$MODE" = beta ]; then
  ssh "$ATLAS_SSH" "mkdir -p $DIR/releases/$ID $DIR/logs"
else
  ssh "$ATLAS_SSH" "mkdir -p $DIR/releases/$ID $DIR/logs $ATLAS_REMOTE_DIR/$DATADIR"
fi

if [ "$MODE" = deploy ]; then
  echo "3/5 send the data to $DATADIR (only what changed, $(du -shL "$STAGE/data" | cut -f1) in all)"
  # -L: the stage is links, the files go. --delay-updates: a changed file replaces the old one only once every file
  # has arrived. --delete: the folder is this release's alone; no other release's data is touched
  rsync -aL --partial --delay-updates --delete-delay "$STAGE/data/" "$REMOTE/$DATADIR/"
else
  echo "3/5 data skipped"
fi

echo "4/5 send the viewer and the server"
rsync -a viewer/dist/ "$ATLAS_SSH:$DIR/releases/$ID/www/"
rsync -a "$STAGE/src/" "$ATLAS_SSH:$DIR/releases/$ID/src/"
rsync -a "$STAGE/datadir" "$ATLAS_SSH:$DIR/releases/$ID/datadir"
rsync -a deploy/remote.sh deploy/install-caddy.sh "$ATLAS_SSH:$DIR/"
# settings for install-caddy.sh, which the owner runs on the server with sudo (with --beta for the beta's block)
ssh "$ATLAS_SSH" "cat > $DIR/caddy.env" <<EOF
ATLAS_DOMAIN=${ATLAS_DOMAIN:-stardb.space}
ATLAS_OLD_DOMAINS="${ATLAS_OLD_DOMAINS:-}"
ATLAS_BIND=$ATLAS_BIND
ATLAS_BETA_DOMAIN=$ATLAS_BETA_DOMAIN
ATLAS_BETA_BIND=$ATLAS_BETA_BIND
ATLAS_PROXY_CONTAINER=${ATLAS_PROXY_CONTAINER:-}
ATLAS_CADDYFILE=${ATLAS_CADDYFILE:-}
ATLAS_CADDYFILE_IN_CONTAINER=${ATLAS_CADDYFILE_IN_CONTAINER:-/etc/caddy/Caddyfile}
EOF

echo "5/5 start the container"
ssh "$ATLAS_SSH" "ATLAS_NAME='$NAME' ATLAS_DATA_PARENT='$PARENT' ATLAS_BIND='$BIND' ATLAS_PROXY_CONTAINER='${ATLAS_PROXY_CONTAINER:-}' ATLAS_DATA_ORIGIN='$ATLAS_DATA_ORIGIN' bash $DIR/remote.sh start $ID"
echo "deployed $ID ($NAME)"
