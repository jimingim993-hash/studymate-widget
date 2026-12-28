#!/usr/bin/env python3
"""공부메이트 v1.6.3 라이브 검수 — 배포된 GitHub Pages 에서
   · data-app-version=1.6.3 · 캐시 studymate-v51
   · #totalLine '12월 누적 ₩36,120' (이번 달만)
   · 설정 → 기록 · 부가 기능에 올해/작년 버튼
   · 올해 연간 리포트: 1~12월 월별 요약 + 날짜별 내역 (2016... 이 아닌 시드 연도 자료)
   · 콘솔 오류 0건 · 스크린샷

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-live-v163.py [출력폴더]
"""
import json
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads/studymate-v163-live")
OUT.mkdir(parents=True, exist_ok=True)
FIXED = "2026-12-28T21:40:00"
WAGE = 10320

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def day_rec(seconds, earned):
    return {"seconds": seconds, "earned": earned, "memo": "", "events": [], "firstStart": "09:00",
            "subjects": {"s1": {"name": "청소년문제론", "seconds": seconds, "earned": earned}}, "sessions": []}


STATE = {
    "version": 2, "updatedAt": int(time.time() * 1000),
    "settings": {"wage": WAGE, "goalHours": 3, "theme": "light", "character": "doodleDog",
                 "badge": "오늘도 화이팅", "accent": "sage", "dayStart": 7, "mode": "general",
                 "modeChosen": True, "accentPreset": True, "fontPreset": "default",
                 "ddays": {"general": {"name": "기말", "date": "2027-01-15"}},
                 "timerType": "stopwatch", "pomoFocusMin": 25, "pomoBreakMin": 5,
                 "pomoSound": False, "pomoAuto": True},
    "terms": {
        "t1": {"id": "t1", "name": "2026-1학기", "activeSubject": "all", "created": 1, "renamedAt": 0,
               "total": {"seconds": 27000, "earned": 77400},
               "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1, "todos": []}],
               "freeTodos": [],
               "days": {"2025-12-30": day_rec(3600, 10320), "2026-01-15": day_rec(3600, 10320),
                        "2026-03-02": day_rec(10800, 30960), "2026-03-03": day_rec(3600, 10320),
                        "2026-06-10": day_rec(5400, 15480)}},
        "t2": {"id": "t2", "name": "2026-겨울학기", "activeSubject": "all", "created": 2, "renamedAt": 0,
               "total": {"seconds": 12600, "earned": 36120},
               "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1, "todos": []}],
               "freeTodos": [],
               "days": {"2026-12-01": day_rec(3600, 10320), "2026-12-05": day_rec(1800, 5160),
                        "2026-12-28": day_rec(7200, 20640)}},
    },
    "activeTerm": "t2", "memos": [], "goals": [],
    "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""},
    "pomo": {"day": "2026-12-28", "phase": "focus", "left": 1500, "sets": 0, "at": 1},
    "alerts": [], "alertsDel": {},
}


def main(browser):
    ctx = browser.new_context(viewport={"width": 400, "height": 900}, device_scale_factor=2,
                              locale="ko-KR", timezone_id="Asia/Seoul", service_workers="block")
    ctx.add_init_script(
        "try{localStorage.setItem('studymate.v1', %s);}catch(e){}" % json.dumps(json.dumps(STATE)))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())
    pg.clock.install(time=FIXED)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(2500)
    if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(300)

    ver = pg.evaluate("document.documentElement.getAttribute('data-app-version')")
    check("1a 라이브 data-app-version=1.6.3", ver == "1.6.3", ver)
    tl = pg.evaluate("document.querySelector('#totalLine').textContent.trim()")
    check("1b #totalLine '12월 누적 ₩36,120'", tl == "12월 누적 ₩36,120", tl)
    pg.screenshot(path=str(OUT / "live-1-main-dec.png"))

    pg.click("#menu [data-nav='settings']")
    pg.wait_for_timeout(600)
    pg.evaluate("""() => {
        const sec = document.querySelector("#sheet-settings .set-fold[data-fold-sec='record']");
        const body = sec && sec.querySelector('.set-fold-body');
        if (body && body.hidden) sec.querySelector('.set-fold-head').click();
    }""")
    pg.wait_for_timeout(400)
    btns = pg.evaluate("""[...document.querySelectorAll("#sheet-settings [data-report]")].map(b => b.dataset.report + ':' + b.textContent.trim())""")
    check("1c 올해/작년 버튼 노출", "year:올해" in btns and "lastyear:작년" in btns, btns)
    pg.screenshot(path=str(OUT / "live-2-report-buttons.png"))

    # 올해 리포트
    pg.evaluate("""() => {
        window.__blob = null;
        const orig = URL.createObjectURL;
        URL.createObjectURL = (b) => { window.__blob = b; return orig(b); };
        window.open = () => ({});
    }""")
    pg.click("[data-report='year']")
    pg.wait_for_timeout(2000)
    html = pg.evaluate("window.__blob ? window.__blob.text() : ''")
    (OUT / "live-year-2026.html").write_text(html, encoding="utf-8")
    check("1d 라이브 올해 리포트(2026) 생성 · 기간 · 연간 합계 문구",
          "2026년 연간 공부 리포트" in html and "2026.01.01 ~ 2026.12.31" in html
          and "가장 많이 공부한 달 3월 (4시간 0분 · ₩41,280)" in html and "12-28 <i>(월)</i>" in html)
    rp = ctx.new_page()
    rp.on("pageerror", lambda e: errors.append("report pageerror: " + str(e)))
    rp.on("console", lambda m: errors.append("report console: " + m.text) if m.type == "error" else None)
    rp.set_viewport_size({"width": 1200, "height": 900})
    rp.set_content(html, wait_until="load")
    rp.wait_for_timeout(500)
    rows = rp.evaluate("""[...document.querySelectorAll('.yr .yr-row')].map(r => [...r.children].map(c => c.textContent.trim()))""")
    check("1e 라이브 리포트 월별 행·연간 합계", len(rows) == 14 and rows[3][:4] == ["3월 ★", "4시간 0분", "₩41,280", "2일"]
          and rows[12][:4] == ["12월", "3시간 30분", "₩36,120", "3일"]
          and rows[13][:4] == ["연간 합계", "10시간 0분", "₩103,200", "7일"], rows[13][:4])
    days = rp.evaluate("[...document.querySelectorAll('.yr-d')].map(x => x.innerText.replace(/\\s+/g, ' ').trim())")
    check("1f 라이브 날짜별 내역 7줄 · 12-28 (월) 2시간 ₩20,640",
          len(days) == 7 and days[-1] == "12-28 (월) 2시간 0분 ₩20,640", days[-1] if days else "")
    rp.emulate_media(media="screen")
    rp.screenshot(path=str(OUT / "live-3-year-report.png"), full_page=True)
    rp.close()
    ctx.close()

    check("2 콘솔 에러 0건", len(errors) == 0, errors[:5])
    print("\n" + ("ALL PASS" if ok and not errors else "SOME FAILED"))
    return 0 if ok and not errors else 1


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        try:
            rc = main(b)
        finally:
            b.close()
    sys.exit(rc)
