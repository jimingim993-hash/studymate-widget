#!/usr/bin/env python3
"""공부메이트 v1.6.4 라이브 검수 — 배포된 GitHub Pages 에서
   · data-app-version=1.6.4 · 서비스워커 캐시 studymate-v52
   · 캘린더 `월 | 년` 토글 → 연간 뷰(1~12월 막대그래프 · 요약 · 날짜별 내역)
   · `시간 | 금액` 지표 전환 · 막대 클릭(3월) · 연도 이동(>` 2027 빈 해) · 연간 PDF(보고 있는 해)
   · v1.6.3 그대로 — #totalLine `12월 누적 ₩36,120` · 설정 올해/작년 버튼
   · 콘솔 오류 0건 · 스크린샷

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-live-v164.py [출력폴더]
"""
import json
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads/studymate-v164-live")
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


def scroll_to(pg, sel, pad=6):
    pg.evaluate("""([sel, pad]) => {
      const p = document.querySelector('#panel-cal');
      const el = document.querySelector(sel);
      const d = el.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop - pad;
      p.scrollTop = Math.max(0, d);
    }""", [sel, pad])
    pg.wait_for_timeout(200)


def snap(pg):
    return pg.evaluate("""() => {
      const q = s => document.querySelector(s);
      const qa = s => [...document.querySelectorAll(s)];
      return {
        hiddenMonth: q('#calMonthView').hidden, hiddenYear: q('#calYearView').hidden,
        title: q('#yrTitle').textContent.trim(), sub: q('#yrSub').textContent.trim(),
        sums: [q('#yrSumTime').textContent.trim(), q('#yrSumMoney').textContent.trim(), q('#yrSumDays').textContent.trim()],
        metricOn: qa('#yrMetricSeg button').filter(b => b.classList.contains('on')).map(b => b.dataset.yrMetric),
        ticks: qa('.yr-yaxis span').map(s => s.textContent.trim()),
        heights: qa('.yr-col .yr-fill').map(i => i.style.height),
        sel: qa('.yr-col.yr-on').map(c => c.dataset.yrMonth),
        labels: qa('.yr-col').map(c => c.getAttribute('aria-label')),
        head: q('#yrMonthHead').textContent.trim(),
        days: qa('#yrDayList .yr-day').map(b => b.innerText.replace(/\\s+/g, ' ').trim()),
        emptyHidden: q('#yrEmpty').hidden,
        viewOn: qa('#calViewSeg button').filter(b => b.classList.contains('on')).map(b => b.dataset.calView),
      };
    }""")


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
    check("1a 라이브 data-app-version=1.6.4", ver == "1.6.4", ver)
    sw_txt = pg.evaluate("() => fetch('sw.js', {cache:'no-store'}).then(r => r.text())")
    check("1b 라이브 서비스워커 캐시 studymate-v52", "const CACHE = 'studymate-v52';" in sw_txt)
    js_ver = pg.evaluate("window.STUDYMATE_VERSION || ''")
    check("1c 앱 버전 1.6.4 (STUDYMATE_VERSION)", js_ver == "1.6.4", js_ver)
    tl = pg.evaluate("document.querySelector('#totalLine').textContent.trim()")
    check("1d v1.6.3 그대로 — #totalLine '12월 누적 ₩36,120'", tl == "12월 누적 ₩36,120", tl)
    check("1e 기본 캘린더 — `월` 뷰(월간 달력 · `년` 뷰 숨김)",
          pg.evaluate("document.querySelector('#calMonthView').hidden") is False
          and pg.evaluate("document.querySelector('#calYearView').hidden") is True)
    pg.screenshot(path=str(OUT / "live-1-cal-month.png"))

    # ── 연간 뷰 ──
    pg.click("#calViewSeg [data-cal-view='year']")
    pg.wait_for_timeout(500)
    y = snap(pg)
    check("2a 라이브 `년` 전환 — 연간 뷰 보임 · 월간 숨김",
          y["hiddenMonth"] is True and y["hiddenYear"] is False and y["viewOn"] == ["year"], y["viewOn"])
    check("2b 2026년 · 요약 10시간 0분 · ₩103,200 · 7일",
          y["title"] == "2026년" and y["sums"] == ["10시간 0분", "₩103,200", "7일"], (y["title"], y["sums"]))
    check("2c 기본 지표 시간 · 선택 달 12월 · 눈금 0분·1시간·2시간·3시간·4시간",
          y["metricOn"] == ["time"] and y["sel"] == ["12"] and y["ticks"] == ["0분", "1시간", "2시간", "3시간", "4시간"],
          (y["metricOn"], y["sel"], y["ticks"]))
    check("2d 막대 높이 — 1월 25% · 3월 100% · 6월 37.5% · 12월 87.5%",
          y["heights"] == ["25%", "0%", "100%", "0%", "0%", "37.5%", "0%", "0%", "0%", "0%", "0%", "87.5%"], y["heights"])
    check("2e 월 헤더 `12월 · 3시간 30분 · ₩36,120 · 3일` · 날짜별 3줄",
          y["head"] == "12월 · 3시간 30분 · ₩36,120 · 3일"
          and y["days"] == ["12-01 (화) 1시간 0분 ₩10,320", "12-05 (토) 30분 ₩5,160", "12-28 (월) 2시간 0분 ₩20,640"], y["days"])
    check("2f 막대 aria-label/title 형식", y["labels"][2] == "3월: 4시간 0분 · ₩41,280" and y["labels"][11] == "12월: 3시간 30분 · ₩36,120")
    check("2g 라이브 연간 뷰 겹침·가로 넘침 없음", pg.evaluate("""() => {
        const p = document.querySelector('#panel-cal');
        return document.documentElement.scrollWidth <= innerWidth + 0.5 && p.scrollWidth <= p.clientWidth + 0.5
          && document.querySelectorAll('.yr-col').length === 12;
    }"""))
    pg.screenshot(path=str(OUT / "live-2-year-top.png"))
    scroll_to(pg, "#yrChart")
    pg.screenshot(path=str(OUT / "live-3-year-chart-time.png"))

    # ── 금액 전환 ──
    pg.click("#yrMetricSeg [data-yr-metric='money']")
    pg.wait_for_timeout(400)
    ym = snap(pg)
    check("3a `금액` 전환 — 눈금 ₩0·₩2만·₩4만·₩6만 · 막대 높이 변경",
          ym["metricOn"] == ["money"] and ym["ticks"] == ["₩0", "₩2만", "₩4만", "₩6만"]
          and ym["heights"] == ["17.2%", "0%", "68.8%", "0%", "0%", "25.8%", "0%", "0%", "0%", "0%", "0%", "60.2%"], ym["heights"])
    pg.screenshot(path=str(OUT / "live-4-year-chart-money.png"))
    pg.click("#yrMetricSeg [data-yr-metric='time']")
    pg.wait_for_timeout(350)
    yt = snap(pg)
    check("3a2 `시간` 으로 되돌리기 — 눈금·막대 시간 기준 복귀",
          yt["metricOn"] == ["time"] and yt["ticks"] == ["0분", "1시간", "2시간", "3시간", "4시간"] and yt["heights"] == y["heights"],
          yt["ticks"])

    # ── 막대 클릭 (3월) ──
    pg.click("#yrChart [data-yr-month='3']")
    pg.wait_for_timeout(400)
    y3 = snap(pg)
    check("3b 3월 막대 클릭 — 헤더 `3월 · 4시간 0분 · ₩41,280 · 2일` · 날짜별 03-02/03-03",
          y3["sel"] == ["3"] and y3["head"] == "3월 · 4시간 0분 · ₩41,280 · 2일"
          and y3["days"] == ["03-02 (월) 3시간 0분 ₩30,960", "03-03 (화) 1시간 0분 ₩10,320"], (y3["sel"], y3["head"]))
    pg.screenshot(path=str(OUT / "live-5-year-march.png"))

    # ── 연도 이동 ──
    pg.click("#yrNext")
    pg.wait_for_timeout(350)
    y27 = snap(pg)
    check("3c `>` → 2027년 빈 해 (0분·₩0·0일 · 안내 문구)",
          y27["title"] == "2027년" and y27["sums"] == ["0분", "₩0", "0일"] and y27["sel"] == ["1"]
          and y27["emptyHidden"] is False, (y27["title"], y27["sums"], y27["sel"]))
    # 2026 년 → 연간 PDF (보고 있는 해)
    pg.click("#yrPrev")
    pg.wait_for_timeout(350)
    pg.evaluate("""() => {
        window.__blob = null;
        const orig = URL.createObjectURL;
        URL.createObjectURL = (b) => { window.__blob = b; return orig(b); };
        window.open = () => ({});
    }""")
    pg.click("#yrPdfBtn")
    pg.wait_for_timeout(1500)
    html = pg.evaluate("window.__blob ? window.__blob.text() : ''")
    check("3d `연간 리포트 PDF` — 보고 있는 2026년 리포트 (10시간 0분 · ₩103,200 · 12-28)",
          "2026년 연간 공부 리포트" in html and "2026.01.01 ~ 2026.12.31" in html
          and "가장 많이 공부한 달 3월 (4시간 0분 · ₩41,280)" in html and "12-28 <i>(월)</i>" in html, len(html))
    pg.click("#yrPrev")
    pg.wait_for_timeout(350)
    y25 = snap(pg)
    check("3e `<` → 2025년 — 요약 1시간 0분 · ₩10,320 · 1일 · 12-30 (화) · 눈금 0분·30분·60분",
          y25["title"] == "2025년" and y25["sums"] == ["1시간 0분", "₩10,320", "1일"] and y25["sel"] == ["12"]
          and y25["days"] == ["12-30 (화) 1시간 0분 ₩10,320"] and y25["ticks"] == ["0분", "30분", "60분"],
          (y25["sums"], y25["ticks"]))
    scroll_to(pg, "#yrChart")
    pg.screenshot(path=str(OUT / "live-6-year-2025.png"))

    # ── v1.6.3 그대로 — 설정 올해/작년 ──
    pg.click("#menu [data-nav='settings']")
    pg.wait_for_timeout(600)
    pg.evaluate("""() => {
        const sec = document.querySelector("#sheet-settings .set-fold[data-fold-sec='record']");
        const body = sec && sec.querySelector('.set-fold-body');
        if (body && body.hidden) sec.querySelector('.set-fold-head').click();
    }""")
    pg.wait_for_timeout(400)
    btns = pg.evaluate("""[...document.querySelectorAll("#sheet-settings [data-report]")].map(b => b.dataset.report + ':' + b.textContent.trim())""")
    check("4a 설정 공부 리포트 버튼 6개 — 올해/작년 그대로",
          btns == ["week:이번 주", "lastweek:지난 주", "month:이번 달", "lastmonth:지난 달", "year:올해", "lastyear:작년"], btns)
    pg.screenshot(path=str(OUT / "live-7-settings-report-buttons.png"))
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(300)

    # ── 월 뷰 복귀 ──
    pg.click("#calViewSeg [data-cal-view='month']")
    pg.wait_for_timeout(400)
    back = pg.evaluate("""() => ({ hm: document.querySelector('#calMonthView').hidden, hy: document.querySelector('#calYearView').hidden,
      t: document.querySelector('#calTitle').textContent.trim(), cells: document.querySelectorAll('#calGrid .cell[data-date]').length })""")
    check("4b `월` 로 되돌리면 기존 월간 달력 그대로 (2026. 12 · 날짜 칸)",
          back["hm"] is False and back["hy"] is True and back["t"] == "2026. 12" and back["cells"] >= 28, back)
    pg.screenshot(path=str(OUT / "live-8-back-to-month.png"))

    ctx.close()
    check("5 콘솔 에러 0건", len(errors) == 0, errors[:5])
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
