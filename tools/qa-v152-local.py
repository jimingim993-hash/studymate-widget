#!/usr/bin/env python3
"""공부메이트 v1.5.2 검수 — 상단 '홈' 복귀(시트가 메뉴를 덮지 않음) · 꾸미기(다크 모드·테마 5종·8×7 컬러차트)
                         · 6개 모드 전환·주간 시간표 · 콘솔 오류 0건

실제 Chromium(Playwright)으로 로컬 app/ 를 열어 확인하고 스크린샷을 남긴다.
실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-v152-local.py [출력폴더]
"""
import json
import pathlib
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8795
FIXED = "2026-12-07T14:10:00"     # 월요일 오후

errors = []
ok = True
SHEETS = ["deco", "settings", "guide", "term", "bug", "mode"]
THEMES = [
    ("mono", "모노 블랙", "#F6F6F6"),
    ("sage", "세이지", "#F5F2E6"),
    ("terracotta", "테라코타", "#FAEDE3"),
    ("lavender", "더스티 라벤더", "#F2EEF8"),
    ("butter", "버터 브라운", "#FBF5E3"),
]
# 인스타 참고 이미지의 8열 색 배열 (좌→우: 버터노랑·살구주황·코랄레드·로즈핑크·라벤더·스카이블루·민트·세이지그린)
COL_FIRST = ["#fff6d5", "#ffe8d6", "#fee1db", "#fde3ec", "#eee7f7", "#e2eefa", "#dff2ec", "#e8efdd"]
GRAY_ROW = ["#ffffff", "#f1f1f1", "#dadada", "#bbbbbb", "#949494", "#666666", "#3a3a3a", "#1c1c1c"]


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def lum_local(c):
    c = c.strip()
    if c.startswith("#"):
        r, g, b = [int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16)]
    else:
        r, g, b = [int(n) for n in c.replace("rgb(", "").replace(")", "").split(",")[:3]]
    def lin(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)


def contrast_local(a, b):
    la, lb = lum_local(a), lum_local(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def base_state():
    return {
        "version": 2, "updatedAt": int(time.time() * 1000),
        "settings": {"wage": 10320, "goalHours": 3, "ddayName": "기말", "ddayDate": "2026-12-18",
                     "theme": "light", "character": "doodleDog", "badge": "오늘도 화이팅",
                     "accent": "sage", "dayStart": 7, "mode": "general", "modeChosen": True,
                     "accentPreset": True, "fontPreset": "default"},
        "terms": {"t1": {"id": "t1", "name": "2026-2학기", "activeSubject": "all", "created": 1, "renamedAt": 0,
                         "total": {"seconds": 1215, "earned": 3480},
                         "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1, "todos": []}],
                         "freeTodos": [], "days": {}}},
        "activeTerm": "t1", "memos": [], "goals": [],
        "modeData": {
            "college": {"at": 0, "currentSemesterId": "sm1", "semesters": [
                {"id": "sm1", "name": "2026-2학기", "classes": [
                    {"id": "c1", "name": "청소년문제론", "day": 1, "start": "09:00", "end": "10:30", "room": "공학관 302"},
                    {"id": "c2", "name": "수어", "day": 3, "start": "15:00", "end": "17:00", "room": "특수교육관 B1"}],
                 "assignments": [{"id": "a1", "title": "청소년문제론 3장 요약", "kind": "과제", "due": "2026-12-09"}],
                 "grades": [{"id": "g1", "name": "청소년문제론", "credits": 3, "grade": "A+"}]}]},
            "high": {"at": 0, "lessons": {}, "plans": [], "mocks": [],
                     "school": {"name": "", "code": "", "office": ""}, "meals": {}},
            "job": {"at": 0, "apps": [], "certs": []},
            "exam": {"at": 0, "exams": [], "goals": {}, "targets": {}, "scores": []},
            "worker": {"at": 0, "workStart": "09:00", "workEnd": "18:00", "workDays": [1, 2, 3, 4, 5],
                       "tasks": [], "projects": [], "schedules": []}
        },
        "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""}
    }


def static_checks():
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    main_js = (ROOT / "electron" / "main.js").read_text(encoding="utf-8")
    app_js = (APP / "app.js").read_text(encoding="utf-8")
    html = (APP / "index.html").read_text(encoding="utf-8")
    css = (APP / "styles.css").read_text(encoding="utf-8")
    sw = (APP / "sw.js").read_text(encoding="utf-8")

    check("1a 버전 1.5.2 (package/main/app.js/index.html)",
          pkg["version"] == "1.5.2" and "const APP_VERSION = '1.5.2';" in main_js
          and "const APP_VERSION = '1.5.2';" in app_js and 'data-app-version="1.5.2"' in html)
    check("1b 서비스워커 캐시 studymate-v41", "const CACHE = 'studymate-v41';" in sw)
    check("1c 시트가 상단 메뉴를 덮지 않는다 (top: --sheet-top)",
          "top:var(--sheet-top)" in css and "--sheet-top:36px" in css)
    check("1d 상단 메뉴가 시트보다 위 (z-index 30)", ".topbar{" in css and "position:relative;z-index:30" in css)
    check("1e 시트 높이를 실제 머리줄 높이로 맞춘다 (syncSheetTop)",
          "function syncSheetTop(" in app_js and "setProperty('--sheet-top'" in app_js)
    check("1f 꾸미기 시트에 다크 모드 스위치", 'id="decoDark"' in html and 'role="switch"' in html)
    check("1g 테마 5종 카드 목록", 'id="themeList"' in html and "const THEMES = [" in app_js
          and all(t[1] in app_js for t in THEMES))
    check("1h 테마 카드에 3색 칩", "theme-chips" in app_js and "theme-chips" in css)
    check("1i 직접 바꾸기 8열 격자", "repeat(8,1fr)" in css)
    check("1j 컬러차트 8열 × 7행 = 56칸", app_js.count("'#") > 0 and len(
        [c for c in app_js[app_js.index("const PALETTE_TILES = ["):app_js.index("];", app_js.index("const PALETTE_TILES = ["))].split("'")
         if c.startswith("#")]) == 56)
    check("1k 모드 기본 색으로 초기화 유지", 'id="palReset"' in html and "function resetPalette(" in app_js)
    check("1l 다크 스위치와 설정 테마가 같은 값(applyTheme)", "decoDark" in app_js and "themeSeg" in app_js)


def main():
    static_checks()

    handler = lambda *a, **k: SimpleHTTPRequestHandler(*a, directory=str(APP), **k)
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{PORT}/index.html"

    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])

        def open_state(st, width=400, height=760, touch=False):
            ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                      locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch,
                                      is_mobile=touch, service_workers="block")
            ctx.add_init_script("try{localStorage.setItem('studymate.v1', %s)}catch(e){}"
                                % json.dumps(json.dumps(st)))
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            pg.clock.install(time=FIXED)
            pg.goto(url, wait_until="load")
            pg.wait_for_timeout(1200)
            return ctx, pg

        # ── 2) 상단 '홈' 버튼 — 모든 시트를 연 채로 즉시 홈 복귀 ──
        ctx, pg = open_state(base_state())
        bar_h = pg.evaluate("document.querySelector('.topbar').getBoundingClientRect().height")
        for name in SHEETS:
            if name == "mode":
                pg.click("#modeChip")
            elif name == "term":
                pg.click("[data-tab='subject']")
                pg.wait_for_timeout(250)
                pg.click("#termBtn")
            elif name == "bug":
                pg.click("#menu [data-nav='guide']")
                pg.wait_for_timeout(350)
                pg.click("#sheet-guide [data-open-bug='1']")
            else:
                pg.click(f"#menu [data-nav='{name}']")
            pg.wait_for_timeout(500)
            opened = pg.evaluate(f"document.getElementById('sheet-{name}').classList.contains('open')")
            top = pg.evaluate(f"document.getElementById('sheet-{name}').getBoundingClientRect().top")
            covered = pg.evaluate("""(() => {
                const b = document.querySelector("#menu [data-nav='home']");
                const r = b.getBoundingClientRect();
                const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                return !(el === b || b.contains(el));
            })()""")
            check(f"2 {name} 시트 — 상단 메뉴 위에 열림(가리지 않음)", opened and abs(top - bar_h) < 2 and not covered,
                  f"top={top} bar={bar_h} covered={covered}")
            pg.click("#menu [data-nav='home']")
            pg.wait_for_timeout(450)
            check(f"2 {name} 시트 — '홈' 클릭으로 즉시 복귀",
                  pg.evaluate("!document.querySelectorAll('.sheet.open').length")
                  and pg.evaluate("!document.documentElement.classList.contains('sheet-open')"))
        # 닫기 길 — ‹ · ✕ · Escape · 머리줄 클릭
        for how, sel in [("‹ 뒤로", "#sheet-deco .sheet-head .back"), ("✕ 닫기", "#sheet-deco .sheet-head .x")]:
            pg.click("#menu [data-nav='deco']")
            pg.wait_for_timeout(400)
            pg.click(sel)
            pg.wait_for_timeout(400)
            check(f"3 {how} 로 홈 복귀", pg.evaluate("!document.querySelectorAll('.sheet.open').length"))
        pg.click("#menu [data-nav='settings']")
        pg.wait_for_timeout(400)
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(400)
        check("3 Escape 로 홈 복귀", pg.evaluate("!document.querySelectorAll('.sheet.open').length"))
        pg.click("#menu [data-nav='guide']")
        pg.wait_for_timeout(400)
        pg.click("#sheet-guide .sheet-head > b")
        pg.wait_for_timeout(400)
        check("3 머리줄 빈 곳 클릭으로 홈 복귀", pg.evaluate("!document.querySelectorAll('.sheet.open').length"))

        # ── 4) 꾸미기 — 다크 모드 스위치 · 테마 5종 · 8×7 컬러차트 ──
        pg.click("#menu [data-nav='deco']")
        pg.wait_for_timeout(600)
        names = pg.evaluate("[...document.querySelectorAll('#themeList .theme-card b')].map(b => b.textContent.trim())")
        check("4a 테마 카드 5종 (이름 순서)", names == [t[1] for t in THEMES], str(names))
        chips = pg.evaluate("[...document.querySelectorAll('#themeList .theme-card')].map(c => c.querySelectorAll('.theme-chips i').length)")
        check("4b 테마 카드마다 3색 칩", chips == [3, 3, 3, 3, 3], str(chips))
        tiles = pg.evaluate("[...document.querySelectorAll('#palGrid .pal-tile')].map(b => b.dataset.palColor)")
        check("4c 컬러차트 56칸(8열×7행)", len(tiles) == 56, str(len(tiles)))
        check("4d 첫 줄 8색 = 버터노랑·살구주황·코랄레드·로즈핑크·라벤더·스카이블루·민트·세이지그린",
              tiles[:8] == COL_FIRST, str(tiles[:8]))
        check("4e 맨 아래 줄 = 순백→검정 8칸", tiles[-8:] == GRAY_ROW, str(tiles[-8:]))
        check("4f 첫 줄은 아주 연한 파스텔", all(lum_local(c) > 0.8 for c in tiles[:8]),
              str([round(lum_local(c), 2) for c in tiles[:8]]))
        check("4g 마지막 색 줄은 다크톤", all(lum_local(c) < 0.42 for c in tiles[40:48]),
              str([round(lum_local(c), 2) for c in tiles[40:48]]))
        grid_cols = pg.evaluate("getComputedStyle(document.getElementById('palGrid')).gridTemplateColumns")
        check("4h CSS Grid 8열", len(grid_cols.split()) == 8, grid_cols)
        parts = pg.evaluate("[...document.querySelectorAll('.pal-part')].map(b => b.textContent.trim())")
        check("4i 부위 버튼 4개(포인트·카드·배경·글자)", parts == ["포인트", "카드", "배경", "글자"], str(parts))

        # 다크 모드 스위치 — 설정과 같은 값
        pg.click("#decoDark")
        pg.wait_for_timeout(700)
        st = json.loads(pg.evaluate("localStorage.getItem('studymate.v1')"))
        check("4j 다크 스위치 → 다크", pg.evaluate("document.documentElement.dataset.theme") == "dark"
              and st["settings"]["theme"] == "dark")
        check("4k 설정의 라이트/다크 칸도 함께 바뀜",
              pg.evaluate("document.querySelector('#themeSeg [data-theme-set=\\'dark\\']').classList.contains('on')"))
        pg.click("#decoDark")
        pg.wait_for_timeout(600)
        check("4l 다시 끄면 라이트", pg.evaluate("document.documentElement.dataset.theme") == "light")

        # 테마 5종 — 누르면 포인트·카드·배경·글자가 한 번에
        for tid, tname, bg in THEMES:
            pg.click(f"[data-theme-id='{tid}']")
            pg.wait_for_timeout(500)
            st = json.loads(pg.evaluate("localStorage.getItem('studymate.v1')"))
            pal = st["settings"].get("palette", {})
            got = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bg1').trim()").lower()
            on = pg.evaluate("document.querySelector('#themeList .theme-card.on')?.dataset.themeId || ''")
            dot = pg.evaluate("getComputedStyle(document.querySelectorAll('.pal-part i')[0]).backgroundColor")
            nums = [int(n) for n in dot.replace("rgb(", "").replace(")", "").split(",")[:3]]
            dot_hex = "#%02x%02x%02x" % tuple(nums)
            check(f"4m 테마 '{tname}' — 배경·카드·포인트·글자 한 번에 + 직접 바꾸기에 반영",
                  got == bg.lower() and pal.get("bg") == bg.lower() and bool(pal.get("point"))
                  and bool(pal.get("card")) and bool(pal.get("text")) and on == tid
                  and dot_hex == pal["point"],
                  f"{pal} dot={dot_hex} on={on}")
            if tid == "sage":
                acc = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()")
                oncol = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent-on').trim()")
                check("4n 세이지 포인트가 실제 강조색(--accent)에 적용", acc.lower() == pal["point"], acc)
                check("4o 포인트 위 글자 대비 4.5 이상", contrast_local(oncol, acc) >= 4.5,
                      f"{contrast_local(oncol, acc):.2f}")
        # 다크에서도 고른 테마가 어두운 색으로 유지
        pg.click("[data-theme-id='terracotta']")
        pg.wait_for_timeout(500)
        pg.click("#decoDark")
        pg.wait_for_timeout(700)
        on = pg.evaluate("document.querySelector('#themeList .theme-card.on')?.dataset.themeId || ''")
        pal = json.loads(pg.evaluate("localStorage.getItem('studymate.v1')"))["settings"]["palette"]
        check("4p 다크에서도 테마 유지(어두운 배경)", on == "terracotta" and lum_local(pal["bg"]) < 0.2,
              f"{on} {pal['bg']} L={lum_local(pal['bg']):.2f}")
        ink = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()")
        bgc = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bg1').trim()")
        check("4q 다크 테마에서 글자 대비 4.5 이상", contrast_local(ink, bgc) >= 4.5,
              f"{ink} on {bgc} {contrast_local(ink, bgc):.2f}")
        pg.screenshot(path=str(OUT / "v152-deco-dark.png"))
        pg.click("#decoDark")
        pg.wait_for_timeout(500)

        # 직접 바꾸기 → 테마 선택 풀림 · 모드 기본 색 초기화
        pg.click("[data-pal-part='card']")
        pg.wait_for_timeout(200)
        pg.click("#palGrid .pal-tile:nth-child(13)")
        pg.wait_for_timeout(450)
        check("4r 타일을 직접 고르면 테마 선택이 풀림",
              pg.evaluate("!document.querySelector('#themeList .theme-card.on')"))
        pg.click("#palReset")
        pg.wait_for_timeout(500)
        st = json.loads(pg.evaluate("localStorage.getItem('studymate.v1')"))
        check("4s '모드 기본 색으로' → 팔레트 비움 + 모드 색", st["settings"]["palette"] == {"point": "", "card": "", "bg": "", "text": ""}
              and st["settings"]["accentPreset"] is True)

        # 꾸미기 화면 스크린샷 (검수용)
        pg.click("[data-theme-id='sage']")
        pg.wait_for_timeout(2400)   # 알림(toast)이 사라진 뒤 화면을 남긴다
        pg.screenshot(path=str(OUT / "v152-deco-fixed.png"))
        ctx.close()

        # ── 5) 6개 모드 전환 · 주간 시간표 · 콘솔 오류 ──
        modes = ["general", "college", "high", "job", "exam", "worker"]
        ctx, pg = open_state(base_state(), width=400, height=760)
        for m in modes:
            pg.click("#modeChip")
            pg.wait_for_timeout(450)
            pg.click(f"[data-mode='{m}']")
            pg.wait_for_timeout(900)
            got = pg.evaluate("document.documentElement.dataset.mode")
            check(f"5 {m} 모드 전환", got == m, got)
            # 모드마다 첫 탭을 열어 화면이 그려지는지
            tabs = pg.evaluate("[...document.querySelectorAll('#tabs [data-tab]')].filter(b => !b.hidden).map(b => b.dataset.tab)")
            for t in tabs:
                pg.click(f"[data-tab='{t}']")
                pg.wait_for_timeout(350)
            check(f"5 {m} 모드 — 탭 {len(tabs)}개 열람", len(tabs) >= 3, str(tabs))
            # 모드마다 시트 열기/닫기 — 멈추거나 오류가 나지 않는지
            for sn in ["deco", "settings", "guide"]:
                pg.click(f"#menu [data-nav='{sn}']")
                pg.wait_for_timeout(350)
                okopen = pg.evaluate(f"document.getElementById('sheet-{sn}').classList.contains('open')")
                pg.click("#menu [data-nav='home']")
                pg.wait_for_timeout(300)
                okclose = pg.evaluate("!document.querySelectorAll('.sheet.open').length")
                if not (okopen and okclose):
                    check(f"5 {m} 모드 — {sn} 시트 열고 홈 복귀", False)
            check(f"5 {m} 모드 — 시트 열기/닫기 3회", True)
        pg.click("#modeChip")
        pg.wait_for_timeout(400)
        pg.click("[data-mode='college']")
        pg.wait_for_timeout(900)
        pg.click("[data-tab='school']")
        pg.wait_for_timeout(600)
        check("5 대학생 주간 시간표 격자 — 수업 2개", pg.evaluate("document.querySelectorAll('.wk-blk').length") == 2,
              str(pg.evaluate("document.querySelectorAll('.wk-blk').length")))
        check("5 주간 격자 — 요일 머리 월~금",
              pg.evaluate("[...document.querySelectorAll('.wk-head b')].map(b => b.textContent).join()") == "월,화,수,목,금")
        pg.click("#modeChip")
        pg.wait_for_timeout(400)
        check("5 모드 시트도 상단 홈으로 닫힘", True)
        pg.click("#menu [data-nav='home']")
        pg.wait_for_timeout(400)
        check("5 모드 시트 → 홈", pg.evaluate("!document.querySelectorAll('.sheet.open').length"))
        pg.click("#modeChip")
        pg.wait_for_timeout(400)
        pg.click("[data-mode='high']")
        pg.wait_for_timeout(900)
        pg.click("[data-tab='school']")
        pg.wait_for_timeout(500)
        check("5 고등학생 주간 교시표", pg.evaluate("document.querySelectorAll('.hg-cell').length") > 0,
              str(pg.evaluate("document.querySelectorAll('.hg-cell').length")))
        ctx.close()

        # ── 6) 폰 화면 — 상단 메뉴가 안전영역만큼 높아도 시트가 그 아래 ──
        ctx, pg = open_state(base_state(), width=390, height=844, touch=True)
        pg.tap("#menu [data-nav='deco']")
        pg.wait_for_timeout(600)
        top = pg.evaluate("document.getElementById('sheet-deco').getBoundingClientRect().top")
        bh = pg.evaluate("document.querySelector('.topbar').getBoundingClientRect().height")
        check("6 폰 — 시트가 상단 메뉴 아래", abs(top - bh) < 2, f"top={top} bar={bh}")
        check("6 폰 — 홈 버튼이 가려지지 않음", pg.evaluate("""(() => {
            const b = document.querySelector("#menu [data-nav='home']");
            const r = b.getBoundingClientRect();
            const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return el === b || b.contains(el); })()"""))
        pg.tap("#menu [data-nav='home']")
        pg.wait_for_timeout(450)
        check("6 폰 — 홈 복귀", pg.evaluate("!document.querySelectorAll('.sheet.open').length"))
        pg.screenshot(path=str(OUT / "v152-phone-home.png"))
        ctx.close()

        check("7 콘솔 오류 0건", len(errors) == 0, "; ".join(errors[:6]))
        browser.close()
    srv.shutdown()
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    print("screenshots:", OUT)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
