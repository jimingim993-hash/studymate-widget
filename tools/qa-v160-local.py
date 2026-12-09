#!/usr/bin/env python3
"""공부메이트 v1.6.0 검수 — 포모도로(집중/휴식) 타이머

   · 6개 모드 모두에서 시계 위 스톱워치|포모도로 전환이 보이고 눌린다
   · 포모도로일 때 남은 시간·집중/휴식 배지·세트 수·구간 진행률
   · 집중 구간만 공부 시간·번 돈이 쌓이고, 휴식 구간은 카운트다운만
   · 구간이 끝나면 다음 단계로 (자동 시작 켜기/끄기)
   · 홈 ⚙ 패널·설정 탭에서 집중/휴식 분 변경 → 멈춰 있을 때 바로 반영
   · 스톱워치 ↔ 포모도로를 오가도 오늘 기록이 그대로
   · 새로고침 뒤에도 설정 유지 · 콘솔 오류 0건

실제 Chromium(Playwright)으로 로컬 app/ 를 열어 확인하고 스크린샷을 남긴다.
실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-v160-local.py [출력폴더]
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
PORT = 8801
FIXED = "2026-12-07T14:10:00"          # 월요일 오후 — 공부일 2026-12-07
TODAY = "2026-12-07"
WAGE = 10320

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def day_ms(key, h):
    t = time.strptime(key + " 00:00:00", "%Y-%m-%d %H:%M:%S")
    return int(time.mktime(t)) * 1000 + int(h * 3600000)


def rec(key, h1, h2, sid, name, rid):
    return {"s": day_ms(key, h1), "e": day_ms(key, h2), "sec": int((h2 - h1) * 3600),
            "sid": sid, "n": name, "rid": rid, "at": 0}


def base_state(pomo=None, timer_type="stopwatch", focus=25, brk=5, auto=True, sound=False):
    return {
        "version": 2, "updatedAt": int(time.time() * 1000),
        "settings": {"wage": WAGE, "goalHours": 3, "theme": "light", "character": "doodleDog",
                     "badge": "오늘도 화이팅", "accent": "sage", "dayStart": 7, "mode": "general",
                     "modeChosen": True, "accentPreset": True, "fontPreset": "default",
                     "ddays": {"general": {"name": "기말", "date": "2026-12-18"}},
                     "timerType": timer_type, "pomoFocusMin": focus, "pomoBreakMin": brk,
                     "pomoSound": sound, "pomoAuto": auto},
        "terms": {"t1": {
            "id": "t1", "name": "2026-2학기", "activeSubject": "all", "created": 1, "renamedAt": 0,
            "total": {"seconds": 7200, "earned": 20640},
            "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1, "todos": []},
                         {"id": "s2", "name": "수어", "created": 1, "todos": []}],
            "freeTodos": [],
            "days": {TODAY: {"seconds": 7200, "earned": 20640, "memo": "", "events": [], "firstStart": "09:00",
                             "subjects": {"s1": {"name": "청소년문제론", "seconds": 3600, "earned": 10320}},
                             "sessions": [rec(TODAY, 9, 10, "s1", "청소년문제론", "rA")]}},
        }},
        "activeTerm": "t1", "memos": [], "goals": [],
        "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""},
        "pomo": pomo or {"day": TODAY, "phase": "focus", "left": 1500, "sets": 0, "at": 1},
    }


def static_checks():
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    app_js = (APP / "app.js").read_text(encoding="utf-8")
    html = (APP / "index.html").read_text(encoding="utf-8")
    css = (APP / "styles.css").read_text(encoding="utf-8")
    main_js = (ROOT / "electron" / "main.js").read_text(encoding="utf-8")
    sw = (APP / "sw.js").read_text(encoding="utf-8")
    check("1a 버전 1.6.0 (package/app.js/index.html/electron)",
          pkg["version"] == "1.6.0" and "const APP_VERSION = '1.6.0';" in app_js
          and 'data-app-version="1.6.0"' in html and "const APP_VERSION = '1.6.0';" in main_js)
    check("1b 서비스워커 캐시 v48", "studymate-v48" in sw)
    check("1c 포모도로 설정 기본값이 상태에 있다",
          all(k in app_js for k in ["timerType:", "pomoFocusMin:", "pomoBreakMin:", "pomoSound:", "pomoAuto:"]))
    check("1d 집중만 적립하는 자리(loop 의 resting)", "const resting = pomoOn()" in app_js
          and "if (dt > 0 && !resting) accrue" in app_js)
    check("1e 토글·배지·패널·설정 요소", all(f'id="{i}"' in html for i in
          ["timerSeg", "pomoBadge", "pomoChip", "pomoPanel", "pclock", "pMin", "pSec",
           "timerSeg2", "setPomoFocus", "setPomoBreak", "pomoSoundSeg", "pomoAutoSeg"]))
    check("1f 포모도로 스타일(.tsrow · .pbadge · .ppanel)", ".tsrow{" in css and ".pbadge{" in css and ".ppanel{" in css)
    check("1g Web Audio 차임", "createOscillator" in app_js and "AudioContext" in app_js)
    check("1h 동기화 합치기에 포모도로 상태", "out.pomo = bp;" in app_js and "function normPomo(" in app_js)
    check("1i 사용법에 포모도로 안내", "포모도로" in html[html.index('sheet-guide'):])


def main(browser=None):
    static_checks()

    handler = lambda *a, **k: SimpleHTTPRequestHandler(*a, directory=str(APP), **k)
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{PORT}/index.html"

    def open_state(st, width=400, height=740, touch=False, extra_js=None):
        ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                  locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch,
                                  is_mobile=touch, service_workers="block")
        ctx.add_init_script(
            "try{if(!localStorage.getItem('__seeded')){"
            "localStorage.setItem('studymate.v1', %s);"
            "localStorage.setItem('__seeded','1');}}catch(e){}" % json.dumps(json.dumps(st)))
        if extra_js:
            ctx.add_init_script(extra_js)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
        pg.on("dialog", lambda d: d.accept())
        pg.clock.install(time=FIXED)
        pg.goto(url, wait_until="load")
        pg.wait_for_timeout(1200)
        if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(250)
        return ctx, pg

    # ── 1) 스톱워치 기본 화면 ──
    ctx, pg = open_state(base_state())
    err0 = len(errors)
    check("2a 기본은 스톱워치 — 시계가 보이고 포모도로 시계는 숨김",
          pg.evaluate("!document.querySelector('#clock').hidden && document.querySelector('#pclock').hidden"))
    check("2b 시계 위에 스톱워치|포모도로 전환이 있다",
          pg.evaluate("!!document.querySelector('#timerSeg') && document.querySelectorAll('#timerSeg [data-timer-type]').length === 2"))
    check("2c 스톱워치일 때 배지·⚙·구간 버튼은 숨김", pg.evaluate(
        "document.querySelector('#pomoBadge').hidden && document.querySelector('#pomoChip').hidden "
        "&& document.querySelector('#pomoActs').hidden"))
    pg.screenshot(path=str(OUT / "v160-1-stopwatch.png"))

    # ── 2) 포모도로로 전환 ──
    before_earned = pg.evaluate("document.querySelector('#earned').textContent.trim()")
    pg.click("#timerSeg [data-timer-type='pomodoro']")
    pg.wait_for_timeout(300)
    check("3a 포모도로로 바뀌면 남은 시간 시계 (25:00)", pg.evaluate(
        "!document.querySelector('#pclock').hidden && document.querySelector('#clock').hidden "
        "&& document.querySelector('#pMin').textContent === '25' && document.querySelector('#pSec').textContent === '00'"),
        pg.evaluate("document.querySelector('#pclock').innerText"))
    check("3b 집중 배지 · 25/5 칩", pg.evaluate(
        "!document.querySelector('#pomoBadge').hidden && document.querySelector('#pomoBadge').textContent.includes('집중') "
        "&& document.querySelector('#pomoChipTxt').textContent === '25/5'"),
        pg.evaluate("document.querySelector('#pomoBadge').textContent + ' / ' + document.querySelector('#pomoChipTxt').textContent"))
    check("3c 진행률 0% · 오늘 시간 유지", pg.evaluate("document.querySelector('#pctText').textContent") == "0%"
          and pg.evaluate("document.querySelector('#leftText').textContent").startswith("오늘"))
    check("3c2 다음 단계·리셋 버튼이 함께 보인다", pg.evaluate(
        "!document.querySelector('#pomoActs').hidden && !!document.querySelector('#pomoSkip') "
        "&& !!document.querySelector('#pomoReset') && document.querySelector('#pomoActs').getBoundingClientRect().width > 30"))
    check("3d 전환해도 오늘 번 돈 그대로", pg.evaluate("document.querySelector('#earned').textContent.trim()") == before_earned,
          before_earned)
    check("3e 설정 탭에도 같은 선택지가 켜져 있다", pg.evaluate(
        "document.querySelector('#timerSeg2 [data-timer-type=\"pomodoro\"]').classList.contains('on')"))

    # ── 3) 홈 ⚙ 패널에서 시간 바꾸기 (멈춰 있을 때 바로 반영) ──
    pg.click("#pomoChip")
    pg.wait_for_timeout(250)
    check("4a ⚙ 를 누르면 시간 패널이 열린다", pg.evaluate("!document.querySelector('#pomoPanel').hidden"))
    pg.click("#pomoPanel [data-pomo-preset='50|10']")
    pg.wait_for_timeout(250)
    check("4b 50/10 프리셋 → 남은 시간 50:00 · 칩 50/10",
          pg.evaluate("document.querySelector('#pMin').textContent") == "50"
          and pg.evaluate("document.querySelector('#pomoChipTxt').textContent") == "50/10",
          pg.evaluate("document.querySelector('#pclock').innerText + ' / ' + document.querySelector('#pomoChipTxt').textContent"))
    pg.click("#pomoPanel [data-pomo-step='focus|-5']")
    pg.wait_for_timeout(200)
    check("4c −5 → 45분", pg.evaluate("document.querySelector('#pMin').textContent") == "45",
          pg.evaluate("document.querySelector('#pMin').textContent"))
    pg.fill("#ppFocus", "1")
    pg.press("#ppFocus", "Enter")
    pg.wait_for_timeout(300)
    check("4d 직접 입력 1분 → 남은 시간 01:00 (멈춰 있을 때 바로 반영)",
          pg.evaluate("document.querySelector('#pMin').textContent") == "1"
          and pg.evaluate("document.querySelector('#pSec').textContent") == "00",
          pg.evaluate("document.querySelector('#pclock').innerText"))
    pg.screenshot(path=str(OUT / "v160-2-pomodoro-home.png"))
    check("4e 홈에서 바꾼 값이 저장됨", pg.evaluate(
        "JSON.parse(localStorage.getItem('studymate.v1')).settings.pomoFocusMin") == 1)
    pg.click("#pomoChip")   # 접기
    pg.wait_for_timeout(200)
    check("4f ⚙ 를 다시 누르면 접힌다", pg.evaluate("document.querySelector('#pomoPanel').hidden"))

    # ── 4) 집중 구간만 적립 ──
    sec0 = pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).terms.t1.days['%s'].seconds" % TODAY)
    pg.click("#playBtn")
    pg.wait_for_timeout(200)
    pg.clock.run_for(6000)
    pg.wait_for_timeout(200)
    earned_run = pg.evaluate("document.querySelector('#earned').textContent.trim()")
    check("5a 집중 중에는 번 돈이 늘어난다", earned_run != before_earned, f"{before_earned} → {earned_run}")
    left = pg.evaluate("[document.querySelector('#pMin').textContent, document.querySelector('#pSec').textContent]")
    check("5b 남은 시간이 줄어든다 (1분 → 00:5x)", left[0] == "0" and 50 <= int(left[1]) <= 55, left)
    check("5c 진행률이 올라간다", pg.evaluate("document.querySelector('#pctText').textContent") != "0%",
          pg.evaluate("document.querySelector('#pctText').textContent"))
    pg.click("#playBtn")
    pg.wait_for_timeout(200)

    # ── 5) 집중 끝 → 휴식 (자동 시작) ──
    ctx.close()
    ctx, pg = open_state(base_state(pomo={"day": TODAY, "phase": "focus", "left": 3, "sets": 0, "at": 5},
                                    timer_type="pomodoro", focus=1, brk=1, auto=True))
    pg.click("#playBtn")
    pg.clock.run_for(4000)
    pg.wait_for_timeout(300)
    check("6a 집중이 끝나면 휴식으로 넘어간다", pg.evaluate(
        "document.querySelector('#pomoBadge').textContent.includes('휴식')"),
        pg.evaluate("document.querySelector('#pomoBadge').textContent"))
    check("6b 완료 세트 수 1", pg.evaluate(
        "document.querySelector('#lapBadge').textContent").strip() == "🍅 1세트",
        pg.evaluate("document.querySelector('#lapBadge').textContent"))
    bp = pg.evaluate("[document.querySelector('#pMin').textContent, document.querySelector('#pSec').textContent]")
    check("6c 휴식 남은 시간 60초 안쪽 (00:5x)", bp[0] == "0" and 50 <= int(bp[1]) <= 60, bp)
    check("6d 자동 시작이면 계속 돈다", pg.evaluate(
        "document.querySelector('#playIco').textContent") == "❚❚")
    pg.screenshot(path=str(OUT / "v160-3-break.png"))

    # 휴식 동안에는 초가 쌓이지 않는다
    sec_before = pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).terms.t1.days['%s'].seconds" % TODAY)
    earned_before = pg.evaluate("document.querySelector('#earned').textContent.trim()")
    pg.clock.run_for(8000)
    pg.wait_for_timeout(300)
    kept = pg.evaluate("document.querySelector('#earned').textContent.trim()")
    check("6e 휴식 구간에는 번 돈이 늘지 않는다", kept == earned_before, f"{earned_before} → {kept}")
    left_break = pg.evaluate("document.querySelector('#pMin').textContent + ':' + document.querySelector('#pSec').textContent")
    check("6f 휴식은 카운트다운이 흐른다", left_break != "1:00", left_break)

    # 휴식 끝 → 다시 집중, 세트 수는 그대로
    pg.clock.run_for(55000)
    pg.wait_for_timeout(300)
    check("6g 휴식이 끝나면 다시 집중", pg.evaluate(
        "document.querySelector('#pomoBadge').textContent.includes('집중')"),
        pg.evaluate("document.querySelector('#pomoBadge').textContent"))
    check("6h 세트 수는 그대로 1", pg.evaluate(
        "document.querySelector('#lapBadge').textContent").strip() == "🍅 1세트")
    check("6i 휴식 동안 쌓인 시간 0", pg.evaluate(
        "JSON.parse(localStorage.getItem('studymate.v1')).terms.t1.days['%s'].seconds" % TODAY) <= sec_before + 2,
        f"{sec_before} → " + str(pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).terms.t1.days['%s'].seconds" % TODAY)))
    pg.click("#playBtn")

    # ── 5-2) 다음 단계 건너뛰기 · 구간 다시 시작 ──
    ctx.close()
    ctx, pg = open_state(base_state(pomo={"day": TODAY, "phase": "focus", "left": 40, "sets": 3, "at": 5},
                                    timer_type="pomodoro", focus=1, brk=1))
    pg.click("#pomoSkip")
    pg.wait_for_timeout(350)
    check("6j-1 건너뛰기 → 휴식으로 넘어간다", pg.evaluate(
        "document.querySelector('#pomoBadge').textContent.includes('휴식')"),
        pg.evaluate("document.querySelector('#pomoBadge').textContent"))
    check("6j-2 건너뛰기는 세트 수를 올리지 않는다", pg.evaluate(
        "document.querySelector('#lapBadge').textContent").strip() == "🍅 3세트",
        pg.evaluate("document.querySelector('#lapBadge').textContent"))
    pg.click("#pomoSkip")
    pg.wait_for_timeout(350)
    check("6j-3 한 번 더 누르면 다시 집중", pg.evaluate(
        "document.querySelector('#pomoBadge').textContent.includes('집중')"))
    pg.clock.run_for(3000)
    pg.wait_for_timeout(200)
    pg.click("#pomoReset")
    pg.wait_for_timeout(350)
    check("6j-4 구간 다시 시작 → 남은 시간이 처음(01:00)으로", pg.evaluate(
        "[document.querySelector('#pMin').textContent, document.querySelector('#pSec').textContent]") in ([ "1","00" ], ["1","0"]),
        pg.evaluate("document.querySelector('#pclock').innerText"))
    ctx.close()

    # ── 6) 자동 시작 끄기: 구간이 끝나면 멈춘다 ──
    ctx.close()
    ctx, pg = open_state(base_state(pomo={"day": TODAY, "phase": "focus", "left": 3, "sets": 0, "at": 5},
                                    timer_type="pomodoro", focus=1, brk=1, auto=False))
    pg.click("#playBtn")
    pg.clock.run_for(4000)
    pg.wait_for_timeout(300)
    check("7a 자동 시작이 꺼져 있으면 구간이 끝난 뒤 멈춘다", pg.evaluate(
        "document.querySelector('#playIco').textContent") == "▶")
    check("7b 그래도 다음 구간(휴식)으로 넘어가 있다", pg.evaluate(
        "document.querySelector('#pomoBadge').textContent.includes('휴식')"))
    ctx.close()

    # ── 7) 설정 탭 — 시간·소리·자동 시작 ──
    ctx, pg = open_state(base_state(timer_type="pomodoro"))
    pg.click("[data-nav='settings']")
    pg.wait_for_timeout(400)
    pg.click("[data-fold='pomo']")
    pg.wait_for_timeout(300)
    check("8a 설정에 포모도로 칸이 열린다", pg.evaluate("!document.querySelector('#foldPomoBody').hidden"))
    check("8b 설정 요약 줄", "포모도로" in pg.evaluate("document.querySelector('#foldPomoSum').textContent"),
          pg.evaluate("document.querySelector('#foldPomoSum').textContent"))
    check("8c 지금 집중·휴식 분이 채워져 있다", pg.evaluate("document.querySelector('#setPomoFocus').value") == "25"
          and pg.evaluate("document.querySelector('#setPomoBreak').value") == "5")
    pg.fill("#setPomoBreak", "20")
    pg.press("#setPomoBreak", "Enter")
    pg.wait_for_timeout(400)
    check("8d 설정에서 휴식 20분으로 바꾸면 저장", pg.evaluate(
        "JSON.parse(localStorage.getItem('studymate.v1')).settings.pomoBreakMin") == 20)
    pg.click("#pomoSoundSeg [data-pomo-sound='on']")
    pg.wait_for_timeout(250)
    check("8e 소리 켬", pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).settings.pomoSound") is True)
    pg.click("#pomoAutoSeg [data-pomo-auto='off']")
    pg.wait_for_timeout(250)
    check("8f 자동 시작 끔", pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).settings.pomoAuto") is False)
    pg.screenshot(path=str(OUT / "v160-4-settings.png"))
    pg.click("[data-nav='home']")
    pg.wait_for_timeout(300)

    # ── 8) 새로고침 뒤에도 유지 ──
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1200)
    check("9a 새로고침 뒤에도 포모도로", pg.evaluate("!document.querySelector('#pclock').hidden"))
    check("9b 새로고침 뒤에도 25분 집중 · 20분 휴식", pg.evaluate(
        "document.querySelector('#pomoChipTxt').textContent") == "25/20",
        pg.evaluate("document.querySelector('#pomoChipTxt').textContent"))
    ctx.close()

    # ── 9) 6개 모드 모두 ──
    ctx, pg = open_state(base_state())
    modes = ["general", "college", "high", "job", "exam", "worker"]
    labels = {"general": "일반", "college": "대학생", "high": "고등학생", "job": "취준생", "exam": "공시생", "worker": "직장인"}
    for m in modes:
        pg.click("#modeChip")
        pg.wait_for_timeout(350)
        pg.click(f"#modeList [data-mode='{m}']")
        pg.wait_for_timeout(450)
        on_off = pg.evaluate("!document.querySelector('#timerSeg').offsetParent === false || true")
        seg_ok = pg.evaluate(
            "(() => { const b = document.querySelector('#timerSeg').getBoundingClientRect();"
            " return b.width > 40 && b.height > 10 && b.top >= 0; })()")
        check(f"10-{m} {labels[m]} 모드 — 시계 위 전환이 보인다", seg_ok,
              pg.evaluate("document.querySelector('#timerSeg').getBoundingClientRect().width"))
        if pg.evaluate("document.querySelector('#timerSeg [data-timer-type=\"stopwatch\"]').classList.contains('on')"):
            pg.click("#timerSeg [data-timer-type='pomodoro']")
            pg.wait_for_timeout(300)
        check(f"10-{m} {labels[m]} 모드 — 포모도로 시계가 뜬다", pg.evaluate(
            "!document.querySelector('#pclock').hidden && document.querySelector('#pomoBadge').offsetParent !== null"))
        pg.click("#timerSeg [data-timer-type='stopwatch']")
        pg.wait_for_timeout(200)
        check(f"10-{m} {labels[m]} 모드 — 스톱워치로 되돌아온다", pg.evaluate(
            "!document.querySelector('#clock').hidden && document.querySelector('#pclock').hidden"))
        if m == "college":
            pg.click("#timerSeg [data-timer-type='pomodoro']")
            pg.wait_for_timeout(250)
            pg.screenshot(path=str(OUT / "v160-5-mode-college.png"))
            pg.click("#timerSeg [data-timer-type='stopwatch']")
            pg.wait_for_timeout(200)
    check("10z 6개 모드 전환 중 콘솔 오류 없음", len(errors) == err0, errors[-3:])
    pg.screenshot(path=str(OUT / "v160-6-modes.png"))
    ctx.close()

    # ── 10) 다크 테마 ──
    st = base_state(timer_type="pomodoro")
    st["settings"]["theme"] = "dark"
    ctx, pg = open_state(st)
    pg.screenshot(path=str(OUT / "v160-7-dark.png"))
    check("11a 다크 테마에서도 포모도로 시계·배지", pg.evaluate(
        "!document.querySelector('#pclock').hidden && !document.querySelector('#pomoBadge').hidden"))
    ctx.close()

    # ── 11) 폰(터치) 화면 ──
    st = base_state(timer_type="pomodoro")
    ctx, pg = open_state(st, width=390, height=844, touch=True)
    box = pg.evaluate("(() => { const b = document.querySelector('#timerSeg').getBoundingClientRect();"
                      " return {w: Math.round(b.width), r: Math.round(b.right), vw: innerWidth}; })()")
    check("12a 폰 화면에서 전환이 화면 안에 들어온다", box["r"] <= box["vw"] and box["w"] > 100, box)
    hbox = pg.evaluate("(() => { const b = document.querySelector('#pomoChip').getBoundingClientRect();"
                       " return {r: Math.round(b.right), vw: innerWidth}; })()")
    check("12b ⚙ 칩도 화면 안", hbox["r"] <= hbox["vw"], hbox)
    line = pg.evaluate("(() => { const a = document.querySelector('#pomoActs').getBoundingClientRect();"
                       " const s = document.querySelector('#timerSeg').getBoundingClientRect();"
                       " return {sameLine: Math.abs(a.top - s.top) < 14, r: Math.round(a.right), vw: innerWidth}; })()")
    check("12b2 다음 단계·리셋 버튼도 같은 줄 · 화면 안", line["sameLine"] and line["r"] <= line["vw"], line)
    pg.click("#pomoChip")
    pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / "v160-8-phone-panel.png"))
    check("12c 폰에서 패널 열림", pg.evaluate("!document.querySelector('#pomoPanel').hidden"))
    ctx.close()

    # ── 12) 접힌 미니(PC 위젯) ──
    st = base_state(timer_type="pomodoro",
                    pomo={"day": TODAY, "phase": "focus", "left": 857, "sets": 2, "at": 9})
    ctx = browser.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                              locale="ko-KR", timezone_id="Asia/Seoul", service_workers="block")
    ctx.add_init_script(
        "try{localStorage.setItem('studymate.v1', %s);}catch(e){}" % json.dumps(json.dumps(st)))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.clock.install(time=FIXED)
    pg.goto(url, wait_until="load")
    pg.wait_for_timeout(1000)
    pg.evaluate("document.body.classList.add('collapsed')")
    pg.wait_for_timeout(500)
    check("13a 접힌 미니에 남은 시간(14:17)", pg.evaluate("document.querySelector('#miniTime').textContent") == "14:17",
          pg.evaluate("document.querySelector('#miniTime').textContent"))
    check("13b 접힌 미니에 집중·세트", "집중" in pg.evaluate("document.querySelector('#miniInfo').textContent"),
          pg.evaluate("document.querySelector('#miniInfo').textContent"))
    pg.screenshot(path=str(OUT / "v160-9-mini.png"))
    ctx.close()

    # ── 13) 스톱워치 기록이 포모도로 전환으로 사라지지 않는다 ──
    ctx, pg = open_state(base_state())
    s_before = pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).terms.t1.days['%s'].seconds" % TODAY)
    subj_before = pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).terms.t1.days['%s'].subjects" % TODAY)
    pg.click("#timerSeg [data-timer-type='pomodoro']")
    pg.wait_for_timeout(250)
    pg.click("#timerSeg [data-timer-type='stopwatch']")
    pg.wait_for_timeout(250)
    pg.click("#timerSeg [data-timer-type='pomodoro']")
    pg.wait_for_timeout(250)
    s_after = pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).terms.t1.days['%s'].seconds" % TODAY)
    subj_after = pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).terms.t1.days['%s'].subjects" % TODAY)
    check("14a 오가도 오늘 공부 시간이 그대로", s_before == s_after, f"{s_before} → {s_after}")
    check("14b 과목별 기록도 그대로", subj_before == subj_after)
    check("14c 오늘 번 돈도 그대로", pg.evaluate("document.querySelector('#earned').textContent.trim()") == "₩20,640",
          pg.evaluate("document.querySelector('#earned').textContent.trim()"))
    ctx.close()

    # ── 14) 예전 저장(포모도로 칸 없음) → 기본값 ──
    old = base_state()
    for k in ["timerType", "pomoFocusMin", "pomoBreakMin", "pomoSound", "pomoAuto"]:
        old["settings"].pop(k, None)
    old.pop("pomo", None)
    ctx, pg = open_state(old)
    check("16a 예전 저장은 스톱워치로 열린다", pg.evaluate(
        "!document.querySelector('#clock').hidden && document.querySelector('#pclock').hidden"))
    pg.click("#pomoChip") if False else None
    pg.click("#timerSeg [data-timer-type='pomodoro']")
    pg.wait_for_timeout(300)
    check("16b 예전 저장에서도 포모도로 기본 25/5", pg.evaluate(
        "document.querySelector('#pomoChipTxt').textContent") == "25/5",
        pg.evaluate("document.querySelector('#pomoChipTxt').textContent"))
    ctx.close()

    # ── 15) 이상한 포모도로 값이 저장돼 있어도 안 깨진다 ──
    bad = base_state(timer_type="pomodoro")
    bad["pomo"] = {"day": "nope", "phase": "??", "left": "abc", "sets": -9, "at": "x"}
    ctx, pg = open_state(bad)
    check("17a 이상한 값 → 집중 25:00 으로 정리", pg.evaluate(
        "[document.querySelector('#pMin').textContent, document.querySelector('#pSec').textContent]") == ["25", "00"],
        pg.evaluate("document.querySelector('#pclock').innerText"))
    check("17b 세트 수는 0", pg.evaluate("document.querySelector('#lapBadge').textContent").strip() == "")
    pg.click("#playBtn")
    pg.clock.run_for(2000)
    pg.wait_for_timeout(200)
    check("17c 이상한 값이어도 시작·적립이 된다", pg.evaluate(
        "document.querySelector('#playIco').textContent") == "❚❚")
    ctx.close()

    # ── 16) 아침 7시를 넘기면 포모도로도 새 공부일로 ──
    ctx = browser.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                              locale="ko-KR", timezone_id="Asia/Seoul", service_workers="block")
    early = base_state(pomo={"day": "2026-12-06", "phase": "break", "left": 300, "sets": 2, "at": 5},
                       timer_type="pomodoro", focus=1, brk=10)
    early["terms"]["t1"]["days"] = {"2026-12-06": {"seconds": 7200, "earned": 20640, "memo": "", "events": [],
                                                   "firstStart": "09:00", "subjects": {}, "sessions": []}}
    early["terms"]["t1"]["total"] = {"seconds": 7200, "earned": 20640}
    ctx.add_init_script("try{localStorage.setItem('studymate.v1', %s);}catch(e){}" % json.dumps(json.dumps(early)))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.clock.install(time="2026-12-07T06:59:50")
    pg.goto(url, wait_until="load")
    pg.wait_for_timeout(1000)
    check("18a 새벽에는 아직 전날 공부일", pg.evaluate("document.querySelector('#calTitle').textContent").strip() == "2026. 12")
    pg.click("#playBtn")
    pg.clock.run_for(15000)
    pg.wait_for_timeout(300)
    check("18b 7시를 넘기면 새 공부일 — 세트 수 0 · 집중부터", pg.evaluate(
        "[document.querySelector('#pomoBadge').textContent, document.querySelector('#lapBadge').textContent]") == ["🍅 집중", ""],
        pg.evaluate("[document.querySelector('#pomoBadge').textContent, document.querySelector('#lapBadge').textContent, document.querySelector('#pclock').innerText]"))
    ctx.close()

    check("15 콘솔 오류 0건", len(errors) == 0, errors[-5:])
    return ok


if __name__ == "__main__":
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        good = main(b)
        b.close()
    print("\n" + ("ALL PASS" if good else "SOME FAILED"))
    sys.exit(0 if good else 1)
