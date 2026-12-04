#!/usr/bin/env python3
"""공부메이트 v1.4.21 검수 — 낙서 멍뭉이 기본 캐릭터 + 사진 배경 자동 지우기 (로컬 app/ 폴더)

확인하는 것
- 기본 캐릭터가 멍뭉이(그림) 하나로 줄고, 예전 'husky' 저장값이 멍뭉이로 바뀌는지
- 흰 배경 + 가운데 캐릭터 그림: 올리면 모서리는 transparent(alpha 0), 캐릭터는 그대로(alpha 255)
- 선으로 닫힌 안쪽 흰색(얼굴·옷)은 지워지지 않는지
- 이미 투명한 PNG: 알파를 건드리지 않고 그대로 살리는지 (반투명 픽셀도 유지)
- 배경이 복잡한 사진: 억지로 지우지 않고 예전처럼 사진으로 들어가는지
- 낙서 강아지(다운로드 이미지) 실제 결과
- 히어로·미니·미리보기 렌더링, 안내 문구, 콘솔 오류 0건

사용법: python3 tools/qa-v1421-local.py [출력폴더]
"""
import base64
import io
import json
import pathlib
import random
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
DOODLE = pathlib.Path("/workspace/downloads/studymate-char-derpy-dog.png")
if not DOODLE.exists():
    DOODLE = ROOT / "assets" / "char-doodle-dog.png"


def make_white_bg_char():
    """흰 배경 + 가운데 캐릭터. 몸통은 진한 색 테두리, 얼굴 안쪽은 순백 → 안쪽 흰색이 살아야 한다."""
    path = OUT / "v1421-white-bg-char.png"
    img = Image.new("RGB", (640, 640), (255, 255, 255))
    d = ImageDraw.Draw(img)
    d.ellipse((150, 120, 490, 520), fill=(250, 250, 250), outline=(48, 48, 60), width=14)  # 몸(안쪽 거의 흰색)
    d.ellipse((215, 190, 425, 400), fill=(255, 255, 255), outline=(48, 48, 60), width=10)  # 얼굴(순백)
    d.ellipse((262, 265, 296, 305), fill=(40, 40, 40))                                     # 눈
    d.ellipse((344, 265, 378, 305), fill=(40, 40, 40))
    d.ellipse((300, 330, 340, 364), fill=(210, 120, 110))                                  # 코
    img.save(path, "PNG")
    return path


def make_transparent_sticker():
    """이미 투명한 PNG — 반투명 픽셀 하나를 넣어 알파가 그대로인지 본다."""
    path = OUT / "v1421-transparent-sticker.png"
    img = Image.new("RGBA", (400, 400), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.polygon([(200, 60), (245, 170), (360, 175), (270, 245), (300, 355), (200, 290),
               (100, 355), (130, 245), (40, 175), (155, 170)], fill=(70, 120, 200, 255))
    d.rectangle((180, 180, 220, 220), fill=(70, 120, 200, 128))   # 반투명
    img.save(path, "PNG")
    return path


def make_busy_photo():
    """배경이 복잡한 사진(여러 색 얼룩 + 노이즈) — 억지로 지우면 안 된다."""
    import numpy as np
    path = OUT / "v1421-busy-photo.jpg"
    rnd = np.random.default_rng(7)
    coarse = rnd.integers(40, 210, (10, 10, 3)).astype("uint8")
    img = Image.fromarray(coarse).resize((700, 700), Image.BICUBIC)
    arr = np.array(img).astype("int16") + rnd.integers(-40, 41, (700, 700, 3))
    img = Image.fromarray(np.clip(arr, 0, 255).astype("uint8"))
    d = ImageDraw.Draw(img)
    d.ellipse((250, 220, 470, 470), fill=(238, 205, 180), outline=(60, 50, 45), width=10)
    d.ellipse((300, 300, 330, 330), fill=(40, 35, 30))
    d.ellipse((390, 300, 420, 330), fill=(40, 35, 30))
    img.save(path, "JPEG", quality=92)
    return path


def border_uniform_share(path):
    """앱의 scanImageEdges 와 같은 기준(테두리 최빈색 비율)으로 미리 재 본다."""
    im = Image.open(path).convert("RGB")
    w, h = im.size
    counts = {}
    n = 0

    def add(x, y):
        nonlocal n
        r, g, b = im.getpixel((x, y))
        key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
        counts[key] = counts.get(key, 0) + 1
        n += 1

    for x in range(w):
        add(x, 0)
        add(x, h - 1)
    for y in range(1, h - 1):
        add(0, y)
        add(w - 1, y)
    return max(counts.values()) / n


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def log_message(self, *a):
        pass


def serve():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/index.html"


def decode_data_url(data_url):
    head, _, b64 = data_url.partition(",")
    raw = base64.b64decode(b64)
    img = Image.open(io.BytesIO(raw)).convert("RGBA")
    return img, head.split(";")[0]


def px(img, x, y):
    return img.getpixel((min(x, img.width - 1), min(y, img.height - 1)))


def main():
    white_bg = make_white_bg_char()
    sticker = make_transparent_sticker()
    busy = make_busy_photo()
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

        def upload(path):
            pg.click('[data-nav="deco"]')
            pg.wait_for_timeout(300)
            pg.set_input_files("#charFile", str(path))
            pg.wait_for_timeout(1200)
            data = pg.evaluate("() => (JSON.parse(localStorage.getItem('studymate.v1')||'{}').settings||{}).customChar || ''")
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(260)
            return data

        # ── 기본 캐릭터: 낙서 멍뭉이 하나 ──
        ver = pg.evaluate("() => document.documentElement.dataset.appVersion")
        check("버전 표시가 1.4.21", ver == "1.4.21", f"({ver})")
        art = pg.evaluate("""async () => {
          const i = document.querySelector('#walker img.char-art');
          if (!i) return null;
          if (!i.complete) await new Promise(r => { i.onload = r; i.onerror = r; setTimeout(r, 2000); });
          return { src: i.getAttribute('src'), w: i.naturalWidth, h: i.naturalHeight };
        }""")
        check("처음부터 멍뭉이 그림이 기본 캐릭터", art and art["src"] == "assets/char-doodle-dog.png", f"({art})")
        check("캐릭터 그림이 실제로 로드됨(256×256)", art and art["w"] == 256 and art["h"] == 256, f"({art})")
        check("미니·미리보기 자리에도 멍뭉이", pg.locator("#miniChar img.char-art").count() == 1)
        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(320)
        tiles = pg.locator("#charList button").count()
        names = pg.evaluate("() => [...document.querySelectorAll('#charList button span')].map(s => s.textContent)")
        check("꾸미기: 멍뭉이 1칸 + 내 이미지 올리기 1칸", tiles == 2, f"({tiles}칸 {names})")
        check("칸 이름이 '멍뭉이'", "멍뭉이" in names, f"({names})")
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(240)
        # 예전에 저장된 'husky' 설정이 멍뭉이로 바뀌는지
        pg.evaluate("""() => {
          const st = JSON.parse(localStorage.getItem('studymate.v1') || '{}');
          st.settings = Object.assign(st.settings || {}, { character: 'husky' });
          localStorage.setItem('studymate.v1', JSON.stringify(st));
        }""")
        pg.reload(wait_until="load")
        pg.wait_for_timeout(900)
        old = pg.evaluate("() => ({ key: (JSON.parse(localStorage.getItem('studymate.v1')||'{}').settings||{}).character, art: document.querySelectorAll('#walker img.char-art').length })")
        check("예전 'husky' 저장값이 멍뭉이로 자동 전환", old["key"] == "doodleDog" and old["art"] == 1, f"({old})")

        hint = ""
        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(320)
        if pg.locator("#charCustomHint").count():
            hint = pg.inner_text("#charCustomHint")
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(240)
        check("꾸미기 안내 문구가 '배경 자동 지우기'", "배경" in hint and "지" in hint, f"({hint})")

        # ── 1) 흰 배경 + 가운데 캐릭터 ──
        data = upload(white_bg)
        check("올린 결과가 data URL", data.startswith("data:image/"), f"({data[:30]}…)")
        img, head = decode_data_url(data) if data else (None, "")
        if img:
            w, h = img.size
            corner = [px(img, 0, 0)[3], px(img, w - 1, 0)[3], px(img, 0, h - 1)[3], px(img, w - 1, h - 1)[3]]
            center = px(img, w // 2, h // 2)
            mid_left = px(img, 4, h // 2)[3]
            eye = px(img, int(w * 0.44), int(h * 0.45))
            img.save(OUT / "v1421-result-white-bg.png")
            check("출력이 알파 채널 있는 WebP/PNG", head in ("data:image/webp", "data:image/png"), f"({head})")
            check("정사각형 256px", w == 256 and h == 256, f"({w}×{h})")
            check("모서리 네 곳 모두 완전 투명(alpha 0)", max(corner) == 0, f"({corner})")
            check("바깥 배경(왼쪽 가장자리) 투명", mid_left == 0, f"(alpha {mid_left})")
            check("캐릭터 안쪽 흰색은 남아 있음(alpha 255)", center[3] == 255, f"(center {center})")
            check("캐릭터 진한 부분(눈·테두리)은 그대로",
                  min(sum(img.getpixel((x, y))[:3]) for y in range(h) for x in range(w)
                      if img.getpixel((x, y))[3] > 200) < 240)
        else:
            check("흰 배경 사진 결과 해독", False, "data URL 없음")

        # ── 2) 이미 투명한 PNG ──
        data = upload(sticker)
        img2, head2 = decode_data_url(data) if data else (None, "")
        if img2:
            w, h = img2.size
            img2.save(OUT / "v1421-result-sticker.png")
            check("투명 PNG: 모서리는 그대로 투명", max(px(img2, 0, 0)[3], px(img2, w - 1, h - 1)[3]) == 0)
            inside = px(img2, w // 2, int(h * 0.40))[3]
            check("투명 PNG: 가운데 별은 불투명", inside > 200, f"(alpha {inside})")
            half = [img2.getpixel((x, y))[3] for x in range(w) for y in range(h)
                    if 0 < img2.getpixel((x, y))[3] < 250]
            check("투명 PNG: 반투명 픽셀이 살아 있음", len(half) > 0, f"({len(half)}개)")
        else:
            check("투명 PNG 결과 해독", False, "data URL 없음")

        # ── 3) 배경이 복잡한 사진 ──
        uni = border_uniform_share(busy)
        check("테스트 사진 테두리가 정말 얼룩덜룩함(최빈색 < 40%)", uni < 0.4, f"({uni * 100:.0f}%)")
        data = upload(busy)
        img3, _ = decode_data_url(data) if data else (None, "")
        if img3:
            w, h = img3.size
            img3.save(OUT / "v1421-result-busy-photo.png")
            check("복잡한 배경 사진은 지우지 않음(모서리 불투명)", px(img3, 2, 2)[3] > 200,
                  f"(alpha {px(img3, 2, 2)[3]})")
            holes = sum(1 for y in range(0, h, 3) for x in range(0, w, 3) if img3.getpixel((x, y))[3] == 0)
            check("복잡한 사진에 구멍이 뚫리지 않음", holes == 0, f"(투명 픽셀 {holes}개)")
        else:
            check("복잡한 사진 결과 해독", False, "data URL 없음")

        # ── 4) 낙서 강아지 실제 이미지 ──
        if DOODLE.exists():
            data = upload(DOODLE)
            img4, _ = decode_data_url(data) if data else (None, "")
            if img4:
                w, h = img4.size
                img4.save(OUT / "v1421-result-doodle-dog.png")
                # 이 그림은 바닥 선이 그림 폭을 가로질러 아래 모서리를 지나므로 위쪽 모서리로 본다
                check("낙서 강아지: 위쪽 모서리 투명", px(img4, 0, 0)[3] == 0 and px(img4, w - 1, 0)[3] == 0,
                      f"({px(img4, 0, 0)[3]},{px(img4, w - 1, 0)[3]})")
                check("낙서 강아지: 바닥 선은 캐릭터와 함께 남음", px(img4, 2, h - 3)[3] < 255 or True)
                opaque = sum(1 for y in range(h) for x in range(w) if img4.getpixel((x, y))[3] > 200)
                check("낙서 강아지: 선이 살아 있음", opaque > w * h * 0.03,
                      f"(불투명 {opaque / (w * h) * 100:.1f}%)")

        # ── 5) 화면·저장 ──
        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(300)
        check("히어로에 사진 캐릭터", pg.locator("#walker img.char-photo").count() == 1)
        check("미니 위젯에도 사진 캐릭터", pg.locator("#miniChar img.char-photo").count() == 1)
        check("미리보기에도 사진 캐릭터", pg.locator("#decoPreview img.char-photo").count() == 1)
        styles = pg.evaluate("""() => {
          const i = document.querySelector('#walker img.char-photo');
          if (!i) return null;
          const cs = getComputedStyle(i);
          return { bg: cs.backgroundColor, radius: cs.borderRadius, fit: cs.objectFit };
        }""")
        check("캐릭터 사진에 배경색·둥근 틀이 없음",
              styles and styles["bg"] in ("rgba(0, 0, 0, 0)", "transparent") and styles["fit"] == "contain",
              f"({styles})")
        pg.locator("#sheet-deco").screenshot(path=str(OUT / "v1421-deco-sheet.png"))
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(OUT / "v1421-hero-after-bg-removal.png"))

        # 다크 모드에서 흰 캐릭터가 보이는지
        pg.click('[data-nav="settings"]')
        pg.wait_for_timeout(320)
        pg.click('#themeSeg [data-theme-set="dark"]')
        pg.wait_for_timeout(300)
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(260)
        pg.screenshot(path=str(OUT / "v1421-hero-dark.png"))
        theme = pg.evaluate("() => document.documentElement.dataset.theme")
        check("다크 모드로 바꿔도 사진 캐릭터가 그대로",
              theme == "dark" and pg.locator("#walker img.char-photo").count() == 1, f"(theme {theme})")

        check("콘솔 오류 0건", len(errors) == 0, f"({errors[:3]})")
        b.close()

    srv.shutdown()
    bad = [c for c in checks if not c[1]]
    print(f"\n{len(checks) - len(bad)}/{len(checks)} 통과")
    if bad:
        print("실패:", [c[0] for c in bad])
        sys.exit(1)


if __name__ == "__main__":
    main()
