#!/usr/bin/env python3
"""공부메이트 v1.5.2 라이브 검수 — 배포된 GitHub Pages 에서
   상단 '홈' 복귀(시트가 메뉴를 덮지 않음) · 꾸미기(다크 모드·테마 5종·8×7 컬러차트) · 모드 전환 · 콘솔 오류

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-live-v152.py [출력폴더]
"""
import importlib.util
import json
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("qa_local", HERE / "qa-v152-local.py")
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
FIXED = "2026-12-07T14:10:00"
errors, ok = [], True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


SHEETS = ["deco", "settings", "guide"]


def main():
    stamp = int(time.time())
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])

        def open_state(st, width=400, height=760, touch=False):
            ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                      locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch,
                                      is_mobile=touch, service_workers="block")
            if st is not None:
                ctx.add_init_script("try{localStorage.setItem('studymate.v1', %s)}catch(e){}"
                                    % json.dumps(json.dumps(st)))
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            pg.clock.install(time=FIXED)
            pg.goto(URL + f"?cb={stamp}", wait_until="load")
            pg.wait_for_timeout(2400)
            return ctx, pg

        ctx, pg = open_state(None)
        ver = pg.evaluate("document.documentElement.dataset.appVersion")
        check("라이브 버전 1.5.2", ver == "1.5.2", str(ver))
        ctx.close()

        # ── 상단 '홈' 복귀 ──
        ctx, pg = open_state(qa.base_state())
        bar_h = pg.evaluate("document.querySelector('.topbar').getBoundingClientRect().height")
        for name in SHEETS:
            pg.click(f"#menu [data-nav='{name}']")
            pg.wait_for_timeout(600)
            top = pg.evaluate(f"document.getElementById('sheet-{name}').getBoundingClientRect().top")
            covered = pg.evaluate("""(() => {
                const b = document.querySelector("#menu [data-nav='home']");
                const r = b.getBoundingClientRect();
                const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                return !(el === b || b.contains(el));
            })()""")
            check(f"라이브 — {name} 시트가 상단 메뉴를 덮지 않음", abs(top - bar_h) < 2 and not covered,
                  f"top={top} bar={bar_h} covered={covered}")
            pg.click("#menu [data-nav='home']")
            pg.wait_for_timeout(500)
            check(f"라이브 — {name} 시트에서 '홈'으로 즉시 복귀",
                  pg.evaluate("!document.querySelectorAll('.sheet.open').length"))
        pg.click("#modeChip")
        pg.wait_for_timeout(500)
        pg.click("#menu [data-nav='home']")
        pg.wait_for_timeout(450)
        check("라이브 — 모드 시트에서도 '홈' 복귀", pg.evaluate("!document.querySelectorAll('.sheet.open').length"))

        # ── 꾸미기 — 다크 모드 · 테마 5종 · 8×7 ──
        pg.click("#menu [data-nav='deco']")
        pg.wait_for_timeout(700)
        names = pg.evaluate("[...document.querySelectorAll('#themeList .theme-card b')].map(b => b.textContent.trim())")
        check("라이브 — 테마 5종", names == [n for _, n, _ in qa.THEMES], str(names))
        chips = pg.evaluate("[...document.querySelectorAll('#themeList .theme-card')].map(c => c.querySelectorAll('.theme-chips i').length)")
        check("라이브 — 테마 카드 3색 칩", chips == [3, 3, 3, 3, 3], str(chips))
        tiles = pg.evaluate("[...document.querySelectorAll('#palGrid .pal-tile')].map(b => b.dataset.palColor)")
        check("라이브 — 컬러차트 56칸(8열×7행)", len(tiles) == 56, str(len(tiles)))
        check("라이브 — 첫 줄 8색(파스텔)", tiles[:8] == qa.COL_FIRST, str(tiles[:8]))
        check("라이브 — 맨 아래 줄 순백→검정", tiles[-8:] == qa.GRAY_ROW, str(tiles[-8:]))
        check("라이브 — CSS Grid 8열",
              len(pg.evaluate("getComputedStyle(document.getElementById('palGrid')).gridTemplateColumns").split()) == 8)
        pg.click("[data-theme-id='terracotta']")
        pg.wait_for_timeout(700)
        pal = json.loads(pg.evaluate("localStorage.getItem('studymate.v1')"))["settings"]["palette"]
        check("라이브 — 테마 누르면 팔레트 4부위 한 번에", all(pal.values()) and pal["bg"] == "#faede3", str(pal))
        pg.click("#decoDark")
        pg.wait_for_timeout(800)
        check("라이브 — 다크 스위치 → 다크 + 테마 유지",
              pg.evaluate("document.documentElement.dataset.theme") == "dark"
              and pg.evaluate("document.querySelector('#themeList .theme-card.on')?.dataset.themeId") == "terracotta")
        pg.screenshot(path=str(OUT / "v152-live-deco-dark.png"))
        pg.click("#decoDark")
        pg.wait_for_timeout(600)
        pg.click("#palReset")
        pg.wait_for_timeout(600)
        st = json.loads(pg.evaluate("localStorage.getItem('studymate.v1')"))
        check("라이브 — '모드 기본 색으로' 초기화",
              st["settings"]["palette"] == {"point": "", "card": "", "bg": "", "text": ""})
        pg.screenshot(path=str(OUT / "v152-live-deco.png"))
        ctx.close()

        # ── 모드 전환 · 주간 시간표 ──
        ctx, pg = open_state(qa.base_state())
        for m in ["college", "high", "job", "exam", "worker", "general"]:
            pg.click("#modeChip")
            pg.wait_for_timeout(450)
            pg.click(f"[data-mode='{m}']")
            pg.wait_for_timeout(900)
            check(f"라이브 — {m} 모드 전환", pg.evaluate("document.documentElement.dataset.mode") == m)
        pg.click("#modeChip")
        pg.wait_for_timeout(450)
        pg.click("[data-mode='college']")
        pg.wait_for_timeout(900)
        pg.click("[data-tab='school']")
        pg.wait_for_timeout(700)
        check("라이브 — 대학생 주간 시간표", pg.evaluate("document.querySelectorAll('.wk-blk').length") == 2,
              str(pg.evaluate("document.querySelectorAll('.wk-blk').length")))
        ctx.close()

        check("라이브 콘솔 오류 0건", len(errors) == 0, "; ".join(errors[:6]))
        browser.close()
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
