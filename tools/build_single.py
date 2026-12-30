#!/usr/bin/env python3
"""공부메이트 StudyMate — 단일 파일(index.html) 빌더.

app/index.html 의 styles.css · app.js 를 인라인해 인터넷 없이 열리는
한 개의 HTML 파일을 만든다. (Electron 앱은 나뉜 파일을 그대로 사용)
"""
import base64
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "dist" / "공부메이트_위젯.html"


def read(p):
    return (APP / p).read_text(encoding="utf-8")


html = read("index.html")
css = read("styles.css")
js = read("app.js")

html = html.replace('<link rel="stylesheet" href="styles.css">', f"<style>\n{css}\n</style>")
html = html.replace('<script src="app.js"></script>', f"<script>\n{js}\n</script>")
html = re.sub(r'\s*<link rel="manifest"[^>]*>', "", html)

# 캐릭터 그림(v1.4.21~)도 파일 안에 넣어야 인터넷·폴더 없이 열린다 — 아홉 장 모두
for char_png in sorted((APP / "assets").glob("char-*.png")):
    b64 = base64.b64encode(char_png.read_bytes()).decode()
    html = html.replace(f"assets/{char_png.name}", f"data:image/png;base64,{b64}")

# v1.7.0~1.7.1 — 내 방 배경(손그림 방 6종)과 소품 상점 23종(WebP)도 파일 안에 넣는다
for sub, mime in (("rooms", "image/webp"), ("items", "image/webp")):
    for asset in sorted((APP / "assets" / sub).glob("*.webp")):
        b64 = base64.b64encode(asset.read_bytes()).decode()
        html = html.replace(f"assets/{sub}/{asset.name}", f"data:{mime};base64,{b64}")

icon = APP / "icons" / "icon-192.png"
if icon.exists():
    b64 = base64.b64encode(icon.read_bytes()).decode()
    html = html.replace('icons/icon-192.png', f"data:image/png;base64,{b64}")
else:
    html = re.sub(r'\s*<link rel="(icon|apple-touch-icon)"[^>]*>', "", html)

html = html.replace(
    "<!doctype html>",
    "<!doctype html>\n<!-- 공부메이트 StudyMate — 단일 파일 버전 (인터넷 없이 바로 열림) -->",
)

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(html, encoding="utf-8")
print(f"saved: {OUT}  ({OUT.stat().st_size/1024:.1f} KB)")
