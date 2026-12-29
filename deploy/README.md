# Deploying StarDB

One container, `milkywayatlas`, runs `server/serve.py`: the built viewer, the data files and `/api`, on one address and port. A Caddy in front of it terminates TLS for the domain.

## Once

1. Copy `deploy/.env.example` to `deploy/.env` (ignored by git) and fill it in.
2. Have the data on disk (under `data/`, or the folder `ATLAS_DATA_ROOT` names), plus ssh access to the server, docker there, and `pnpm` and `rsync` here.
3. `make deploy`.
4. On the server, put the site behind Caddy: `sudo ~/milkywayatlas/install-caddy.sh`. It backs up the Caddyfile next to itself with a timestamp, takes out any block an earlier run added, appends the site block (with redirects from `ATLAS_OLD_DOMAINS`, the site's earlier names), validates it, reloads Caddy gracefully, and puts the backup back if validation or the reload fails. Running it again changes nothing.

## Deploy

```sh
make deploy                       # or deploy/deploy.sh
deploy/deploy.sh --no-data        # only the viewer or the server changed
deploy/deploy.sh --stage DIR      # only lay out the server's data folder in DIR, as links, for a local check
```

It uploads the large files and the tiles to the CDN (if `ATLAS_DATA_URL` is set), builds the viewer (`viewer/dist`, without the data), sends the changed data files and a new release to the server, builds the image, restarts the container and checks `/healthz` on the bind address and from inside the Caddy container. If the new release does not come up healthy, the last one is started again and the deploy fails.

### The data on the server

Each release reads its own data folder, named in `~/milkywayatlas/releases/<release>/datadir`: releases before 2.0 have no such file and read `data/`; 2.0 reads `data-2.0/` (`DATADIR` in `deploy.sh`). A deploy writes only its own folder, so a rollback starts the earlier release on the files it was made for. A data change that an earlier release cannot read gets a new folder.

`deploy.sh` takes the files from `ATLAS_DATA_ROOT` (by default `data/`), the folders named at the top of the script, and lays them out as the server reads them (`deploy.sh --stage DIR` does only that, as links, for a local run of `server/serve.py` with `ATLAS_DATA=DIR`). For 2.0, 17 GB:

| On the server | From | Size |
| --- | --- | --- |
| `look/stars.bin`, `meta.json`, `names.json`, `star-types.bin`, `star-types.json` | `farstars-members3/look/` | 290 MB |
| `look/cards/*.parquet`, `look/sources/ident2.doc.gz` | `farstars-members3/look/` | 3.3 GB |
| `look/atlas*.mp4`, `.webm`, `atlas-poster.jpg` (the landing page's film) | `look/` | 62 MB |
| `structures/look_structures.json` | `farstars-members3/` | 84 KB |
| `stars/summary.json`, `stars/naked_eye_unmeasured.parquet` | `farstars-members3/stars/` | 96 KB |
| `maps-1.4/today/values.json`, `mh.bin`, `age.bin`, `card-values.parquet` | `farstars/maps-1.4/today/` | 250 MB |
| `tiles/tiles.json`, `tiles/<build>/rows/*.bin`, `tiles/<build>/{v,e}/index.bin` | `layers-1.4/all-farstars3/` | 200 MB |
| `tiles/<build>/{v,e}/*.c`, the short cards a search for a Gaia DR4 id reads | `layers-1.4/all-farstars3/` | 13 GB |

The tiles themselves are on the CDN only. `ATLAS_GAIA_SEARCH=no` in `deploy/.env` leaves the short cards off the server; a search for a Gaia DR4 id then finds only the stars Light has. Files are sent only when changed, and a changed file replaces the old one only once all have arrived.

## Roll back

```sh
deploy/rollback.sh             # the release before the current one
deploy/rollback.sh --status    # container state and the releases kept (the newest three)
deploy/rollback.sh <release>   # a named one
```

A rollback restarts the container with that release's image and viewer, on that release's own data folder. Old data folders stay until removed by hand: `data/` is read by every release before 2.0.

## Beta

A second container, `stardb-beta`, serves a build of any commit at `beta.stardb.space`, for a check on a phone before a release goes live. It reads production's data folder, read-only, and the same files on the CDN, so it sends no data and needs no disk beyond its viewer.

```sh
deploy/deploy.sh --beta           # from the commit to try, with production's data under ATLAS_DATA_ROOT
deploy/rollback.sh --beta         # and --beta --status, --beta <release>
```

It first compares the data here with production's folder on the server (a dry run of the data deploy) and stops if they differ: a viewer built from other data would ask for files the server does not have. It sends no tiles to the CDN (production's build is there already), only the large Light files if the CDN lacks them. It lives in `~/milkywayatlas/beta/`, with its own releases, logs, visit counts and `/stats` password, listens on `ATLAS_BETA_BIND` (by default the port after `ATLAS_BIND`'s) and never stops, starts or changes the production container.

Once, after the first beta deploy:

1. A DNS record for `beta`, the same as the domain's own (proxied).
2. `https://beta.stardb.space` in the allowed origins of the bucket's CORS rule (`deploy/cdn.py --cors` sets it with an Admin token).
3. On the server: `sudo ~/milkywayatlas/beta/install-caddy.sh --beta`. It adds only the beta's block, with `X-Robots-Tag: noindex, nofollow`, with the same backup, validation and rollback as the production block, which it leaves alone; running the production one leaves the beta's alone.

## On the server

- `~/milkywayatlas/logs/access-YYYY-MM-DD.log`: the access log, one JSON line a request. Addresses are cut to /24 (IPv4) or /48 (IPv6); `v` is a hash keyed by a random key that lives in memory for one day, so it links a visitor's requests within that day only. The server deletes files older than 90 days (`LOG_DAYS` in `serve.py`).
- `~/milkywayatlas/logs/error.log`: server errors. `docker logs milkywayatlas` shows the same.
- `~/milkywayatlas/stats-password`: the password for `/stats` (user `atlas`), made on the first deploy, mode 600. It never leaves the server.
- `~/milkywayatlas/releases/<release>/`: the viewer (`www`) and the image's source (`src`) of each release kept.

The container restarts by itself (`--restart unless-stopped`), also after a reboot. It runs as the deploying user with a read-only file system, no capabilities and 2 GB of memory, and listens only on the bind address.

## Visit counts

`/stats` shows, for each of the last 30 days (UTC):

- **Landing**: GETs of `/` answered with the HTML page, leaving out known crawlers and bots by user agent and prefetches.
- **Entered**: `POST /api/enter`, a beacon the viewer sends once a page load after WebGPU has started. Bots do not get that far.

Each with its unique visitors for the day. No cookies are set and nothing is sent anywhere else.

## The large files and the tiles from a CDN

With `ATLAS_DATA_URL` set in `deploy/.env`, the large files (`stars.bin`, `star-types.bin` and the landing page's film) and the tiles of Measured and Full are served from a Cloudflare R2 bucket rather than by the server, so a crowd of visits does not depend on the server's line. `deploy.sh` runs `deploy/cdn.py` first: it sends each file that is not yet there, named by a hash of its content (`stars.<hash>.bin`), with a year-long immutable cache, checks that the bucket's public address answers with CORS and Range, and gives the names to the build (`VITE_DATA_URL`, `VITE_DATA_FILES`, read in `viewer/data.ts`). The server's CSP allows that origin (`ATLAS_DATA_ORIGIN`). The server keeps its own copies too: if the CDN fails, the viewer loads them from the site. Old files stay in the bucket, so a rolled-back release still finds its own.

The tiles go up as they are, under `tiles/<build>/`: the build's own files and its value maps, glow and shares, merged under the one prefix as `server/serve.py` merges them (the row maps and `*.done.pkl` stay here). The build's folder is named by a hash of its content, so its files are immutable too. `deploy/cdn.py --tiles` lists the bucket once and sends only what is missing or of another size, 32 at a time, so a stopped run resumes where it was; then it checks a few through the public address. The viewer is given the address as `VITE_TILES_URL` (`viewer/data.ts`); `tiles.json`, which names the current build, stays on the site and is revalidated each visit. If the CDN fails, the tiles do not load and the atlas falls back to Light. 2.0's build, `stars-59efc5e8e7872d8f`, is 291,114 files, 46 GB: the first upload takes about an hour; a deploy after it lists the bucket and sends nothing. A value map, glow or share rebuilt for the same build needs a new build folder: a file of the same size is not sent again, and browsers keep the old one for a year.

    set -a; . deploy/.env; set +a
    uv run deploy/cdn.py --tiles data/layers-1.4/all-farstars3 --tile-maps data/maps-1.4/all-farstars3 \
      --tile-glow data/maps-1.4/glow-farstars3 --tile-shares data/maps-1.4/shares-farstars3

The wallpapers (`/wallpapers`, `viewer/wallpapers.html`) are on the bucket too, under `wallpapers/`, named by a hash of their content; a JPEG is sent with `Content-Disposition: attachment` and its own name, so its link downloads it. They are made outside this repository and sent by hand; the printed names go into `viewer/wallpapers.json`, from which the build writes the page's rows with `VITE_DATA_URL` in front:

    uv run deploy/cdn.py --wallpapers <folder of .jpg and .webp>

Setting it up, once:

1. In Cloudflare, add the domain and move its nameservers there; copy every existing DNS record first, with the site's records as DNS only (grey cloud).
2. Create an R2 bucket, and connect a custom domain to it (for example `data.` and the site's domain) under the bucket's Settings, Public access.
3. Create an R2 API token with Object Read & Write on the bucket. Put its S3 credentials, the account ID, the bucket name and the custom domain's address in `deploy/.env` (see `.env.example`).
4. Set the bucket's CORS rules: `uv run deploy/cdn.py --cors` with a token that has Admin Read & Write, or paste the same rules in the bucket's Settings.
5. Add a Cache Rule for the bucket's domain, Eligible for cache: Cloudflare caches `.bin` by itself but not the tiles' `.t .c .p .m .a .gt .gm .ga .gq` or `.json`, and every request it does not cache is a read from R2.
6. A rate limit on the bucket's domain must allow a visitor's tiles: one visitor asks for up to about 2,100 in 10 s on opening Measured, on a Galaxy view or a flight, and up to 3,600 on a fast line (16 at a time, `AT_ONCE` in `viewer/tiles.ts`).

## Caching

`stars.bin`, `meta.json`, `names.json`, `structures.json` and the `star-types` files are sent with ETag and Last-Modified and `Cache-Control: no-cache`: each visit revalidates and gets a 304 while they are unchanged. Browsers do not keep a 255 MB file in their HTTP cache, so the viewer keeps `stars.bin` in Cache Storage and revalidates it by its ETag (`viewer/starcache.ts`). The JSON files and the viewer's pages are sent with brotli or gzip; `stars.bin` is sent as it is, with its Content-Length, and takes Range requests. The Caddy block leaves `stars.bin` out of `encode` for that reason.
