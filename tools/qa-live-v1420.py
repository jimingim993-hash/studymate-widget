#!/usr/bin/env python3
"""배포된 라이브 페이지(v1.4.20) 검수 — 실제 GitHub Pages 에서 내 이미지 올리기

- 배포 버전이 1.4.20 인지 (data-app-version · 서비스워커)
- 꾸미기 `＋ 내 이미지 올리기` → 홈 히어로·미리보기·접은 상자에 반영
- 새로고침해도 유지 (localStorage)
- 다크 모드·모바일 화면
- `내 사진` × 로 지우기
- 웹에서는 '컴퓨터 켜면 자동 실행'이 숨겨짐

사용법: python3 tools/qa-live-v1420.py [출력폴더]
"""
import json
import pathlib
import sys

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
PHOTO = OUT / "v1420-live-photo.jpg"


def make_photo():
    img = Image.new("RGB", (900, 1400), (247, 236, 220))
    d = ImageDraw.Draw(img)
    for y in range(1400):
        t = y / 1400
        d.line([(0, y), (900, y)], fill=(int(250 - 40 * t), int(238 - 30 * t), int(222 - 20 * t)))
    d.ellipse((250, 380, 650, 900), fill=(246, 214, 178))
    d.ellipse((330, 520, 410, 600), fill=(60, 52, 48))
    d.ellipse((490, 520, 570, 600), fill=(60, 52, 48))
    d.arc((350, 620, 550, 780), 20, 160, fill=(180, 110, 100), width=18)
    d.ellipse((150, 900, 750, 1400), fill=(196, 214, 190))
    img.save(PHOTO, "JPEG", quality=92)
    return PHOTO


def main():
    photo = make_photo()
    ok = True
    errors = []

    def check(name, cond, detail=""):
        nonlocal ok
        ok = ok and bool(cond)
        print(("PASS" if cond else "FAIL"), "—", name, detail)

    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                            locale="ko-KR", timezone_id="Asia/Seoul")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.goto(URL, wait_until="load")
        pg.wait_for_timeout(1800)
        pg.reload(wait_until="load")        # 새 서비스워커(v28)로 한 번 더
        pg.wait_for_timeout(1500)

        ver = pg.evaluate("() => document.documentElement.dataset.appVersion")
        sw = pg.evaluate("() => navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL")
        check("배포 버전 1.4.20", ver == "1.4.20", f"(v{ver})")
        check("서비스워커가 붙음", bool(sw), f"({sw})")

        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(400)
        check("꾸미기에 '내 이미지 올리기' 칸", pg.locator('[data-char-upload="1"]').count() == 1)
        pg.locator("#sheet-deco").screenshot(path=str(OUT / "v1420-live-deco-before.png"))

        pg.set_input_files("#charFile", str(photo))
        pg.wait_for_timeout(1000)
        src = pg.evaluate("() => { const i = document.querySelector('#walker img.char-photo'); return i ? i.src : ''; }")
        check("업로드 → 홈 히어로에 내 사진", src.startswith("data:image"), f"({src[:30]}…)")
        dims = pg.evaluate("""async () => {
          const i = document.querySelector('#walker img.char-photo');
          if (!i) return null;
          if (!i.complete) await new Promise(r => { i.onload = r; i.onerror = r; setTimeout(r, 1500); });
          return { w: i.naturalWidth, h: i.naturalHeight, bytes: i.src.length };
        }""")
        check("256px 이하 정사각형으로 저장", dims and dims["w"] == dims["h"] and dims["w"] <= 256, f"({dims})")
        check("미리보기·접은 상자에도 사진",
              pg.locator("#decoPreview img.char-photo").count() == 1 and pg.locator("#miniChar img.char-photo").count() == 1)
        pg.locator("#sheet-deco").screenshot(path=str(OUT / "v1420-live-deco-after.png"))
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(350)
        pg.screenshot(path=str(OUT / "v1420-live-hero-custom.png"))

        pg.reload(wait_until="load")
        pg.wait_for_timeout(1500)
        check("새로고침해도 유지", pg.locator("#walker img.char-photo").count() == 1)
        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(350)
        check("새로고침 후에도 '내 사진' 선택", pg.locator('#charList button[data-char="custom"].on').count() == 1)
        state = pg.evaluate("() => JSON.parse(localStorage.getItem('studymate.v1') || '{}')")
        check("저장된 값에 customChar", str(state.get("settings", {}).get("customChar", "")).startswith("data:image/"))

        pg.keyboard.press("Escape")
        pg.click("#themeBtn")
        pg.wait_for_timeout(450)
        pg.screenshot(path=str(OUT / "v1420-live-hero-custom-dark.png"))
        pg.click("#themeBtn")
        pg.wait_for_timeout(350)

        pg.click('[data-nav="settings"]')
        pg.wait_for_timeout(400)
        hidden = pg.evaluate("() => { const r = document.getElementById('autoStartRow'); return r ? getComputedStyle(r).display : 'missing'; }")
        check("웹에서 '컴퓨터 켜면 자동 실행' 숨김", hidden == "none", f"(display:{hidden})")
        pg.screenshot(path=str(OUT / "v1420-live-settings.png"))

        pg.keyboard.press("Escape")
        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(350)
        pg.click("#charList .char-del")
        pg.wait_for_timeout(700)
        check("× 로 지우면 기본 캐릭터", pg.locator("#walker img.char-photo").count() == 0 and pg.locator("#walker svg").count() == 1)
        ctx.close()

        ctx2 = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                             is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul")
        m = ctx2.new_page()
        m.on("pageerror", lambda e: errors.append(str(e)))
        m.on("console", lambda x: errors.append(x.text) if x.type == "error" else None)
        m.goto(URL, wait_until="load")
        m.wait_for_timeout(2000)
        m.click('[data-nav="deco"]')
        m.wait_for_timeout(400)
        m.set_input_files("#charFile", str(photo))
        m.wait_for_timeout(1000)
        check("모바일에서도 사진 반영", m.locator("#walker img.char-photo").count() == 1)
        m.locator("#sheet-deco").screenshot(path=str(OUT / "v1420-live-mobile-deco.png"))
        overflow = m.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check("모바일 가로 넘침 없음", overflow <= 1, f"({overflow}px)")
        ctx2.close()
        b.close()

    check("콘솔 오류 없음", not errors, f"({errors[:3]})")
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
