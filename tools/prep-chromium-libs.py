#!/usr/bin/env python3
"""Chromium 실행에 빠진 공유 라이브러리를 Debian 패키지에서 받아 로컬 폴더에 푼다.
(root 권한 없이 LD_LIBRARY_PATH 로만 쓰기 위한 개발 환경 준비 스크립트)"""
import io
import lzma
import os
import pathlib
import sys
import tarfile
import urllib.request

MIRROR = "https://deb.debian.org/debian"
DIST = "trixie"
DEST = pathlib.Path("/workspace/.libs")
CACHE = pathlib.Path("/workspace/.libs/cache")
NEEDED = [
    "libnspr4", "libnss3", "libatk1.0-0t64", "libatk-bridge2.0-0t64", "libatspi2.0-0t64",
    "libdbus-1-3", "libxcomposite1", "libxdamage1", "libxfixes3", "libxrandr2",
    "libasound2t64", "libxkbcommon0", "libx11-6", "libxext6", "libxrender1", "libxi6",
    "libcups2t64", "libpango-1.0-0", "libcairo2", "libgdk-pixbuf-2.0-0", "libglib2.0-0t64",
    "libexpat1", "libxcb1", "libxau6", "libxdmcp6", "libbsd0", "libmd0", "libsystemd0",
    "liblz4-1", "libzstd1", "libselinux1", "libpcre2-8-0", "libffi8", "libuuid1",
    "libblkid1", "libmount1", "libcap2", "libgcrypt20", "libgpg-error0", "liblzma5",
    "libfontconfig1", "libfreetype6", "libpng16-16t64", "libpixman-1-0", "libfribidi0",
    "libthai0", "libdatrie1", "libgraphite2-3", "libharfbuzz0b", "libjpeg62-turbo",
    "libtiff6", "libwebp7", "libx11-xcb1", "libxcb-render0", "libxcb-shm0", "libxcb-sync1",
    "libxcb-xfixes0", "libxcb-glx0", "libxcb-dri3-0", "libxcb-present0", "libxcb-randr0",
    "libwayland-client0", "libwayland-server0", "libdrm2", "libgbm1", "libgio-2.0-0",
    "libgobject-2.0-0", "libpangoft2-1.0-0", "libpangocairo-1.0-0", "libepoxy0",
    "libxcb-xkb1", "libxkbcommon-x11-0", "libxcb-icccm4", "libxcb-image0", "libxcb-keysyms1",
    "libxcb-shape0", "libxcb-util1", "libxtst6", "libxss1", "libnss-util", "libsm6", "libice6",
]


def fetch(url):
    print("  ↓", url.rsplit("/", 1)[-1])
    with urllib.request.urlopen(url, timeout=60) as r:
        return r.read()


def load_index():
    path = CACHE / "Packages.xz"
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        data = fetch(f"{MIRROR}/dists/{DIST}/main/binary-amd64/Packages.xz")
        path.write_bytes(data)
    raw = lzma.decompress(path.read_bytes()).decode("utf-8", "replace")
    index = {}
    for block in raw.split("\n\n"):
        pkg = fn = None
        for line in block.splitlines():
            if line.startswith("Package: "):
                pkg = line[9:].strip()
            elif line.startswith("Filename: "):
                fn = line[10:].strip()
        if pkg and fn:
            index[pkg] = fn
    return index


def ar_members(blob):
    """ar 아카이브에서 (이름, 바이트) 들을 꺼낸다 (debian .deb)"""
    assert blob[:8] == b"!<arch>\n", "ar 아님"
    pos, out = 8, []
    while pos + 60 <= len(blob):
        head = blob[pos:pos + 60]
        name = head[:16].decode("utf-8", "replace").strip().rstrip("/")
        size = int(head[48:58].decode().strip())
        body = blob[pos + 60:pos + 60 + size]
        out.append((name, body))
        pos += 60 + size + (size % 2)
    return out


def main():
    index = load_index()
    got = 0
    for pkg in NEEDED:
        fn = index.get(pkg)
        if not fn:
            print("  ? 인덱스에 없음:", pkg)
            continue
        local = CACHE / fn.rsplit("/", 1)[-1]
        if not local.exists():
            local.write_bytes(fetch(f"{MIRROR}/{fn}"))
        for name, body in ar_members(local.read_bytes()):
            if not name.startswith("data.tar"):
                continue
            mode = "r:xz" if name.endswith(".xz") else ("r:gz" if name.endswith(".gz") else "r:")
            try:
                tf = tarfile.open(fileobj=io.BytesIO(body), mode=mode)
            except Exception:
                tf = tarfile.open(fileobj=io.BytesIO(body), mode="r:*")
            with tf:
                for m in tf.getmembers():
                    if not m.isfile():
                        continue
                    rel = m.name
                    if "/lib/" not in rel and not rel.startswith("lib/"):
                        continue
                    target = DEST / os.path.basename(rel)
                    if target.exists():
                        continue
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(tf.extractfile(m).read())
                    got += 1
    print(f"풀어낸 파일 {got}개 → {DEST}")


if __name__ == "__main__":
    sys.exit(main())
