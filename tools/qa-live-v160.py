#!/usr/bin/env python3
"""공부메이트 v1.6.0 라이브 검수 — 배포된 GitHub Pages 에서 포모도로가 실제로 도는지

   · 라이브 버전 1.6.0 · 시계 위 스톱워치|포모도로 전환
   · 집중 구간만 번 돈이 늘고 휴식 구간은 그대로
   · 6개 모드에서 전환 동작 · 콘솔 오류 0건

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-live-v160.py [출력폴더]
"""
import json
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
FIXED = "2026-12-07T14:10:00"
TODAY = "2026-12-07"

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def state(pomo, timer_type="pomodoro", focus=25, brk=5):
    return {
        "version": 2, "updatedAt": int(time.time() * 1000),
        "settings": {"wage": 10320, "goalHours": 3, "theme": "light", "character": "doodleDog",
                     "badge": "오늘도 화이팅", "accent": "sage", "dayStart": 7, "mode": "general",
                     "modeChosen": True, "accentPreset": True, "fontPreset": "default",
                     "timerType": timer_type, "pomoFocusMin": focus, "pomoBreakMin": brk,
                     "pomoSound": False, "pomoAuto": True},
        "terms": {"t1": {"id": "t1", "name": "2026-2학기", "activeSubject": "all", "created": 1,
                         "total": {"seconds": 7200, "earned": 20640},
                         "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1, "todos": []}],
                         "freeTodos": [],
                         "days": {TODAY: {"seconds": 7200, "earned": 20640, "memo": "", "events": [],
                                          "firstStart": "09:00", "subjects": {}, "sessions": []}}}},
        "activeTerm": "t1", "memos": [], "goals": [],
        "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""},
        "pomo": pomo,
    }


def main(browser):
    stamp = int(time.time())

    def open_state(st, width=400, height=740):
        ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                  locale="ko-KR", timezone_id="Asia/Seoul", service_workers="block")
        ctx.add_init_script(
            "try{localStorage.setItem('studymate.v1', %s);}catch(e){}" % json.dumps(json.dumps(st)))
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
        pg.on("dialog", lambda d: d.accept())
        pg.clock.install(time=FIXED)
        pg.goto(f"{URL}?v={stamp}", wait_until="load")
        pg.wait_for_timeout(1800)
        if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(300)
        return ctx, pg

    ctx, pg = open_state(state({"day": TODAY, "phase": "focus", "left": 600, "sets": 0, "at": 5}))
    check("L1 라이브 버전 1.6.0", pg.evaluate("document.documentElement.dataset.appVersion") == "1.6.0",
          pg.evaluate("document.documentElement.dataset.appVersion"))
    check("L2 시계 위 전환 · 포모도로 시계 10:00", pg.evaluate(
        "document.querySelector('#timerSeg') !== null && document.querySelector('#pMin').textContent === '10'"),
        pg.evaluate("document.querySelector('#pclock').innerText"))
    pg.screenshot(path=str(OUT / "v160-live-1-home.png"))
    earned0 = pg.evaluate("document.querySelector('#earned').textContent.trim()")
    pg.click("#playBtn")
    pg.clock.run_for(5000)
    pg.wait_for_timeout(300)
    earned1 = pg.evaluate("document.querySelector('#earned').textContent.trim()")
    check("L3 집중 구간은 번 돈이 늘어난다", earned1 != earned0, f"{earned0} → {earned1}")
    check("L4 남은 시간이 줄어든다", pg.evaluate("document.querySelector('#pSec').textContent") != "00",
          pg.evaluate("document.querySelector('#pclock').innerText"))
    ctx.close()

    # 3초 남은 집중 → 휴식, 휴식 동안은 그대로
    ctx, pg = open_state(state({"day": TODAY, "phase": "focus", "left": 3, "sets": 0, "at": 5}, focus=1, brk=10))
    pg.click("#playBtn")
    pg.clock.run_for(4000)
    pg.wait_for_timeout(300)
    check("L5 집중이 끝나면 휴식", pg.evaluate("document.querySelector('#pomoBadge').textContent.includes('휴식')"),
          pg.evaluate("document.querySelector('#pomoBadge').textContent"))
    check("L6 세트 1", pg.evaluate("document.querySelector('#lapBadge').textContent").strip() == "🍅 1세트")
    e0 = pg.evaluate("document.querySelector('#earned').textContent.trim()")
    pg.clock.run_for(6000)
    pg.wait_for_timeout(300)
    check("L7 휴식 구간은 번 돈이 그대로", pg.evaluate("document.querySelector('#earned').textContent.trim()") == e0,
          f"{e0} → " + pg.evaluate("document.querySelector('#earned').textContent.trim()"))
    pg.screenshot(path=str(OUT / "v160-live-2-break.png"))
    ctx.close()

    # 6개 모드
    ctx, pg = open_state(state({"day": TODAY, "phase": "focus", "left": 1500, "sets": 0, "at": 5},
                               timer_type="stopwatch"))
    bad = []
    for m in ["general", "college", "high", "job", "exam", "worker"]:
        pg.click("#modeChip")
        pg.wait_for_timeout(350)
        pg.click(f"#modeList [data-mode='{m}']")
        pg.wait_for_timeout(450)
        if not pg.evaluate("(() => { const b = document.querySelector('#timerSeg').getBoundingClientRect();"
                           " return b.width > 40 && b.top >= 0; })()"):
            bad.append(m + ":토글안보임")
        pg.click("#timerSeg [data-timer-type='pomodoro']")
        pg.wait_for_timeout(300)
        if pg.evaluate("document.querySelector('#pclock').hidden") or pg.evaluate("document.querySelector('#pomoBadge').offsetParent === null"):
            bad.append(m + ":포모도로안뜸")
        pg.click("#timerSeg [data-timer-type='stopwatch']")
        pg.wait_for_timeout(200)
    check("L8 6개 모드 모두 전환 동작", not bad, bad)
    pg.screenshot(path=str(OUT / "v160-live-3-modes.png"))
    ctx.close()

    check("L9 콘솔 오류 0건", len(errors) == 0, errors[-5:])
    return ok


if __name__ == "__main__":
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        good = main(b)
        b.close()
    print("\n" + ("ALL PASS" if good else "SOME FAILED"))
    sys.exit(0 if good else 1)
