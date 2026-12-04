#!/usr/bin/env python3
"""공부메이트 v1.4.25 검수 — 기본 캐릭터 아홉
(멍뭉이·미어캣·후드·학생·고양이·토끼·곰돌이 + 주디(서류)·주디(노트북))

확인하는 것
- 꾸미기 캐릭터 칸이 9 + '내 이미지 올리기' 로 뜨고 이름이 모두 맞는지
- 아홉을 차례로 눌러 히어로(#walker)·미니(#miniChar)·미리보기(#decoPreview)에
  그 그림이 실제로 로드(256×256)되고 바뀌는지
- 그림이 투명 PNG 인지(모서리 alpha 0) — 외부 흰 바탕만 지우고 몸통/종이 안쪽 흰색은 남았는지
- 고른 캐릭터가 새로고침 뒤에도 남는지, 예전 'husky' 저장값이 멍뭉이로 바뀌는지
- 서비스워커 캐시가 studymate-v33 이고 새 그림 둘이 캐시 목록에 있는지
- 다크 테마에서도 그림이 보이는지
- 콘솔 오류 0건

사용법: python3 tools/qa-v1425-local.py [출력폴더]
"""
import pathlib
import sys
import threading
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)

VERSION = "1.4.25"

CHARS = [
    ("doodleDog", "멍뭉이", "char-doodle-dog.png"),
    ("doodleMeerkat", "미어캣", "char-doodle-meerkat.png"),
    ("doodleHoodie", "후드", "char-doodle-hoodie.png"),
    ("doodleStudent", "학생", "char-doodle-student.png"),
    ("doodleCat", "고양이", "char-doodle-cat.png"),
    ("doodleRabbit", "토끼", "char-doodle-rabbit.png"),
    ("doodleBear", "곰돌이", "char-doodle-bear.png"),
    ("judyPapers", "주디(서류)", "char-judy-papers.png"),
    ("judyLaptop", "주디(노트북)", "char-judy-laptop.png"),
]


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def log_message(self, *a):
        pass


def serve():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/index.html"


def set_and_lock(pg, patch):
    """저장값을 직접 고친 뒤 새로고침 전에 앱이 덮어쓰지 못하게 setItem 을 잠근다."""
    pg.evaluate("""(patch) => {
      const st = JSON.parse(localStorage.getItem('studymate.v1') || '{}');
      st.settings = Object.assign(st.settings || {}, patch);
      localStorage.setItem('studymate.v1', JSON.stringify(st));
      localStorage.setItem = () => {};
    }""", patch)


def main():
    srv, url = serve()
    base = url.rsplit("/", 1)[0]
    errors = []
    checks = []

    def check(name, ok, detail=""):
        checks.append((name, bool(ok), detail))
        print(("PASS" if ok else "FAIL"), "—", name, detail)

    # 그림 파일이 서버에서 실제로 200 으로 오는지
    for key, label, file in CHARS:
        try:
            with urllib.request.urlopen(f"{base}/assets/{file}", timeout=5) as r:
                size = len(r.read())
            check(f"{label} 그림 HTTP 200 ({file})", r.status == 200 and size > 4000, f"({size}B)")
        except Exception as e:  # noqa: BLE001
            check(f"{label} 그림 HTTP 200 ({file})", False, f"({e})")

    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                            locale="ko-KR", timezone_id="Asia/Seoul")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.goto(url, wait_until="load")
        pg.wait_for_timeout(900)

        ver = pg.evaluate("() => document.documentElement.dataset.appVersion")
        check(f"버전 표시가 {VERSION}", ver == VERSION, f"({ver})")

        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(350)
        tiles = pg.locator("#charList button").count()
        names = pg.evaluate("() => [...document.querySelectorAll('#charList button span')].map(s => s.textContent)")
        check("꾸미기: 캐릭터 9칸 + 내 이미지 올리기 1칸", tiles == 10, f"({tiles}칸 {names})")
        for _, label, _ in CHARS:
            check(f"칸 이름 '{label}'", label in names, f"({names})")

        # 칸 안 썸네일이 모두 실제로 로드됐는지
        thumbs = pg.evaluate("""async () => {
          const imgs = [...document.querySelectorAll('#charList img.char-art')];
          await Promise.all(imgs.map(i => i.complete ? null : new Promise(r => { i.onload = r; i.onerror = r; setTimeout(r, 2000); })));
          return imgs.map(i => ({ src: i.getAttribute('src'), w: i.naturalWidth, h: i.naturalHeight }));
        }""")
        check("칸 썸네일 9개가 모두 로드(256×256)", len(thumbs) == 9 and all(t["w"] == 256 and t["h"] == 256 for t in thumbs),
              f"({[(t['src'].split('/')[-1], t['w']) for t in thumbs]})")

        pg.locator("#charList").screenshot(path=str(OUT / "v1425-char-grid-light.png"))

        # 하나씩 눌러 히어로·미니·미리보기가 바뀌는지
        for key, label, file in CHARS:
            pg.click(f'#charList button[data-char="{key}"]')
            pg.wait_for_timeout(260)
            got = pg.evaluate("""async () => {
              const pick = (sel) => {
                const i = document.querySelector(sel);
                return i ? { src: i.getAttribute('src'), w: i.naturalWidth, h: i.naturalHeight } : null;
              };
              const hero = pick('#walker img.char-art');
              const mini = pick('#miniChar img.char-art');
              const prev = pick('#decoPreview img.char-art');
              return {
                hero, mini, prev,
                on: (document.querySelector('#charList button.on') || {}).dataset ? document.querySelector('#charList button.on').dataset.char : null,
                saved: (JSON.parse(localStorage.getItem('studymate.v1') || '{}').settings || {}).character,
              };
            }""")
            want = f"assets/{file}"
            ok = (got["hero"] and got["hero"]["src"] == want and got["hero"]["w"] == 256
                  and got["mini"] and got["mini"]["src"] == want
                  and got["prev"] and got["prev"]["src"] == want
                  and got["on"] == key and got["saved"] == key)
            check(f"'{label}' 고르면 히어로·미니·미리보기 모두 바뀜", ok, f"({got})")
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(220)
            pg.locator("#walker").screenshot(path=str(OUT / f"v1425-hero-{key}.png"))
            pg.click('[data-nav="deco"]')
            pg.wait_for_timeout(300)

        pg.keyboard.press("Escape")
        pg.wait_for_timeout(240)

        # 그림에 투명 배경이 살아 있는지 (칸 썸네일의 모서리)
        alpha = pg.evaluate("""async () => {
          const out = {};
          for (const img of document.querySelectorAll('#charList img.char-art')) {
            const c = document.createElement('canvas');
            c.width = img.naturalWidth; c.height = img.naturalHeight;
            const g = c.getContext('2d');
            g.drawImage(img, 0, 0);
            const d = g.getImageData(0, 0, c.width, c.height).data;
            let clear = 0, solid = 0;
            for (let i = 3; i < d.length; i += 4) { if (d[i] === 0) clear++; else if (d[i] > 250) solid++; }
            out[img.getAttribute('src').split('/').pop()] = { corner: d[3], clear, solid };
          }
          return out;
        }""")
        for _, label, file in CHARS:
            a = alpha.get(file) or {}
            check(f"'{label}' 그림이 투명 PNG (모서리 alpha 0 · 몸통 alpha 255)",
                  a.get("corner") == 0 and a.get("clear", 0) > 1000 and a.get("solid", 0) > 1000, f"({a})")

        # 서비스워커 캐시 버전과 새 그림 두 개
        sw = pg.evaluate("""async () => {
          const r = await fetch('sw.js', { cache: 'no-store' });
          return await r.text();
        }""")
        check("서비스워커 캐시 studymate-v33", "const CACHE = 'studymate-v33';" in sw, "")
        for _, label, file in CHARS:
            check(f"서비스워커 캐시 목록에 '{label}' 그림", f"./assets/{file}" in sw, "")

        # 골라 둔 캐릭터가 새로고침 뒤에도 남는지
        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(300)
        pg.click('#charList button[data-char="judyLaptop"]')
        pg.wait_for_timeout(260)
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(200)
        pg.reload(wait_until="load")
        pg.wait_for_timeout(900)
        kept = pg.evaluate("() => document.querySelector('#walker img.char-art')?.getAttribute('src')")
        check("고른 주디(노트북)가 새로고침 뒤에도 남음", kept == "assets/char-judy-laptop.png", f"({kept})")

        # 예전 'husky' 저장값 → 멍뭉이
        set_and_lock(pg, {'character': 'husky'})
        pg.reload(wait_until="load")
        pg.wait_for_timeout(900)
        old = pg.evaluate("() => ({ key: (JSON.parse(localStorage.getItem('studymate.v1')||'{}').settings||{}).character, art: document.querySelector('#walker img.char-art')?.getAttribute('src') })")
        check("예전 'husky' 저장값이 멍뭉이로 자동 전환", old["key"] == "doodleDog" and old["art"] == "assets/char-doodle-dog.png", f"({old})")

        # 다크 테마에서도 보이는지 (새로 넣은 주디(서류)로)
        set_and_lock(pg, {'character': 'judyPapers', 'theme': 'dark'})
        pg.reload(wait_until="load")
        pg.wait_for_timeout(900)
        dark = pg.evaluate("""() => ({
          theme: document.documentElement.dataset.theme,
          art: document.querySelector('#walker img.char-art')?.getAttribute('src'),
          w: document.querySelector('#walker img.char-art')?.naturalWidth,
          mini: document.querySelector('#miniChar img.char-art')?.getAttribute('src'),
        })""")
        check("다크 테마에서도 주디(서류) 그림이 히어로·미니에 뜸",
              dark["theme"] == "dark" and dark["art"] == "assets/char-judy-papers.png" and dark["w"] == 256
              and dark["mini"] == "assets/char-judy-papers.png", f"({dark})")
        pg.locator("#walker").screenshot(path=str(OUT / "v1425-hero-dark-judy-papers.png"))

        pg.click('[data-nav="deco"]')
        pg.wait_for_timeout(320)
        pg.locator("#charList").screenshot(path=str(OUT / "v1425-char-grid-dark.png"))
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(200)

        ctx.close()
        b.close()

    srv.shutdown()
    check("콘솔 오류 0건", not errors, f"({errors[:3]})")
    failed = [c for c in checks if not c[1]]
    print(f"\n{len(checks) - len(failed)}/{len(checks)} 통과")
    if failed:
        for name, _, detail in failed:
            print("FAIL:", name, detail)
        return 1
    print("ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
