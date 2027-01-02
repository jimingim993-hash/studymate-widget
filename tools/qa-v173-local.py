#!/usr/bin/env python3
"""공부메이트 v1.7.3 검수 — 2027년 최저시급 10,700원 + 갤탭·안드로이드 할 일 등록 수정

  · 버전 1.7.3 (package/app.js/index.html/electron/main.js/test-main-load) · 서비스워커 캐시 studymate-v56 · dist 단일 파일
  · 시급: 새 설치 기본 10,700원 · 옛 기본값(10,320원, wageRev 없음) 한 번만 자동 변경 · 사용자 지정 시급 유지
          · 최저시급 안내 문구(2027년 최저시급은 10,700원이에요.) · 1분 계산(₩178/분 = 10,700원/시간)
          · 과거 기록 금액·학기 누적·저금통 잔액 소급 재계산 없음 · 업데이트 뒤 직접 고른 10,320원은 유지
  · 할 일 등록(갤탭 1280×800 터치 · 안드로이드/삼성 키보드): ＋ 버튼 탭 · Enter · 조합 중(stuck) 탭
          · 안드로이드 IME Enter(keydown 229 → compositionend → keyup) · 새로고침 뒤 유지 · 데스크톱 한글 조합 2단계 Enter 유지
  · v1.7.2 플래너 시간 경계선 회귀 없음 — ::after 1px · 채운 칸 위 --pl-hour-on · 빈 줄 --pl-line 픽셀 확인(라이트·다크)

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-v173-local.py [출력폴더]
"""
import json
import pathlib
import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "qa-v173"
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8813
FIXED = "2027-01-02T16:00:00"
DAY = "2027-01-02"
OLD_WAGE = 10320
NEW_WAGE = 10700
KST = timezone(timedelta(hours=9))

HOUR_ON = {"light": (168, 146, 111), "dark": (85, 75, 62)}      # --pl-hour-on
PL_LINE = {"light": (217, 201, 178), "dark": (85, 75, 62)}      # --pl-line
CARD_BG = {"light": (255, 255, 255), "dark": (43, 39, 34)}      # 빈 칸 배경

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def ms(hh, mm, day=DAY):
    y, m, d = map(int, day.split("-"))
    return int(datetime(y, m, d, hh, mm, tzinfo=KST).timestamp() * 1000)


def mk_rec(sid, name, s, e):
    return {"s": s, "e": e, "sec": int((e - s) / 1000), "sid": sid, "n": name,
            "rid": f"r{sid}{s}", "at": 0}


SESSIONS = [
    mk_rec("s1", "청소년문제론", ms(8, 5), ms(9, 0)),
    mk_rec("s2", "수어통역", ms(9, 0), ms(9, 50)),
    mk_rec("s3", "일본어", ms(10, 0), ms(11, 30)),
    mk_rec("s1", "청소년문제론", ms(11, 30), ms(12, 50)),
    mk_rec("s2", "수어통역", ms(14, 10), ms(15, 25)),
    mk_rec("s3", "일본어", ms(22, 40), ms(0, 30, "2027-01-03")),
]


def make_state(theme="light", mode="general", wage=OLD_WAGE, wage_rev=None, legacy_records=False):
    subs = [
        {"id": "s1", "name": "청소년문제론", "created": 1, "todos": []},
        {"id": "s2", "name": "수어통역", "created": 2, "todos": []},
        {"id": "s3", "name": "일본어", "created": 3, "todos": []},
    ]
    total = sum(x["sec"] for x in SESSIONS)
    earned = sum(round(x["sec"] * wage / 3600) for x in SESSIONS)
    bysub = {}
    for x in SESSIONS:
        b = bysub.setdefault(x["sid"], {"name": x["n"], "seconds": 0, "earned": 0})
        b["seconds"] += x["sec"]
        b["earned"] += round(x["sec"] * wage / 3600)
    st = {
        "version": 2, "updatedAt": int(time.time() * 1000),
        "settings": {"wage": wage, "goalHours": 3, "theme": theme, "character": "doodleDog",
                     "badge": "오늘도 화이팅", "accent": "sage", "dayStart": 7, "mode": mode,
                     "modeChosen": True, "accentPreset": True, "fontPreset": "default",
                     "ddays": {"general": {"name": "기말", "date": "2027-01-15"}},
                     "timerType": "stopwatch", "pomoFocusMin": 25, "pomoBreakMin": 5,
                     "pomoSound": False, "pomoAuto": True},
        "terms": {
            "t2": {"id": "t2", "name": "2026-겨울학기", "activeSubject": "all", "created": 2, "renamedAt": 0,
                   "total": {"seconds": total, "earned": earned}, "subjects": subs, "freeTodos": [],
                   "days": {
                       DAY: {"seconds": total, "earned": earned, "memo": "", "events": [],
                             "firstStart": "08:05", "subjects": bysub, "sessions": SESSIONS},
                   }},
        },
        "activeTerm": "t2", "memos": [], "goals": [],
        "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""},
        "pomo": {"day": DAY, "phase": "focus", "left": 1500, "sets": 0, "at": 1},
        "alerts": [], "alertsDel": {},
        "room": {"setupDone": True, "followMode": True, "roomByMode": {}, "customRoom": "",
                 "purchased": {}, "placed": {}, "at": 1000},
    }
    if wage_rev is not None:
        st["settings"]["wageRev"] = wage_rev
    if legacy_records:
        # 2026년 12월·2027년 1월 1일 옛 시급(10,320원)으로 쌓인 과거 기록 + 소품 구매(₩8,000 머그컵)
        old_days = {
            "2026-12-31": {"seconds": 3600, "earned": 10320, "memo": "옛 기록", "events": [],
                           "firstStart": "09:00",
                           "subjects": {"s1": {"name": "청소년문제론", "seconds": 3600, "earned": 10320}}},
            "2027-01-01": {"seconds": 3600, "earned": 10320, "memo": "", "events": [],
                           "firstStart": "10:00",
                           "subjects": {"s2": {"name": "수어통역", "seconds": 3600, "earned": 10320}}},
        }
        st["terms"]["t2"]["days"] = old_days
        st["terms"]["t2"]["total"] = {"seconds": 7200, "earned": 20640}
        st["room"]["purchased"] = {"mug": 1000}
        st["room"]["placed"] = {"mug": True}
    return st


def static_checks():
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    js = (APP / "app.js").read_text(encoding="utf-8")
    html = (APP / "index.html").read_text(encoding="utf-8")
    sw = (APP / "sw.js").read_text(encoding="utf-8")
    manifest = (APP / "manifest.webmanifest").read_text(encoding="utf-8")
    main_js = (ROOT / "electron" / "main.js").read_text(encoding="utf-8")
    tml = (ROOT / "tools" / "test-main-load.mjs").read_text(encoding="utf-8")
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    dist = (ROOT / "dist" / "공부메이트_위젯.html").read_text(encoding="utf-8")
    css = (APP / "styles.css").read_text(encoding="utf-8")

    check("1a 버전 1.7.3 (package/app.js/index.html/electron/test-main-load)",
          pkg["version"] == "1.7.3" and "const APP_VERSION = '1.7.3';" in js
          and 'data-app-version="1.7.3"' in html and "const APP_VERSION = '1.7.3';" in main_js
          and "const APP_VERSION = '1.7.3';" in tml and "StudyMate · v1.7.3" in html)
    check("1b 서비스워커 캐시 studymate-v56", "const CACHE = 'studymate-v56';" in sw)
    check("1c 최저시급 상수 — WAGE_DEFAULT 10700 · WAGE_OLD_DEFAULT 10320 · WAGE_REV 2027",
          "const WAGE_DEFAULT = 10700;" in js and "const WAGE_OLD_DEFAULT = 10320;" in js
          and "const WAGE_REV = 2027;" in js and "wageRev: WAGE_REV" in js)
    check("1d 기본 표시·안내 문구 — 시급 ₩10,700 · 2027년 최저시급은 10,700원이에요.",
          'id="wageLine">시급 ₩10,700<' in html and '오전 7시 초기화 · ₩10,700 · 기말' in html
          and 'id="wageHint">2027년 최저시급은 10,700원이에요.<' in html
          and "'2027년 최저시급은 10,700원이에요. '" in js)
    check("1e 옛 최저시급 문구 제거 — 화면·안내에 2026년 최저시급/10,320원이 남지 않음",
          "2026년 최저시급은" not in js and "2026년 최저시급은" not in html
          and "10,320" not in html and "10320" not in html
          and "10320" not in js.replace("const WAGE_OLD_DEFAULT = 10320;", ""))
    check("1f manifest 설명 2027년 최저시급", "2027년 최저시급" in manifest and "2026년" not in manifest)
    check("1g 마이그레이션 — 원본(rawSettings)에 wageRev 없음 && wage === 10320 일 때만 10,700으로",
          "const rawSettings = raw.settings || {};" in js
          and "if (Number(rawSettings.wageRev) !== WAGE_REV) {" in js
          and "if (Number(rawSettings.wage) === WAGE_OLD_DEFAULT) base.settings.wage = WAGE_DEFAULT;" in js
          and "base.settings.wageRev = WAGE_REV;" in js)
    check("1h 할 일 등록 수정 코드 — submitTodoForm · 조합 중 ＋ 탭 · 터치 keyup · focusout 초기화",
          "function submitTodoForm(form)" in js and "data-add-stodo] button" in js
          and "input.dataset.enterCompose = '1'" in js and "const touchIme = (() => {" in js
          and "cardList.addEventListener('keyup', (e) => {" in js
          and "t.dataset.ime = '0';" in js and "composing = false;" in js)
    check("1i README v1.7.3 항목 · exe 이름 · 2027년 최저시급(10,700원) · 갤탭 할 일 수정",
          "v1.7.3" in readme and "StudyMate-Widget-1.7.3-portable.exe" in readme
          and "StudyMate-Setup-1.7.3.exe" in readme and "2027년 최저시급(10,700원)" in readme
          and "갤탭·안드로이드 할 일 등록 수정" in readme)
    check("1j dist 단일 파일 재빌드 — 1.7.3 · WAGE_DEFAULT 10700 · 할 일 수정 포함",
          'data-app-version="1.7.3"' in dist and "const WAGE_DEFAULT = 10700;" in dist
          and "2027년 최저시급은 10,700원이에요." in dist and "function submitTodoForm(form)" in dist
          and "const APP_VERSION = '1.7.3';" in dist)
    check("1k v1.7.2 플래너 시간 경계선 CSS 그대로",
          "--pl-hour-on:#A8926F;" in css and "--pl-hour-on:#554B3E;" in css
          and ".pl-c.on::after{content:'';position:absolute;left:0;right:-1px;bottom:0;height:1px;background:var(--pl-hour-on);pointer-events:none}" in css
          and ".pl-row:last-child .pl-c.on::after{display:none}" in css)


def new_ctx(browser, width=1280, height=1000, touch=False, mobile=False, ua=None, state=None):
    kw = dict(viewport={"width": width, "height": height}, device_scale_factor=2, locale="ko-KR",
              timezone_id="Asia/Seoul", has_touch=touch, is_mobile=mobile, service_workers="block")
    if ua:
        kw["user_agent"] = ua
    ctx = browser.new_context(**kw)
    if state is not None:
        ctx.add_init_script(
            "try{if(!localStorage.getItem('__seeded')){"
            "localStorage.setItem('studymate.v1', %s);"
            "localStorage.setItem('__seeded','1');}}catch(e){}" % json.dumps(json.dumps(state)))
    return ctx


def load_app(ctx, fixed=FIXED):
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())
    pg.clock.install(time=fixed)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
    pg.wait_for_timeout(1200)
    if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(300)
    return pg


def state_of(pg):
    return pg.evaluate("() => JSON.parse(localStorage.getItem('studymate.v1') || 'null')")


def open_settings_time_fold(pg):
    pg.click("#nav [data-nav='settings'], .top [data-nav='settings'], [data-nav='settings']")
    pg.wait_for_timeout(450)
    on = pg.evaluate("() => !!document.querySelector('#sheet-settings.open')")
    if not on:
        return False
    fold = pg.locator("#sheet-settings [data-fold='time']")
    if fold.count():
        hidden = pg.evaluate("() => { const b=document.querySelector('#foldTimeBody'); return !b || b.hidden; }")
        if hidden:
            fold.first.click()
            pg.wait_for_timeout(350)
    return True


def wage_case(browser):
    # 1) 새 설치 — 기본 10,700원
    ctx = new_ctx(browser)
    pg = load_app(ctx)
    st = state_of(pg)
    line = pg.evaluate("() => document.querySelector('#wageLine').textContent")
    check("2a 새 설치 — 저장 시급 10700 · wageRev 2027 · 카드에 시급 ₩10,700",
          st["settings"]["wage"] == NEW_WAGE and st["settings"].get("wageRev") == 2027
          and "시급 ₩10,700" in line, (st["settings"].get("wage"), st["settings"].get("wageRev"), line))
    opp = open_settings_time_fold(pg)
    info = pg.evaluate("""() => ({val: document.querySelector('#setWage').value,
      hint: document.querySelector('#wageHint').textContent})""")
    check("2b 새 설치 — 설정 시급칸 10700 · 안내 '2027년 최저시급은 10,700원이에요. 1시간 공부하면 ₩10,700이 쌓여요.'",
          opp and info["val"] == "10700"
          and info["hint"] == "2027년 최저시급은 10,700원이에요. 1시간 공부하면 ₩10,700이 쌓여요.", info)
    check("2c v1.7.2 플래너 선 규칙 유지 — 라이트·다크 --pl-hour-on 값",
          pg.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--pl-hour-on').trim()") == "#A8926F")
    pg.screenshot(path=str(OUT / "v173-new-user-settings.png"))
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(300)

    # 2) 1분 계산 — 10,700원/시간 → 60초에 ₩178 (옛 10,320원이면 ₩172)
    pg.click("#playBtn")
    pg.wait_for_timeout(200)
    pg.clock.run_for(60000)
    pg.wait_for_timeout(150)
    earned_now = pg.evaluate("() => document.querySelector('#earned').innerText.replace(/\\s+/g,'')")
    pg.click("#playBtn")
    pg.wait_for_timeout(200)
    st = state_of(pg)
    d = st["terms"][st["activeTerm"]]["days"].get("2027-01-02", {})
    exp_floor = "₩" + format(int(d.get("earned", 0)), ",")
    check("2d 계산 — 60초 남짓 공부에 저장 earned = 초 × 10700/3600 · 화면은 내림 금액",
          60 <= d.get("seconds", 0) < 62
          and abs(d.get("earned", 0) - d.get("seconds", 0) * 10700 / 3600) < 0.01
          and earned_now == exp_floor and d.get("earned", 0) >= 178,
          (earned_now, d.get("earned"), d.get("seconds")))
    pg.screenshot(path=str(OUT / "v173-new-user-main.png"))
    ctx.close()

    # 3) 기존 사용자 — 옛 기본값 10,320원(wageRev 없음) 자동 1회 변경 · 과거 기록·저금통 보존
    st_old = make_state(wage=OLD_WAGE, wage_rev=None, legacy_records=True)
    ctx = new_ctx(browser, state=st_old)
    pg = load_app(ctx)
    after = state_of(pg)
    line = pg.evaluate("() => document.querySelector('#wageLine').textContent")
    piggy = pg.evaluate("() => document.querySelector('#piggyLine').textContent")
    days = after["terms"]["t2"]["days"]
    tot = after["terms"]["t2"]["total"]
    check("3a 기존 사용자(옛 기본 10,320원) — 10,700원으로 한 번 자동 변경",
          after["settings"]["wage"] == NEW_WAGE and after["settings"].get("wageRev") == 2027
          and "시급 ₩10,700" in line, (after["settings"].get("wage"), line))
    check("3b 과거 기록 금액 소급 재계산 없음 — 12-31 10,320 · 01-01 10,320 · 학기 누적 20,640 그대로",
          days["2026-12-31"]["earned"] == 10320 and days["2027-01-01"]["earned"] == 10320
          and tot == {"seconds": 7200, "earned": 20640}, (days["2026-12-31"]["earned"], days["2027-01-01"]["earned"], tot))
    check("3c 저금통 보존 — 20,640 - 머그컵 10,000 = ₩10,640 그대로",
          piggy == "₩10,640" and after["room"]["purchased"] == {"mug": 1000}, (piggy, after["room"]["purchased"]))
    opp = open_settings_time_fold(pg)
    hint = pg.evaluate("() => document.querySelector('#wageHint').textContent")
    check("3d 기존 사용자 설정 안내 — 2027년 최저시급 10,700원 안내로 바뀜",
          opp and hint == "2027년 최저시급은 10,700원이에요. 1시간 공부하면 ₩10,700이 쌓여요.", hint)
    pg.screenshot(path=str(OUT / "v173-old-user-migrated.png"))
    ctx.close()

    # 4) 사용자 지정 시급(15,000원)은 유지
    st_custom = make_state(wage=15000, wage_rev=None)
    ctx = new_ctx(browser, state=st_custom)
    pg = load_app(ctx)
    a = state_of(pg)
    opp = open_settings_time_fold(pg)
    hint = pg.evaluate("() => document.querySelector('#wageHint').textContent")
    line = pg.evaluate("() => document.querySelector('#wageLine').textContent")
    check("4a 사용자 지정 시급 15,000원 유지 · wageRev만 2027로 · 최저시급 안내 없음",
          a["settings"]["wage"] == 15000 and a["settings"].get("wageRev") == 2027
          and "시급 ₩15,000" in line and "1시간 공부하면 ₩15,000이 쌓여요." == hint, (a["settings"]["wage"], line, hint))
    ctx.close()

    # 5) 업데이트 뒤 직접 고른 10,320원은 다시 10,700원으로 바뀌지 않음 (UI로 변경 → 새로고침)
    ctx = new_ctx(browser)
    pg = load_app(ctx)
    opp = open_settings_time_fold(pg)
    pg.evaluate("""() => { const el = document.querySelector('#setWage'); el.value = '10320';
      el.dispatchEvent(new Event('change', {bubbles:true})); }""")
    pg.wait_for_timeout(350)
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1100)
    if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
        pg.keyboard.press("Escape"); pg.wait_for_timeout(250)
    a = state_of(pg)
    line = pg.evaluate("() => document.querySelector('#wageLine').textContent")
    check("5a 업데이트 뒤 직접 10,320원으로 바꾸면 새로고침에도 그대로 (wageRev 2027)",
          opp and a["settings"]["wage"] == 10320 and a["settings"].get("wageRev") == 2027
          and "시급 ₩10,320" in line, (a["settings"].get("wage"), a["settings"].get("wageRev"), line))
    opp = open_settings_time_fold(pg)
    hint = pg.evaluate("() => document.querySelector('#wageHint').textContent")
    check("5b 직접 고른 10,320원에는 최저시급 안내가 붙지 않음",
          opp and hint == "1시간 공부하면 ₩10,320이 쌓여요.", hint)
    ctx.close()


ANDROID_UA = ("Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) "
              "SamsungBrowser/25.0 Chrome/121.0.0.0 Safari/537.36")


def norm(s):
    return " ".join(s.split())


def todo_texts(pg):
    return pg.evaluate("() => [...document.querySelectorAll('.stodos .st .txt')].map(x => x.textContent.trim())")


def stored_texts(pg, sid="s1"):
    st = state_of(pg)
    t = st["terms"][st["activeTerm"]]
    if sid == "all":
        return [x["text"] for x in t.get("freeTodos", [])]
    s = next(x for x in t["subjects"] if x["id"] == sid)
    return [x["text"] for x in s.get("todos", [])]


def todo_case(browser):
    state = make_state(wage=NEW_WAGE, wage_rev=2027)
    ctx = new_ctx(browser, width=1280, height=800, touch=True, mobile=True, ua=ANDROID_UA, state=state)
    pg = load_app(ctx)
    pg.click("#tabs [data-tab='subject']")
    pg.wait_for_timeout(450)
    forms = pg.locator("[data-add-stodo]")
    check("6a 갤탭 뷰포트(1280×800 터치) — 과목 탭 할 일 입력폼 4개(과목 3 + 자유공부)",
          forms.count() == 4 and pg.locator("[data-add-stodo] input").first.is_visible(),
          forms.count())

    # ① ＋ 버튼 탭
    inp = pg.locator("[data-add-stodo] input").first
    inp.fill("갤탭 터치 할 일")
    pg.locator("[data-add-stodo] button").first.tap()
    pg.wait_for_timeout(450)
    check("6b ＋ 버튼 탭 — 목록에 즉시 등록 · 입력칸 비움 · 저장(todos·todoLog) 반영",
          "갤탭 터치 할 일" in todo_texts(pg) and inp.input_value() == ""
          and "갤탭 터치 할 일" in stored_texts(pg, "s1")
          and any(x.get("t") == "갤탭 터치 할 일" for x in state_of(pg)["terms"]["t2"]["days"][DAY].get("todoLog", [])),
          (todo_texts(pg), stored_texts(pg, "s1")))

    # ② Enter (조합 아님)
    inp = pg.locator("[data-add-stodo] input").first
    inp.fill("갤탭 엔터 할 일")
    inp.press("Enter")
    pg.wait_for_timeout(450)
    check("6c Enter 키 — 즉시 등록 · 저장 반영",
          "갤탭 엔터 할 일" in todo_texts(pg) and "갤탭 엔터 할 일" in stored_texts(pg, "s1"),
          todo_texts(pg))

    # ③ 조합 시작만 하고 compositionend 없이(갤탭 삼성 키보드 stuck) ＋ 탭
    inp = pg.locator("[data-add-stodo] input").first
    inp.focus()
    inp.fill("조합 상태 탭 할 일")
    pg.evaluate("""() => { const i=document.querySelector('[data-add-stodo] input');
      i.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'조'})); }""")
    pg.locator("[data-add-stodo] button").first.tap()
    pg.wait_for_timeout(450)
    check("6d 한글 조합 상태가 끝나지 않아도 ＋ 탭 — 입력값 그대로 등록",
          "조합 상태 탭 할 일" in todo_texts(pg) and "조합 상태 탭 할 일" in stored_texts(pg, "s1"),
          todo_texts(pg))

    # ③-2 stuck 뒤에도 다음 Enter 가 막히지 않음 (조합 상태 초기화)
    inp = pg.locator("[data-add-stodo] input").first
    inp.fill("조합 풀린 뒤 엔터")
    inp.press("Enter")
    pg.wait_for_timeout(450)
    check("6e 조합 상태가 남지 않아 다음 Enter 도 정상 등록",
          "조합 풀린 뒤 엔터" in todo_texts(pg), todo_texts(pg))

    # ④ 안드로이드 IME Enter — keydown(229, isComposing) → compositionend → keyup
    inp = pg.locator("[data-add-stodo] input").first
    inp.focus()
    inp.fill("안드로이드 엔터 할 일")
    pg.evaluate("""() => { const i=document.querySelector('[data-add-stodo] input');
      i.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'안'}));
      i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:229,which:229,isComposing:true,bubbles:true,cancelable:true}));
      i.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'안드로이드 엔터 할 일'}));
      i.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',code:'Enter',keyCode:229,which:229,bubbles:true}));
    }""")
    pg.wait_for_timeout(500)
    check("6f 안드로이드 IME Enter(keydown 229→compositionend→keyup) — 한 번에 등록",
          "안드로이드 엔터 할 일" in todo_texts(pg) and "안드로이드 엔터 할 일" in stored_texts(pg, "s1"),
          todo_texts(pg))

    # ⑤ 조합 중(compositionstart 유지) ＋ 탭 — 버튼 경로
    inp = pg.locator("[data-add-stodo] input").first
    inp.focus()
    inp.fill("조합 중 버튼 등록")
    pg.evaluate("""() => { const i=document.querySelector('[data-add-stodo] input');
      i.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'조'}));
      i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:229,which:229,isComposing:true,bubbles:true,cancelable:true}));
    }""")
    pg.locator("[data-add-stodo] button").first.tap()
    pg.wait_for_timeout(450)
    check("6g 조합 중 Enter(확정) 뒤 바로 ＋ 탭 — 등록",
          "조합 중 버튼 등록" in todo_texts(pg) and "조합 중 버튼 등록" in stored_texts(pg, "s1"),
          todo_texts(pg))

    # ⑥ 새로고침 뒤에도 유지 + 자유공부 폼도 동작
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1100)
    pg.click("#tabs [data-tab='subject']")
    pg.wait_for_timeout(400)
    free_inp = pg.locator("[data-add-stodo='all'] input")
    free_inp.fill("자유공부 할 일")
    pg.locator("[data-add-stodo='all'] button").tap()
    pg.wait_for_timeout(400)
    check("6h 새로고침 뒤 등록 유지 · 자유공부 할 일 폼도 등록",
          all(t in todo_texts(pg) for t in ["갤탭 터치 할 일", "갤탭 엔터 할 일", "안드로이드 엔터 할 일", "자유공부 할 일"])
          and "자유공부 할 일" in stored_texts(pg, "all"),
          todo_texts(pg))
    pg.screenshot(path=str(OUT / "v173-tablet-todo-added.png"))
    ctx.close()

    # ⑦ 데스크톱(터치 아님) — 한글 조합 Enter 1번은 확정만, 2번째 Enter 로 등록 (기존 동작 유지)
    ctx = new_ctx(browser, width=1280, height=1000, touch=False, mobile=False, state=make_state(wage=NEW_WAGE, wage_rev=2027))
    pg = load_app(ctx)
    pg.click("#tabs [data-tab='subject']")
    pg.wait_for_timeout(400)
    inp = pg.locator("[data-add-stodo] input").first
    inp.focus()
    inp.fill("데스크톱 조합 엔터")
    pg.evaluate("""() => { const i=document.querySelector('[data-add-stodo] input');
      i.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'데'}));
      i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:229,which:229,isComposing:true,bubbles:true,cancelable:true}));
      i.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'데스크톱 조합 엔터'}));
      i.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',code:'Enter',keyCode:229,which:229,bubbles:true}));
    }""")
    pg.wait_for_timeout(400)
    first_try = "데스크톱 조합 엔터" in todo_texts(pg)
    inp = pg.locator("[data-add-stodo] input").first
    inp.press("Enter")
    pg.wait_for_timeout(400)
    second_try = "데스크톱 조합 엔터" in todo_texts(pg)
    check("6i 데스크톱 — 한글 조합 Enter 1번은 확정만(등록 안 함) · 2번째 Enter 에 등록",
          (not first_try) and second_try, (first_try, second_try, todo_texts(pg)))
    ctx.close()


GEOM_JS = """(which) => {
  const p = document.querySelector('#panel-cal');
  const pl = document.querySelector('#ddSessions .pl');
  if (!pl) return null;
  const pr = p.getBoundingClientRect(), er = pl.getBoundingClientRect();
  if (which === 'top') p.scrollTop = Math.round(p.scrollTop + (er.top - pr.top) - 4);
  else if (which === 'bottom') p.scrollTop = Math.round(p.scrollTop + (er.bottom - pr.bottom) + 4);
  const pr2 = p.getBoundingClientRect(), b = pl.getBoundingClientRect();
  const rows = [...pl.querySelectorAll('.pl-row')].map(r => {
    const rb = r.getBoundingClientRect(); const h = r.querySelector('.pl-h');
    return { label: h.textContent.trim(), top: rb.top, bottom: rb.bottom, h: rb.height,
      cells: [...r.querySelectorAll('.pl-c')].map((c, i) => { const cb = c.getBoundingClientRect();
        return { i, on: c.classList.contains('on'), l: cb.left, r: cb.right, t: cb.top, b: cb.bottom,
                 style: c.getAttribute('style') || '', title: c.getAttribute('title') || '' }; }) };
  });
  const cs = el => el ? getComputedStyle(el, '::after') : null;
  const onCell = pl.querySelector('.pl-c.on'), offCell = pl.querySelector('.pl-c:not(.on)');
  const lastRow = pl.querySelector('.pl-row:last-child'); const lastOn = lastRow && lastRow.querySelector('.pl-c.on');
  return {
    panel: { x: pr2.left, y: pr2.top, w: pr2.width, h: pr2.height, st: p.scrollTop },
    rows,
    afterOn: onCell ? { content: cs(onCell).content, bg: cs(onCell).backgroundColor, h: cs(onCell).height,
                        pos: cs(onCell).position, pe: cs(onCell).pointerEvents } : null,
    afterOff: offCell ? { content: cs(offCell).content } : null,
    afterLast: lastOn ? { content: cs(lastOn).content, display: cs(lastOn).display } : null,
    hourOn: getComputedStyle(document.documentElement).getPropertyValue('--pl-hour-on').trim(),
    plLine: getComputedStyle(document.documentElement).getPropertyValue('--pl-line').trim(),
  };
}"""


def capture_view(pg, path, which):
    g = pg.evaluate(GEOM_JS, which)
    pg.wait_for_timeout(120)
    g = pg.evaluate(GEOM_JS, "none")
    clip = {"x": g["panel"]["x"], "y": g["panel"]["y"], "width": g["panel"]["w"], "height": g["panel"]["h"]}
    pg.screenshot(path=str(path), clip=clip)
    return Image.open(path).convert("RGB"), g


def near(c1, c2, tol=10):
    return all(abs(a - b) <= tol for a, b in zip(c1, c2))


def sample(im, g, vx, vy, dsf=2):
    x = int(round((vx - g["panel"]["x"]) * dsf)); y = int(round((vy - g["panel"]["y"]) * dsf))
    x = min(im.width - 1, max(0, x)); y = min(im.height - 1, max(0, y))
    return im.getpixel((x, y))


def vband(im, g, vx, lo, hi, dsf=2):
    x = min(im.width - 1, max(0, int(round((vx - g["panel"]["x"]) * dsf))))
    y0 = max(0, int(round((lo - g["panel"]["y"]) * dsf)))
    y1 = min(im.height - 1, int(round((hi - g["panel"]["y"]) * dsf)))
    return [(y, im.getpixel((x, y))) for y in range(y0, y1 + 1)]


def has_run(col, color, n=2, tol=10):
    run = 0
    for i, (_, p) in enumerate(col):
        if near(p, color, tol):
            run += 1
            if run >= n:
                return (i - run + 1, i)
        else:
            run = 0
    return None


def filled_x(c):
    st = c["style"].replace(" ", "")
    w = c["r"] - c["l"]
    if st.startswith("background-image:linear-gradient(toright,transparent"):
        return c["l"] + w * 0.8
    if ",transparent" in st:
        return c["l"] + w * 0.2
    return c["l"] + w * 0.5


def row_visible(g, ri):
    r = g["rows"][ri]
    return r["top"] >= g["panel"]["y"] + 3 and r["bottom"] <= g["panel"]["y"] + g["panel"]["h"] - 3


def planner_case(browser, theme):
    ctx = new_ctx(browser, width=1280, height=1000, state=make_state(theme=theme, wage=NEW_WAGE, wage_rev=2027))
    pg = load_app(ctx)
    pg.click("#tabs [data-tab='cal']")
    pg.wait_for_timeout(350)
    pg.click(f"#calGrid [data-date='{DAY}']")
    pg.wait_for_timeout(450)
    views = []
    for which in ("top", "bottom"):
        img, g = capture_view(pg, OUT / f"v173-planner-{theme}-{which}.png", which)
        views.append((img, g))
    g0 = views[0][1]
    check(f"7[{theme}]a 플래너 ::after — 채운 칸만 1px 시간선 · 빈 칸 없음",
          g0["afterOn"] and g0["afterOn"]["content"] not in ("none", "normal", "")
          and g0["afterOn"]["h"] == "1px" and g0["afterOn"]["pe"] == "none"
          and g0["afterOn"]["bg"] == "rgb(%d, %d, %d)" % HOUR_ON[theme]
          and g0["afterOff"]["content"] in ("none", "normal"), (g0["afterOn"], g0["afterOff"]))

    # 채운 줄: 보이는 채운 칸 하나에서 맨 아래 1px 이 --pl-hour-on 인지 픽셀로 확인
    filled_ok = None; empty_ok = None
    for img, g in views:
        for ri, row in enumerate(g["rows"]):
            if not row_visible(g, ri) or ri == len(g["rows"]) - 1:
                continue
            filled = [c for c in row["cells"] if c["on"]]
            if filled and filled_ok is None:
                c = next((x for x in filled if 2 <= x["i"] <= 4), filled[0])
                cx = filled_x(c)
                col = vband(img, g, cx, row["bottom"] - 2.5, row["bottom"] + 1.5)
                filled_ok = has_run(col, HOUR_ON[theme], 2) is not None
                continue
            if not filled and empty_ok is None:
                c = row["cells"][3]; cx = (c["l"] + c["r"]) / 2
                col = vband(img, g, cx, row["bottom"] - 2.5, row["bottom"] + 1.5)
                empty_ok = has_run(col, PL_LINE[theme], 2) is not None
    check(f"7[{theme}]b 픽셀 — 채운 칸 아래 1시간 경계선(--pl-hour-on {HOUR_ON[theme]}) 보임",
          filled_ok is True, filled_ok)
    check(f"7[{theme}]c 픽셀 — 빈 줄 1시간 경계선(--pl-line {PL_LINE[theme]}) 그대로",
          empty_ok is True, empty_ok)
    check(f"7[{theme}]d CSS 변수 — --pl-hour-on {g0['hourOn']} · --pl-line {g0['plLine']}",
          g0["hourOn"].upper() == ("#A8926F" if theme == "light" else "#554B3E")
          and g0["plLine"].upper() == ("#D9C9B2" if theme == "light" else "#554B3E"))
    ctx.close()


def main(browser):
    static_checks()
    # 조용한 핸들러
    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), lambda *a, **k: Quiet(*a, directory=str(APP), **k))
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    wage_case(browser)
    todo_case(browser)
    for theme in ("light", "dark"):
        planner_case(browser, theme)

    check("8 콘솔 오류 0건", len(errors) == 0, errors[:5])
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        code = main(b)
        b.close()
    sys.exit(code)
