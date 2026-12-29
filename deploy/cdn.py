# /// script
# requires-python = ">=3.11"
# dependencies = ["boto3>=1.35"]
# ///
"""Put the atlas's large data files on the CDN (a Cloudflare R2 bucket) and print their names there, for the build.

Each file goes up as name.<hash>.ext, the hash of its content, with a year-long immutable cache: a copy kept anywhere
is never stale, and an unchanged file is not sent again. Old copies stay, so a rolled-back release still finds its
files. The viewer reads the printed JSON as VITE_DATA_FILES (viewer/data.ts).

The tiles of Measured and Full go up as they are, under tiles/<build>/ (the build's folder is named by a hash of its
content, so its files never change either): the build's own files and its value maps, glow and shares, which are
kept in folders of their own, merged under the one prefix as server/serve.py merges them. The viewer reads them from
there when the build is given the CDN's address (VITE_TILES_URL); tiles.json, which names the build, stays on the
site. The bucket is listed once and a file of the same size already there is not sent again, so a stopped run
resumes where it was.

  uv run deploy/cdn.py [--look DIR]   upload what is missing from DIR (default data/look), check the CDN serves it,
                                      print {"stars.bin": "stars.<hash>.bin", ...}
  uv run deploy/cdn.py --tiles DIR [--tile-maps DIR] [--tile-glow DIR] [--tile-shares DIR]
                                      upload the build tiles.json in DIR names, check the CDN serves it, print its prefix
  uv run deploy/cdn.py --wallpapers DIR
                                      upload the wallpapers in DIR (*.jpg, *.webp) under wallpapers/, check the CDN
                                      serves them, print {"name.jpg": "wallpapers/name.<hash>.jpg", ...} for
                                      viewer/wallpapers.json; a JPEG downloads under its own name, a WebP (a preview)
                                      shows in the page
  uv run deploy/cdn.py --cors         also set the bucket's CORS rules (needs an R2 token with Admin Read & Write)

Settings from the environment (deploy/.env): R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET,
ATLAS_DATA_URL (the bucket's public address, https://data.example), ATLAS_DOMAIN (the site, for CORS; its beta,
beta.<domain> or ATLAS_BETA_DOMAIN, is allowed too).
"""
import argparse, concurrent.futures, hashlib, json, os, pathlib, re, sys, threading, time, urllib.request

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

ROOT = pathlib.Path(__file__).resolve().parent.parent
# the large files; the rest (JSON, cards) stays on the site's own server
FILES = {"stars.bin": "application/octet-stream", "star-types.bin": "application/octet-stream",
         "atlas.mp4": "video/mp4", "atlas.webm": "video/webm",
         "atlas-phone.mp4": "video/mp4", "atlas-phone.webm": "video/webm", "atlas-poster.jpg": "image/jpeg"}
CACHE = "public, max-age=31536000, immutable"
# a build's files the viewer reads, as server/serve.py's TILE_FILE has them (the row maps and *.done.pkl are not among them)
TILE_FILE = re.compile(r"(?:[a-z]/(?:index\.bin|r[0-7]*\.(?:bin|t|c|m|a|p|gt|gm|ga|gq))|rows\.json|maps\.json)")
THREADS = 32


def env(k: str) -> str:
    v = os.environ.get(k, "").strip()
    if not v:
        sys.exit(f"cdn.py: {k} not set (deploy/.env)")
    return v


def hashed(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while b := f.read(1 << 22):
            h.update(b)
    stem, dot, ext = path.name.partition(".")
    return f"{stem}.{h.hexdigest()[:16]}.{ext}"


def served(url: str, origin: str, size: int | None = None) -> None:
    """The site's visitors must get it: public, with CORS for the site, and Range."""
    req = urllib.request.Request(url, headers={"Origin": origin, "Range": "bytes=0-15",
                                 "User-Agent": "stardb-deploy"})  # Cloudflare turns away Python-urllib
    with urllib.request.urlopen(req, timeout=30) as r:
        whole = r.headers.get("Content-Range", "").rpartition("/")[2]
        if r.status != 206 or r.headers.get("Access-Control-Allow-Origin") not in (origin, "*") \
                or (size is not None and whole != str(size)):
            sys.exit(f"cdn.py: {url} answered {r.status}, CORS {r.headers.get('Access-Control-Allow-Origin')!r}, "
                     f"Content-Range {r.headers.get('Content-Range')!r}: check the bucket's public domain and CORS (--cors)")


def look_files(s3, bucket: str, base: str, origin: str, look: pathlib.Path) -> None:
    names = {}
    for name, kind in FILES.items():
        path = look / name
        if not path.is_file():
            print(f"cdn.py: {path} missing, left out", file=sys.stderr)
            continue
        key = hashed(path)
        try:
            s3.head_object(Bucket=bucket, Key=key)
            print(f"cdn.py: {key} already there", file=sys.stderr)
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") not in ("404", "NoSuchKey", "NotFound"):
                raise
            print(f"cdn.py: sending {key} ({path.stat().st_size / 1e6:.0f} MB)", file=sys.stderr)
            s3.upload_file(str(path), bucket, key, ExtraArgs={"ContentType": kind, "CacheControl": CACHE})
        served(f"{base}/{key}", origin)
        names[name] = key
    print(json.dumps(names, separators=(",", ":")))


def wallpaper_files(s3, bucket: str, base: str, origin: str, folder: pathlib.Path) -> None:
    """The wallpapers page's files (viewer/wallpapers.html), each under wallpapers/ named by its content as the large
    files are; nothing already there is sent again or changed."""
    kinds = {".jpg": "image/jpeg", ".webp": "image/webp"}
    names = {}
    for path in sorted(p for p in folder.iterdir() if p.suffix in kinds):
        key = "wallpapers/" + hashed(path)
        extra = {"ContentType": kinds[path.suffix], "CacheControl": CACHE}
        if path.suffix == ".jpg":   # a download, under its own name
            extra["ContentDisposition"] = f'attachment; filename="{path.name}"'
        try:
            s3.head_object(Bucket=bucket, Key=key)
            print(f"cdn.py: {key} already there", file=sys.stderr)
        except ClientError as e:
            if e.response.get("Error", {}).get("Code") not in ("404", "NoSuchKey", "NotFound"):
                raise
            print(f"cdn.py: sending {key} ({path.stat().st_size / 1e6:.1f} MB)", file=sys.stderr)
            s3.upload_file(str(path), bucket, key, ExtraArgs=extra)
        served(f"{base}/{key}", origin, path.stat().st_size)
        names[path.name] = key
    print(json.dumps(names, indent=1))


def tile_files(s3, bucket: str, base: str, origin: str, folders: list[pathlib.Path]) -> None:
    build = json.loads((folders[0] / "tiles.json").read_text())["build"]
    if not re.fullmatch(r"stars-[0-9a-f]{16}", build):
        sys.exit(f"cdn.py: {folders[0] / 'tiles.json'} names no build")
    prefix = f"tiles/{build}/"
    # the four folders merged: the first that has a file gives it, as in server/serve.py
    files: dict[str, pathlib.Path] = {}
    for folder in folders:
        top = folder / build
        if not top.is_dir():
            sys.exit(f"cdn.py: {top} missing")
        for dirpath, _dirs, names in os.walk(top):
            for n in names:
                p = pathlib.Path(dirpath) / n
                rel = p.relative_to(top).as_posix()
                if TILE_FILE.fullmatch(rel):
                    files.setdefault(rel, p)
    total = sum(p.stat().st_size for p in files.values())
    print(f"cdn.py: {build}: {len(files):,} files, {total / 1e9:.2f} GB; listing the bucket", file=sys.stderr)
    there: dict[str, int] = {}
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
        for o in page.get("Contents", []):
            there[o["Key"]] = o["Size"]
    todo = [(rel, p) for rel, p in sorted(files.items()) if there.get(prefix + rel) != p.stat().st_size]
    need = sum(p.stat().st_size for _, p in todo)
    print(f"cdn.py: {len(files) - len(todo):,} already there, sending {len(todo):,} ({need / 1e9:.2f} GB)", file=sys.stderr)

    lock, done, sent, failed, t0 = threading.Lock(), [0], [0], [], time.time()

    def put(rel: str, p: pathlib.Path) -> None:
        kind = "application/json" if rel.endswith(".json") else "application/octet-stream"
        try:
            s3.put_object(Bucket=bucket, Key=prefix + rel, Body=p.read_bytes(), ContentType=kind, CacheControl=CACHE)
        except Exception as e:  # noqa: BLE001 - one file's failure does not stop the rest; a second run sends it
            with lock:
                failed.append(rel)
            print(f"cdn.py: {rel} failed: {e}", file=sys.stderr)
            return
        with lock:
            done[0] += 1
            sent[0] += p.stat().st_size
            if done[0] % 2000 == 0 or done[0] == len(todo):
                s = time.time() - t0
                print(f"cdn.py: {done[0]:,}/{len(todo):,} files, {sent[0] / 1e9:.2f}/{need / 1e9:.2f} GB, "
                      f"{sent[0] / 1e6 / max(s, 1):.1f} MB/s, {s / 60:.0f} min", file=sys.stderr, flush=True)

    with concurrent.futures.ThreadPoolExecutor(THREADS) as pool:
        for f in [pool.submit(put, rel, p) for rel, p in todo]:
            f.result()
    if failed:
        sys.exit(f"cdn.py: {len(failed):,} files failed; run again to send them")
    # a sample, through the public address
    for rel in ("v/index.bin", "e/index.bin", "maps.json", "v/r.bin", "v/r.gq"):
        if rel in files:
            served(f"{base}/{prefix}{rel}", origin, files[rel].stat().st_size)
    print(f"cdn.py: {build} served from {base}/{prefix}", file=sys.stderr)
    print(f"{base}/{prefix}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--cors", action="store_true")
    ap.add_argument("--look", type=pathlib.Path, default=ROOT / "data" / "look")
    ap.add_argument("--tiles", type=pathlib.Path)
    ap.add_argument("--tile-maps", type=pathlib.Path)
    ap.add_argument("--tile-glow", type=pathlib.Path)
    ap.add_argument("--tile-shares", type=pathlib.Path)
    ap.add_argument("--wallpapers", type=pathlib.Path)
    a = ap.parse_args()
    base, bucket, site = env("ATLAS_DATA_URL").rstrip("/"), env("R2_BUCKET"), os.environ.get("ATLAS_DOMAIN") or "stardb.space"
    s3 = boto3.client("s3", endpoint_url=f"https://{env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com",
                      aws_access_key_id=env("R2_ACCESS_KEY_ID"), aws_secret_access_key=env("R2_SECRET_ACCESS_KEY"),
                      region_name="auto", config=Config(retries={"max_attempts": 5, "mode": "standard"},
                                                        max_pool_connections=THREADS))
    beta = os.environ.get("ATLAS_BETA_DOMAIN") or f"beta.{site}"  # the beta site (deploy.sh --beta)
    origins = [f"https://{site}", f"https://{beta}", "http://localhost:5208", "http://127.0.0.1:5208"]
    if a.cors:
        s3.put_bucket_cors(Bucket=bucket, CORSConfiguration={"CORSRules": [{
            "AllowedOrigins": origins, "AllowedMethods": ["GET", "HEAD"],
            "AllowedHeaders": ["Range", "If-None-Match"],
            "ExposeHeaders": ["ETag", "Content-Length", "Content-Range"], "MaxAgeSeconds": 86400}]})
        print("cdn.py: CORS set", file=sys.stderr)
    if a.wallpapers:
        wallpaper_files(s3, bucket, base, origins[0], a.wallpapers)
    elif a.tiles:
        folders = [a.tiles] + [f for f in (a.tile_maps, a.tile_glow, a.tile_shares) if f]
        tile_files(s3, bucket, base, origins[0], folders)
    else:
        look_files(s3, bucket, base, origins[0], a.look)


if __name__ == "__main__":
    main()
