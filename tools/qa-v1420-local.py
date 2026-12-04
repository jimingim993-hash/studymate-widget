#!/usr/bin/env python3
"""공부메이트 v1.4.20 검수 — 꾸미기에서 내 이미지 올리기 (로컬 app/ 폴더)

- `+ 내 이미지 올리기` 칸이 있는지
- 사진을 고르면 256px 이하 WebP 로 줄어 홈 히어로·미리보기·접은 상자에 보이는지
- 새로고침해도 그대로인지 (localStorage 저장)
- 지우기(×)를 누르면 기본 캐릭터로 돌아오는지
- 라이트/다크·모바일 화면이 깨지지 않는지
- 웹에서는 '컴퓨터 켜면 자동 실행'(PC 전용)이 숨겨지는지

사용법: python3 tools/qa-v1420-local.py [출력폴더]
"""
import json
import pathlib
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
PHOTO = OUT / "v1420-test-photo.jpg"


def make_photo():
    """세로로 긴 사진(900×1400) — 긴 변 256px 로 줄어드는지 보려고 일부러 크게 만든다."""
    img = Image.new("RGB", (900, 1400), (247, 236, 220))
    d = ImageDraw.Draw(img)
    for y in range(1400):
        t = y / 1400
        d.line([(0, y), (900, y)], fill=(int(250 - 40 * t), int(238 - 30 * t), int(222 - 20 * t)))
    d.ellipse((250, 380, 650, 900), fill=(246, 214, 178))          # 얼굴
    d.ellipse((330, 520, 410, 600), fill=(60, 52, 48))             # 눈
    d.ellipse((490, 520, 570, 600), fill=(60, 52, 48))
    d.arc((350, 620, 550, 780), 20, 160, fill=(180, 110, 100), width=18)   # 입
    d.ellipse((150, 900, 750, 1400), fill=(196, 214, 190))         # 옷
    img.save(PHOTO, "JPEG", quality=92)
    return PHOTO


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def log_message(self, *a):
        pass


def serve():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/index.html"


def main():
    photo = make_photo()
    srv, url = serve()
    errors = []
    checks = []

    def check(name, ok, detail=""):
        checks.append((name, bool(ok), detail))
        print(("PASS" if ok else "FAIL"), "—", name, detail)

    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                            locale="ko-KR", timezone_id="Asia/Seoul")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.goto(url, wait_until="load")
        pg.wait_for_timeout(900)

        def close_sheet():
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(280)

        ver = pg.evaluate("() => document.documentElement.dataset.appVersion")
        check("버전 표시가 1.4.21", ver == "1.4.21", f"({ver})")
        check("처음엔 기본 캐릭터(멍뭉이 그림)",
              pg.locator("#walker img.char-art").count() == 1 and pg.locator("#walker img.char-photo").count() == 0)

        # ── 꾸미기 시트: 올리기 칸 ──
        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(350)
        check("꾸미기 시트가 열림", "open" in (pg.get_attribute("#sheet-deco", "class") or ""))
        tiles = pg.locator("#charList button").count()
        check("기본 캐릭터 1칸(멍뭉이) + 내 이미지 올리기 칸", tiles == 2, f"({tiles}칸)")
        add_txt = pg.inner_text('[data-char-upload="1"]').replace("\n", " ")
        check("올리기 칸 문구", "내 이미지 올리기" in add_txt, f"({add_txt})")

        pg.screenshot(path=str(OUT / "v1420-deco-before.png"))
        pg.locator("#sheet-deco").screenshot(path=str(OUT / "v1420-deco-sheet.png"))

        # ── 사진 올리기 ──
        pg.set_input_files("#charFile", str(photo))
        pg.wait_for_timeout(900)
        src = pg.evaluate("() => { const i = document.querySelector('#walker img.char-photo'); return i ? i.src : ''; }")
        check("홈 히어로가 올린 사진으로 바뀜", src.startswith("data:image"), f"({src[:32]}…)")
        dims = pg.evaluate("""async () => {
          const i = document.querySelector('#walker img.char-photo');
          if (!i) return null;
          if (!i.complete) await new Promise(r => { i.onload = r; i.onerror = r; setTimeout(r, 1500); });
          return { w: i.naturalWidth, h: i.naturalHeight, bytes: i.src.length };
        }""")
        check("256px 이하 정사각형으로 줄어듦", dims and max(dims["w"], dims["h"]) <= 256
              and dims["w"] == dims["h"], f"({dims})")
        check("저장 길이가 가볍다(200KB 이하)", dims and dims["bytes"] < 200 * 1024, f"({dims['bytes'] if dims else 0}자)")
        check("미리보기에도 사진", pg.locator("#decoPreview img.char-photo").count() == 1)
        check("접은 상자(미니)에도 사진", pg.locator("#miniChar img.char-photo").count() == 1)
        check("내 사진 칸이 선택됨", pg.locator('#charList button[data-char="custom"].on').count() == 1)
        check("지우기(×) 단추가 생김", pg.locator("#charList .char-del").count() == 1)
        state = pg.evaluate("() => JSON.parse(localStorage.getItem('studymate.v1') || '{}')")
        check("저장된 설정에 customChar·character=custom",
              state.get("settings", {}).get("character") == "custom"
              and str(state.get("settings", {}).get("customChar", "")).startswith("data:image/"))
        pg.locator("#sheet-deco").screenshot(path=str(OUT / "v1420-deco-after.png"))
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(OUT / "v1420-hero-custom.png"))
        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(300)

        # ── JSON 백업에 내 사진이 들어가는지 ──
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)
        pg.click('[data-nav="settings"]')
        pg.wait_for_timeout(350)
        pg.click('[data-fold="sync"]')
        pg.wait_for_timeout(300)
        with pg.expect_download(timeout=8000) as dl:
            pg.click("#backupBtn")
        backup = json.loads(pathlib.Path(dl.value.path()).read_text("utf-8"))
        bset = backup.get("settings", {})
        check("JSON 백업에 내 사진(customChar)이 들어감",
              str(bset.get("customChar", "")).startswith("data:image/") and bset.get("character") == "custom",
              f"({len(str(bset.get('customChar')))}자)")
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)

        # ── 새로고침해도 유지 ──
        pg.reload(wait_until="load")
        pg.wait_for_timeout(900)
        check("새로고침 후에도 홈에 내 사진", pg.locator("#walker img.char-photo").count() == 1)
        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(300)
        check("새로고침 후에도 내 사진 칸 선택", pg.locator('#charList button[data-char="custom"].on').count() == 1)

        # ── 다크 모드 ──
        close_sheet()
        pg.click("#themeBtn")
        pg.wait_for_timeout(400)
        check("다크 모드에서도 사진 표시", pg.locator("#walker img.char-photo").count() == 1)
        pg.screenshot(path=str(OUT / "v1420-hero-custom-dark.png"))
        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(300)
        pg.locator("#sheet-deco").screenshot(path=str(OUT / "v1420-deco-sheet-dark.png"))
        close_sheet()
        pg.click("#themeBtn")
        pg.wait_for_timeout(300)

        # ── 설정: 웹에서는 PC 전용 자동 실행 숨김 ──
        pg.click('[data-nav="settings"]')
        pg.wait_for_timeout(350)
        hidden = pg.evaluate("""() => {
          const row = document.getElementById('autoStartRow');
          if (!row) return 'missing';
          return getComputedStyle(row).display;
        }""")
        check("웹에서 '컴퓨터 켜면 자동 실행'은 숨김(desk-only)", hidden == "none", f"(display:{hidden})")
        pg.screenshot(path=str(OUT / "v1420-settings-web.png"))

        # ── 지우기 ──
        close_sheet()
        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(300)
        pg.click("#charList .char-del")
        pg.wait_for_timeout(600)
        check("지우면 기본 캐릭터(멍뭉이)로 복귀",
              pg.locator("#walker img.char-photo").count() == 0 and pg.locator("#walker img.char-art").count() == 1)
        state = pg.evaluate("() => JSON.parse(localStorage.getItem('studymate.v1') || '{}')")
        check("지우면 저장된 customChar 도 사라짐",
              not state.get("settings", {}).get("customChar")
              and state.get("settings", {}).get("character") != "custom")
        ctx.close()

        # ── 모바일 화면 ──
        ctx2 = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                             is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul")
        m = ctx2.new_page()
        m.on("pageerror", lambda e: errors.append(str(e)))
        m.on("console", lambda x: errors.append(x.text) if x.type == "error" else None)
        m.goto(url, wait_until="load")
        m.wait_for_timeout(900)
        m.click('[data-nav="deco"]')
        m.wait_for_timeout(350)
        m.set_input_files("#charFile", str(photo))
        m.wait_for_timeout(900)
        check("모바일에서도 사진이 홈에 반영", m.locator("#walker img.char-photo").count() == 1)
        m.screenshot(path=str(OUT / "v1420-mobile-deco.png"))
        m.keyboard.press("Escape")
        m.wait_for_timeout(300)
        m.screenshot(path=str(OUT / "v1420-mobile-home.png"))
        overflow = m.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check("모바일 가로 넘침 없음", overflow <= 1, f"({overflow}px)")
        ctx2.close()
        b.close()

    srv.shutdown()
    check("콘솔 오류 없음", not errors, f"({errors[:3]})")
    bad = [c for c in checks if not c[1]]
    print("\n" + ("ALL PASS" if not bad else f"FAILED {len(bad)}건"))
    return 0 if not bad else 1


if __name__ == "__main__":
    sys.exit(main())
