#!/usr/bin/env python3
"""공부메이트 v1.5.1 검수 — 대학생 학기별 저장·전환 · 학기별/전체 평점 · 예전 자료 이관
                         · 플래너 1분 일치 · 사용법 시트 압축

실제 Chromium(Playwright)으로 로컬 app/ 를 열어 확인하고 스크린샷을 남긴다.
실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-v151-local.py [출력폴더]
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
PORT = 8793
FIXED = "2026-12-07T14:10:00"     # 월요일 오후

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def ms(key, hh, mm, ss=0):
    base = time.mktime(time.strptime(key + " 00:00:00", "%Y-%m-%d %H:%M:%S"))
    return int((base + hh * 3600 + mm * 60 + ss) * 1000)


def day(seconds, subjects, sessions=None):
    d = {"seconds": seconds, "earned": seconds * 10320 / 3600, "memo": "", "events": [],
         "firstStart": "17:00", "subjects": subjects}
    if sessions is not None:
        d["sessions"] = sessions
    return d


def base_state(mode, college=None, sessions=None):
    days = {}
    if sessions is not None:
        days["2026-12-06"] = day(1215, {}, sessions)
    st = {
        "version": 2, "updatedAt": int(time.time() * 1000),
        "settings": {"wage": 10320, "goalHours": 3, "ddayName": "기말", "ddayDate": "2026-12-18",
                     "theme": "light", "character": "doodleDog", "badge": "오늘도 화이팅",
                     "accent": "sky", "dayStart": 7, "mode": mode, "modeChosen": True,
                     "accentPreset": True},
        "terms": {"t1": {"id": "t1", "name": "2026-2학기", "activeSubject": "all", "created": 1,
                         "renamedAt": 0, "total": {"seconds": 1215, "earned": 3480},
                         "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1, "todos": []}],
                         "freeTodos": [], "days": days}},
        "activeTerm": "t1", "memos": [], "goals": [],
        "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""},
        "modeData": {"college": college if college is not None else
                     {"at": 0, "currentSemesterId": "sm1", "semesters": [
                         {"id": "sm1", "name": "2026-2학기", "classes": [], "assignments": [], "grades": []}]},
                     "high": {"at": 0, "lessons": {}, "plans": [], "mocks": [],
                              "school": {"name": "", "code": "", "office": ""}, "meals": {}},
                     "job": {"at": 0, "apps": [], "certs": []},
                     "exam": {"at": 0, "exams": [], "goals": {}, "targets": {}, "scores": []},
                     "worker": {"at": 0, "workStart": "09:00", "workEnd": "18:00", "workDays": [1, 2, 3, 4, 5],
                                "tasks": [], "projects": [], "schedules": []}},
    }
    return st


LEGACY_COLLEGE = {
    "at": 1,
    "classes": [
        {"id": "c1", "name": "청소년문제론", "day": 1, "start": "09:00", "end": "10:30", "room": "공학관 302"},
        {"id": "c2", "name": "평생교육방법론", "day": 1, "start": "11:00", "end": "12:30", "room": "인문관 105"},
        {"id": "c3", "name": "수어", "day": 3, "start": "15:00", "end": "17:00", "room": "특수교육관 B1"},
    ],
    "assignments": [
        {"id": "a1", "title": "청소년문제론 3장 요약", "kind": "과제", "due": "2026-12-09"},
        {"id": "a2", "title": "청소년상담 기말", "kind": "시험", "due": "2026-12-18"},
    ],
    "grades": [
        {"id": "g1", "name": "청소년문제론", "credits": 3, "grade": "A+"},
        {"id": "g2", "name": "평생교육방법론", "credits": 3, "grade": "B+"},
        {"id": "g3", "name": "수어", "credits": 2, "grade": "A"},
    ],
}


def static_checks():
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    main_js = (ROOT / "electron" / "main.js").read_text(encoding="utf-8")
    app_js = (APP / "app.js").read_text(encoding="utf-8")
    html = (APP / "index.html").read_text(encoding="utf-8")
    sw = (APP / "sw.js").read_text(encoding="utf-8")
    check("1a 버전 1.5.1 (package/main/app.js/index.html)",
          pkg["version"] == "1.5.1" and "const APP_VERSION = '1.5.1';" in main_js
          and "const APP_VERSION = '1.5.1';" in app_js and 'data-app-version="1.5.1"' in html)
    check("1b 서비스워커 캐시 studymate-v40", "const CACHE = 'studymate-v40';" in sw)
    check("1c 학기 자료 구조(semesters·currentSemesterId)", "semesters" in app_js and "currentSemesterId" in app_js)
    check("1d 예전 자료 이관 코드(normSem)", "const normSem" in app_js)
    check("1e 플래너 칸이 sessionSpan 을 쓴다 (v1.5.1 1분 일치)",
          "const sp = sessionSpan(r);" in app_js and "const rs = sp.start, re = sp.end;" in app_js)

    # 사용법 시트 — 6~7줄로 압축 + Q&A + 단축키·버그 제보·버전 유지
    g0 = html.index('id="sheet-guide"')
    g1 = html.index("</section>", g0)
    guide = html[g0:g1]
    lis = guide.count("<li")
    check("2a 사용법이 6~7줄로 짧아짐", 6 <= lis <= 7, f"{lis}줄")
    for kw in ["타이머 · 과목 · 학기", "하루 정산", "창 조작", "6가지 공부 모드", "꾸미기", "동기화 · 백업"]:
        check(f"2b 사용법 항목 — {kw}", kw in guide)
    check("2c 방학 Q&A 가 들어감", "방학 때는 대학생 모드 대신 일반 모드를 쓰나요?" in guide
          and "자동으로 바뀌지는 않아요" in guide)
    check("2d 대학생 방학 안내 — 일반 모드로 직접 전환", "일반 모드" in guide and "그대로 남아" in guide)
    check("2e 단축키 줄 유지", "단축키 · Space 시작/일시정지 · D 다크 · F 접기 · Esc 화면 닫기" in guide)
    check("2e-1 창 조작 줄은 PC 전용(desk-only)", 'class="desk-only"><b>창 조작 (PC)</b>' in guide)
    check("2e-2 설치 줄은 웹·앱 전용(web-only)", 'class="web-only"><b>폰에서 앱처럼</b>' in guide)
    check("2e-3 단축키 줄은 PC 전용", 'class="keys desk-only"' in guide)
    check("2f 오류 제보 버튼 유지", 'data-open-bug="1"' in guide)
    check("2g 버전 표기 v1.5.1 유지", "v1.5.1" in guide)

    # 설정 — 첫 화면은 짧게, 세부 값은 접기 (v1.5.1)
    s0 = html.index('id="sheet-settings"')
    s1 = html.index("</section>", s0)
    sett = html[s0:s1]
    check("2h 접기 섹션 3개(시간·시급·D-day / 기록 / 동기화)", sett.count('class="set-fold-head"') == 3
          and 'data-fold="time"' in sett and 'data-fold="record"' in sett and 'data-fold="sync"' in sett)
    i_time = sett.index('data-fold="time"')
    i_rec = sett.index('data-fold="record"')
    body = sett[i_time:i_rec]
    check("2i 시급·초기화·D-day 가 접기 안으로", all(k in body for k in ['id="setWage"', 'id="setDayStart"', 'id="setDdayName"', 'id="setDdayDate"']))
    first = sett[:i_time]
    check("2j 첫 화면은 모드·테마·목표만", 'id="modeOpenBtn"' in first and 'id="themeSeg"' in first
          and 'id="goalSeg"' in first and 'id="setWage"' not in first and 'id="setDayStart"' not in first)
    check("2k 장문 힌트 정리(하루 초기화 장문 제거)", "공부 시간은 매일 이 시각에 새로 시작해요" not in sett)

    # 상단 정리 (v1.5.1) — 메뉴 4개 + PC 창 버튼, 히어로 머리 한 줄
    t0 = html.index('<nav class="menu" id="menu">')
    t1 = html.index("</nav>", t0)
    top = html[t0:t1]
    check("2l 메뉴 — 홈·꾸미기·설정·사용법 4개만", top.count('data-nav=') == 4
          and 'id="modeBtn"' not in top and 'id="themeBtn"' not in top, top[:100])
    check("2m 메뉴 — PC 창 버튼은 desk-only", 'id="pinBtn" class="desk-only"' in top
          and 'id="foldBtn" class="desk-only"' in top and 'close desk-only' in top)
    h0 = html.index('class="hero-head"')
    h1 = html.index("</div>", h0)
    head = html[h0:h1]
    check("2n 히어로 머리 — 과목·모드칩·연속일·타임랩스만", 'id="subjNow"' in head and 'id="modeChip"' in head
          and 'id="streakBadge"' in head and 'id="tlRec"' in head)
    check("2o 히어로 머리 — 학기·배지 없음", 'id="termBtn"' not in head and 'id="goalChip"' not in head)
    check("2p 학기 버튼은 과목 탭 안", 'id="termBtn"' in html[html.index('id="panel-subject"'):html.index('id="panel-goal"')])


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
            if st is not None:
                ctx.add_init_script("try{localStorage.setItem('studymate.v1', %s)}catch(e){}"
                                    % json.dumps(json.dumps(st)))
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            pg.clock.install(time=FIXED)
            pg.goto(url, wait_until="load")
            pg.wait_for_timeout(1200)
            return ctx, pg

        DESKTOP_STUB = """
          window.studymate = {
            isDesktop: true, platform: 'win32',
            load: async () => null, save: () => {}, dataPath: async () => '',
            exportPdf: async () => ({ ok: false }),
            loadSync: async () => null, saveSync: () => {},
            setCollapsed: () => {}, isCollapsed: async () => false, onCollapsed: () => {},
            dragStart: () => {}, dragEnd: () => {}, onRegionsRefresh: () => {},
            getMiniDock: async () => 'right', onMiniDock: () => {},
            togglePin: async () => true, isPinned: async () => false, onPinChanged: () => {},
            getMiniOnTop: async () => false, setMiniOnTop: async () => false,
            getAutoStart: async () => ({ openAtLogin: false }), setAutoStart: async () => ({ openAtLogin: true }),
            onAutoStartChanged: () => {}, hideToTray: () => {}, quit: () => {}
          };
        """

        def open_desktop(st, width=400, height=760):
            """PC 앱(Electron) 화면 — preload 브리지를 흉내 내어 환경 나누기를 확인한다."""
            ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                      locale="ko-KR", timezone_id="Asia/Seoul", service_workers="block")
            ctx.add_init_script(DESKTOP_STUB)
            ctx.add_init_script("try{localStorage.setItem('studymate.v1', %s)}catch(e){}"
                                % json.dumps(json.dumps(st)))
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            pg.clock.install(time=FIXED)
            pg.goto(url, wait_until="load")
            pg.wait_for_timeout(1200)
            return ctx, pg

        # ── 1) 예전(단일 배열) 자료 → 첫 학기로 이관 ──
        ctx, pg = open_state(base_state("college", LEGACY_COLLEGE))
        panel = pg.inner_text("#panel-school")
        check("3a 이관 — 학기 칩 2026-2학기", pg.inner_text(".sem-chips").strip() == "2026-2학기",
              pg.inner_text(".sem-chips"))
        check("3b 이관 — 수업 3개 그대로", panel.count("청소년문제론") >= 1 and "수어" in panel and "평생교육방법론" in panel)
        check("3c 이관 — 과제·시험 그대로", "청소년문제론 3장 요약" in panel and "청소년상담 기말" in panel)
        check("3d 이관 — 성적 그대로 (평점 4.00)", "4.00" in pg.inner_text(".gpa-sum"), pg.inner_text(".gpa-sum"))
        check("3e 이관 — 전체 누적 8학점", "8학점" in pg.inner_text(".gpa-total"), pg.inner_text(".gpa-total"))
        check("3f 학기 하나면 삭제 버튼 없음", pg.query_selector('[data-sem-act="del"]') is None)
        check("3g 히어로 줄이 지금 학기 기준", "2026-2학기" in pg.inner_text("#modeNowSub")
              and "오늘 수업 2개" in pg.inner_text("#modeNowSub"),
              pg.inner_text("#modeNowMain") + " / " + pg.inner_text("#modeNowSub"))
        saved = pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).modeData.college")
        check("3h 저장 — semesters 1개로 이관, 예전 배열 없음",
              len(saved["semesters"]) == 1 and "classes" not in saved, str(list(saved.keys())))
        pg.screenshot(path=str(OUT / "v151-semester-migrated.png"))
        ctx.close()

        # ── 2) 새 학기 만들기 · 학기별 저장 · 전체 누적 ──
        ctx, pg = open_state(base_state("college", LEGACY_COLLEGE))
        pg.click('[data-sem-act="add"]')
        pg.wait_for_timeout(300)
        check("4a 새 학기 이름 자동 제안 2027-1학기", pg.input_value('.sem-edit input[name="name"]') == "2027-1학기",
              pg.input_value('.sem-edit input[name="name"]'))
        pg.screenshot(path=str(OUT / "v151-new-semester-form.png"))
        pg.click('[data-form="sem-add"] button[type="submit"]')
        pg.wait_for_timeout(700)
        chips = pg.inner_text(".sem-chips")
        check("4b 학기 칩 2개", "2026-2학기" in chips and "2027-1학기" in chips, chips)
        check("4c 새 학기는 빈 시간표", "아직 없어요" in pg.inner_text("#panel-school"))
        check("4d 새 학기 평점 —", "—" in pg.inner_text(".gpa-sum"), pg.inner_text(".gpa-sum"))
        check("4e 전체 누적은 지난 학기 유지", "4.00" in pg.inner_text(".gpa-total"), pg.inner_text(".gpa-total"))

        pg.fill('[data-form="class"] input[name="name"]', "청소년상담")
        pg.fill('[data-form="class"] input[name="start"]', "09:00")
        pg.fill('[data-form="class"] input[name="end"]', "10:30")
        pg.click('[data-form="class"] button[type="submit"]')
        pg.wait_for_timeout(600)
        pg.fill('[data-form="grade"] input[name="name"]', "청소년상담")
        pg.fill('[data-form="grade"] input[name="credits"]', "3")
        pg.select_option('[data-form="grade"] select[name="grade"]', "B")
        pg.click('[data-form="grade"] button[type="submit"]')
        pg.wait_for_timeout(600)
        check("4f 새 학기 성적 3.00", "3.00" in pg.inner_text(".gpa-sum"), pg.inner_text(".gpa-sum"))
        tot = pg.inner_text(".gpa-total")
        check("4g 전체 누적 3.73 · 11학점 · 2개 학기", "3.73" in tot and "11학점" in tot and "2개 학기" in tot, tot)
        pg.screenshot(path=str(OUT / "v151-semester-ui.png"))

        md = pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).modeData.college")
        check("4h 저장 — 학기 2개, 각자 시간표", len(md["semesters"]) == 2
              and len(md["semesters"][0]["classes"]) == 3 and len(md["semesters"][1]["classes"]) == 1,
              str([len(s["classes"]) for s in md["semesters"]]))
        first_id = md["semesters"][0]["id"]

        # ── 3) 학기 전환 · 이름 바꾸기 · 삭제 ──
        pg.click(f'[data-sem-pick="{first_id}"]')
        pg.wait_for_timeout(600)
        panel = pg.inner_text("#panel-school")
        check("5a 전환 — 지난 학기 수업·성적 그대로", "수어" in panel and "4.00" in pg.inner_text(".gpa-sum"),
              pg.inner_text(".gpa-sum"))
        check("5b 전환 — 히어로도 그 학기 기준", "2026-2학기" in pg.inner_text("#modeNowSub"))
        check("5c 학기 2개면 삭제 버튼 있음", pg.query_selector('[data-sem-act="del"]') is not None)

        pg.click('[data-sem-act="rename"]')
        pg.wait_for_timeout(300)
        check("5d 이름 바꾸기 칸에 지금 이름", pg.input_value('.sem-edit input[name="name"]') == "2026-2학기")
        pg.fill('.sem-edit input[name="name"]', "2026-겨울학기")
        pg.click('[data-form="sem-rename"] button[type="submit"]')
        pg.wait_for_timeout(600)
        check("5e 이름 바뀜", "2026-겨울학기" in pg.inner_text(".sem-chips"), pg.inner_text(".sem-chips"))

        pg.once("dialog", lambda d: d.accept())
        pg.click('[data-sem-act="del"]')
        pg.wait_for_timeout(700)
        chips = pg.inner_text(".sem-chips")
        check("5f 학기 삭제 후 하나만", "2027-1학기" in chips and "2026-겨울" not in chips, chips)
        check("5g 마지막 학기는 삭제 버튼 없음", pg.query_selector('[data-sem-act="del"]') is None)

        # 모드를 바꿔도 학기 자료는 남는다
        pg.evaluate("document.querySelector('#modeChip').click()")   # 일반 모드에서는 칩이 숨어 있다
        pg.wait_for_timeout(400)
        pg.click('#modeList [data-mode="general"]')
        pg.wait_for_timeout(700)
        pg.evaluate("document.querySelector('#modeChip').click()")
        pg.wait_for_timeout(400)
        pg.click('#modeList [data-mode="college"]')
        pg.wait_for_timeout(800)
        check("5h 모드 왕복해도 학기 그대로", "2027-1학기" in pg.inner_text(".sem-chips")
              and "청소년상담" in pg.inner_text("#panel-school"), pg.inner_text(".sem-chips"))
        ctx.close()

        # ── 4) 플래너 1분 일치 (17:00:40~17:20:55 · 센 시간 20분) ──
        key = "2026-12-06"
        ses = [{"s": ms(key, 17, 0, 40), "e": ms(key, 17, 20, 55), "sec": 1215, "sid": "__all__", "n": "자유공부"}]
        ctx, pg = open_state(base_state("general", sessions=ses))
        pg.click(f'.cell[data-date="{key}"]')
        pg.wait_for_timeout(600)
        label = pg.inner_text("#ddSessions")
        check("6a 아래 목록 구간 17:00~17:20", "17:00~17:20" in label.replace(" ", ""), label.replace("\n", " | "))
        cells = pg.evaluate("""() => [...document.querySelectorAll('.dd-plan .pl-c.on')].map(el => {
            const stops = (el.style.backgroundImage.match(/[\\d.]+%/g) || []).map(v => parseFloat(v));
            return { title: el.title, a: stops.length ? stops[0] : null, b: stops.length > 1 ? stops[1] : null };
        })""")
        print("   cells:", cells)
        total = sum((c["b"] - c["a"]) / 10 for c in cells if c["a"] is not None)
        check("6b 플래너 칸 합계 20분 (목록과 같음)", abs(total - 20) < 0.01, f"{total}분")
        check("6c 첫 칸이 17:00부터 (17:01 아님)", bool(cells) and cells[0]["title"].startswith("17:00") and cells[0]["a"] == 0,
              str(cells[:2]))
        check("6d 칸 안 분 합계도 20분", sum(int(c["title"].split()[-1].replace("분", "")) for c in cells) == 20)
        ctx.close()

        # ── 5) 6개 모드 회귀 · 콘솔 오류 ──
        for mode, tab in [("general", "캘린더"), ("college", "학교"), ("high", "학교"),
                          ("job", "취업"), ("exam", "공시"), ("worker", "직장")]:
            ctx, pg = open_state(base_state(mode))
            tabs = pg.evaluate("""() => [...document.querySelectorAll('#tabs [data-tab]')]
                .filter(b => !b.hidden && getComputedStyle(b).display !== 'none').map(b => b.textContent.trim())""")
            check(f"7 모드 {mode} — 첫 탭 {tab}", tabs and tabs[0] == tab, str(tabs))
            ctx.close()

        # ── 6) PC 앱 / 웹 앱 화면 나누기 ──
        ctx, pg = open_state(base_state("college"))
        check("9a 웹 — is-web 클래스", "is-web" in (pg.evaluate("document.documentElement.className") or "").split())
        vis = pg.evaluate("[...document.querySelectorAll('.topbar nav button')].filter(b => b.offsetParent).map(b => b.id || b.textContent.trim())")
        check("9b 웹 — PC 전용(고정·접기·×) 숨김", not any(v in vis for v in ["pinBtn", "foldBtn", "closeBtn"]), str(vis))
        pg.click("#menu [data-nav='guide']")
        pg.wait_for_timeout(400)
        gt = pg.inner_text("#sheet-guide")
        check("9c 웹 — 사용법에 설치 안내, 창 조작·단축키 없음",
              "폰에서 앱처럼" in gt and "창 조작" not in gt and "단축키" not in gt, gt[:120].replace("\n", " | "))
        pg.evaluate("document.querySelector('#sheet-guide .x').click()")
        pg.wait_for_timeout(300)
        ctx.close()

        ctx, pg = open_desktop(base_state("college"))
        check("9d PC — is-desktop 클래스", "is-desktop" in (pg.evaluate("document.documentElement.className") or "").split())
        vis = pg.evaluate("[...document.querySelectorAll('.topbar nav button')].filter(b => b.offsetParent).map(b => b.id || b.textContent.trim())")
        check("9e PC — 고정·접기·× 보임", all(v in vis for v in ["pinBtn", "foldBtn", "closeBtn"]), str(vis))
        check("9f PC — 설치 배너 없음", pg.evaluate("(() => { const b = document.querySelector('#installBanner'); return !b || !b.offsetParent; })()"))
        pg.click("#menu [data-nav='settings']")
        pg.wait_for_timeout(500)
        check("9g PC — 알림(폰 전용) 숨김", pg.evaluate("(() => { const r = document.querySelector('#notiRow'); return !r || !r.offsetParent; })()"))
        check("9h PC — 자동 실행 설정 보임", pg.evaluate("(() => { const r = document.querySelector('#autoStartRow'); return !!r && !!r.offsetParent; })()"))
        pg.evaluate("document.querySelector('#sheet-settings .x').click()")
        pg.wait_for_timeout(300)
        pg.click("#menu [data-nav='guide']")
        pg.wait_for_timeout(400)
        gt = pg.inner_text("#sheet-guide")
        check("9i PC — 사용법에 창 조작·단축키, 설치 안내 없음",
              "창 조작" in gt and "단축키" in gt and "폰에서 앱처럼" not in gt, gt[:120].replace("\n", " | "))
        ctx.close()

        # ── 7) 내 색 고르기 (컬러차트 · HEX · 다크 가독성) ──
        ctx, pg = open_state(base_state("general"))
        pg.click("#menu [data-nav='deco']")
        pg.wait_for_timeout(500)
        pg.click("#accentCustomBtn")
        pg.wait_for_timeout(400)
        check("10a ＋ 내 색 → 컬러차트 열림", pg.evaluate("document.querySelector('#accentStudio').classList.contains('open')"))
        pg.fill("#accentHex", "#C8A2C8")
        pg.dispatch_event("#accentHex", "change")
        pg.wait_for_timeout(500)
        acc = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()")
        deep = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent-deep').trim()")
        on = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent-on').trim()")
        check("10b HEX 코드로 포인트 색 적용", acc.lower() == "#c8a2c8", acc)
        check("10c 진한 강조색 파생", deep.lower() != acc.lower() and deep.startswith("#"), deep)
        check("10d 포인트 위 글자색 (파스텔이면 어두운 글자)", on.upper() == "#2B2620", on)
        st = json.loads(pg.evaluate("localStorage.getItem('studymate.v1')"))
        check("10e 저장 — accentCustom · accentPreset 해제", st["settings"].get("accentCustom") == "#c8a2c8"
              and st["settings"].get("accentPreset") is False, json.dumps(st["settings"])[:120])
        # 차트 드래그
        pg.evaluate("document.querySelector('#accentSV').scrollIntoView({block:'center'})")
        pg.wait_for_timeout(300)
        box = pg.query_selector("#accentSV").bounding_box()
        pg.mouse.move(box["x"] + box["width"] * 0.8, box["y"] + box["height"] * 0.2)
        pg.mouse.down()
        pg.mouse.move(box["x"] + box["width"] * 0.6, box["y"] + box["height"] * 0.35, steps=4)
        pg.mouse.up()
        pg.wait_for_timeout(500)
        acc2 = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()")
        check("10f 차트를 끌어서 색 바꿈", acc2.lower() != "#c8a2c8" and acc2.startswith("#"), acc2)

        def rgba(c):
            c = c.strip()
            if c.startswith("#"):
                return [int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16)]
            nums = [int(n) for n in c.replace("rgb(", "").replace(")", "").split(",")[:3]]
            return nums

        def lum(c):
            def lin(v):
                v /= 255
                return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
            r, g, b = rgba(c)
            return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)

        def ratio(a, b):
            la, lb = lum(a), lum(b)
            return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)

        check("10g 라이트 — 진한 강조 대비 3.5 이상", ratio(deep, "#FFFFFF") >= 3.5, f"{ratio(deep, '#FFFFFF'):.2f}")
        check("10h 라이트 — 포인트 위 글자 대비 4.5 이상", ratio(on, acc) >= 4.5, f"{ratio(on, acc):.2f}")
        pg.evaluate("document.querySelector('#sheet-deco .x').click()")
        pg.wait_for_timeout(300)
        pg.click("#menu [data-nav='settings']")
        pg.wait_for_timeout(400)
        pg.click('#themeSeg [data-theme-set="dark"]')
        pg.wait_for_timeout(700)
        ddeep = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent-deep').trim()")
        don = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent-on').trim()")
        dacc = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()")
        check("10i 다크 — 강조색이 어두운 카드 위에서 밝게", ratio(ddeep, "#2B2722") >= 4.0, f"{ratio(ddeep, '#2B2722'):.2f} {ddeep}")
        check("10j 다크 — 포인트 위 글자 대비 4.5 이상", ratio(don, dacc) >= 4.5, f"{ratio(don, dacc):.2f}")
        pg.screenshot(path=str(OUT / "v151-accent-dark.png"))
        ctx.close()

        ctx, pg = open_state(base_state("general"))
        pg.click("#menu [data-nav='deco']")
        pg.wait_for_timeout(500)
        pg.click("#accentCustomBtn")
        pg.wait_for_timeout(300)
        pg.fill("#accentHex", "#C8A2C8")
        pg.dispatch_event("#accentHex", "change")
        pg.wait_for_timeout(500)
        pg.click("#accentAuto")
        pg.wait_for_timeout(500)
        st = json.loads(pg.evaluate("localStorage.getItem('studymate.v1')"))
        acc = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()")
        check("10k '모드 색'을 누르면 내 색 해제 + 모드 기본색", st["settings"].get("accentCustom") in ("", None)
              and st["settings"].get("accentPreset") is True and acc.lower() == "#8fb79b",
              f'{acc} / {json.dumps(st["settings"])[:100]}')
        check("10l 고정 프리셋 동그라미는 없음", pg.evaluate("document.querySelectorAll('#colorList [data-accent]').length") == 0)

        # ── 8) 추천 글꼴 (파일 없이) ──
        chips = pg.evaluate("[...document.querySelectorAll('.font-chip')].map(b => b.textContent)")
        check("11a 추천 글꼴 5종", chips == ["기본", "깔끔 고딕", "감성 명조", "둥근체", "손글씨체"], str(chips))
        pg.click('[data-font-preset="serif"]')
        pg.wait_for_timeout(600)
        fam = pg.evaluate("getComputedStyle(document.body).fontFamily")
        st = json.loads(pg.evaluate("localStorage.getItem('studymate.v1')"))
        check("11b 감성 명조 적용", pg.evaluate("document.documentElement.dataset.font") == "serif"
              and "Gowun Batang" in fam, fam[:60])
        check("11c 추천 글꼴 저장", st["settings"].get("fontPreset") == "serif", str(st["settings"].get("fontPreset")))
        check("11d 웹폰트는 고를 때만 받아 옴", pg.evaluate("!!document.getElementById('fontPresetLink-serif')"))
        pg.click('[data-font-preset="hand"]')
        pg.wait_for_timeout(500)
        check("11e 손글씨체 적용", "Gaegu" in pg.evaluate("getComputedStyle(document.body).fontFamily"))
        pg.screenshot(path=str(OUT / "v151-font-presets.png"))
        saved = json.loads(pg.evaluate("localStorage.getItem('studymate.v1')"))
        ctx.close()

        # 새로 열어도 그 글꼴 (init script 로 방금 저장본을 심는다)
        ctx, pg = open_state(saved)
        check("11f 새로고침해도 글꼴 유지", pg.evaluate("document.documentElement.dataset.font") == "hand",
              pg.evaluate("document.documentElement.dataset.font"))
        ctx.close()

        check("8 콘솔 오류 0건", len(errors) == 0, "; ".join(errors[:6]))
        browser.close()
    srv.shutdown()
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    print("screenshots:", OUT)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
