#!/usr/bin/env python3
"""공부메이트 v1.5.4 검수 — 달력 아래 플래너에서 그날 공부기록 지우기 · 시간 조정 · 과목 변경
   (오늘 시간·번 돈·과목별 합계·플래너·달력·주간 PDF 리포트·새로고침 뒤 유지·콘솔 오류 0건)

실제 Chromium(Playwright)으로 로컬 app/ 를 열어 확인하고 스크린샷을 남긴다.
실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-v154-local.py [출력폴더]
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
PORT = 8796
FIXED = "2026-12-07T14:10:00"          # 월요일 오후 — 이번 주 = 12/07(월)~12/13(일)
WAGE = 10320

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def day_ms(key, h):
    """그 공부일의 h 시(0~24) 를 로컬 ms 로 — 파이썬은 KST 로 계산한다."""
    t = time.strptime(key + " 00:00:00", "%Y-%m-%d %H:%M:%S")
    return int(time.mktime(t)) * 1000 + int(h * 3600000)


def rec(key, h1, h2, sid, name, rid):
    return {"s": day_ms(key, h1), "e": day_ms(key, h2), "sec": int((h2 - h1) * 3600),
            "sid": sid, "n": name, "rid": rid, "at": 0}


def base_state():
    today = "2026-12-07"
    old = "2026-12-05"
    return {
        "version": 2, "updatedAt": int(time.time() * 1000),
        "settings": {"wage": WAGE, "goalHours": 3, "ddayName": "기말", "ddayDate": "2026-12-18",
                     "theme": "light", "character": "doodleDog", "badge": "오늘도 화이팅",
                     "accent": "sage", "dayStart": 7, "mode": "general", "modeChosen": True,
                     "accentPreset": True, "fontPreset": "default"},
        "terms": {"t1": {
            "id": "t1", "name": "2026-2학기", "activeSubject": "all", "created": 1, "renamedAt": 0,
            "total": {"seconds": 10800, "earned": 30960},
            "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1, "todos": []},
                         {"id": "s2", "name": "수어", "created": 1, "todos": []}],
            "freeTodos": [],
            "days": {
                today: {"seconds": 7200, "earned": 20640, "memo": "", "events": [], "firstStart": "09:00",
                        "subjects": {"s1": {"name": "청소년문제론", "seconds": 3600, "earned": 10320},
                                     "s2": {"name": "수어", "seconds": 3600, "earned": 10320}},
                        "sessions": [rec(today, 9, 10, "s1", "청소년문제론", "rA"),
                                     rec(today, 11, 12, "s2", "수어", "rB")]},
                old: {"seconds": 3600, "earned": 10320, "memo": "", "events": [], "firstStart": "13:00",
                      "subjects": {"s2": {"name": "수어", "seconds": 3600, "earned": 10320}},
                      "sessions": [rec(old, 13, 14, "s2", "수어", "rC")]},
            }
        }},
        "activeTerm": "t1", "memos": [], "goals": [],
        "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""}
    }


def static_checks():
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    app_js = (APP / "app.js").read_text(encoding="utf-8")
    html = (APP / "index.html").read_text(encoding="utf-8")
    css = (APP / "styles.css").read_text(encoding="utf-8")
    check("1a 버전 1.5.4 (package/app.js/index.html)",
          pkg["version"] == "1.5.4" and "const APP_VERSION = '1.5.4';" in app_js
          and 'data-app-version="1.5.4"' in html)
    check("1b 기록 고치기 함수(editSession·shiftDayTotals·parseDayTime)",
          "function editSession(" in app_js and "function shiftDayTotals(" in app_js
          and "function parseDayTime(" in app_js)
    check("1c 지운 기록 기억(SESSION_TOMB_MS·deleted.recs)",
          "SESSION_TOMB_MS" in app_js and "deleted.recs" in app_js)
    check("1d 고친 날 합계 표시(aggAt)", "aggAt" in app_js)
    check("1e 기록 줄·고치기 상자 스타일", ".ses-row{" in css and ".ses-edit{" in css and ".ses-del{" in css)


def main(browser=None):
    static_checks()

    handler = lambda *a, **k: SimpleHTTPRequestHandler(*a, directory=str(APP), **k)
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{PORT}/index.html"

    def open_state(st, width=400, height=900, touch=False):
        ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                  locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch,
                                  is_mobile=touch, service_workers="block")
        # 처음 한 번만 씨앗 자료를 넣는다 — 새로고침하면 편집한 그대로 남아 있어야 하므로
        ctx.add_init_script(
            "try{if(!localStorage.getItem('__seeded')){"
            "localStorage.setItem('studymate.v1', %s);"
            "localStorage.setItem('__seeded','1');}}catch(e){}" % json.dumps(json.dumps(st)))
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
        pg.on("dialog", lambda d: d.accept())
        pg.clock.install(time=FIXED)
        pg.goto(url, wait_until="load")
        pg.wait_for_timeout(1400)
        if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(300)
        return ctx, pg

    st = base_state()
    ctx, pg = open_state(st)
    store = lambda: pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1'))")
    hero_time = lambda: pg.evaluate("document.querySelector('#clock').innerText.replace(/\\s+/g, ' ').trim()")
    hero_money = lambda: pg.evaluate("document.querySelector('#earned').textContent.trim()")
    dd_stat = lambda: pg.evaluate("document.querySelector('#ddStat').textContent.trim()")
    dd_subj = lambda: pg.evaluate("document.querySelector('#ddSubj').innerText.replace(/\\n/g, ' ').trim()")
    rows = lambda: pg.evaluate("[...document.querySelectorAll('.ses-row')].map(b => b.innerText.replace(/\\s+/g, ' ').trim())")

    # ── 2) 달력에서 오늘을 누르면 그날 기록이 플래너 아래에 줄로 보인다 ──
    pg.click("[data-date='2026-12-07']")
    pg.wait_for_timeout(400)
    r = rows()
    check("2a 오늘 기록 두 줄 (09:00~10:00 · 11:00~12:00)", len(r) == 2, r)
    check("2b 줄에 시간·과목·공부시간이 함께 나온다",
          "09:00~10:00" in r[0] and "청소년문제론" in r[0] and "1시간 0분" in r[0], r)
    check("2c 오늘 합계 2시간 · ₩20,640", "2시간 0분" in dd_stat() and "20,640" in dd_stat(), dd_stat())
    check("2d 과목별 칩 두 개", "청소년문제론" in dd_subj() and "수어" in dd_subj(), dd_subj())
    pg.screenshot(path=str(OUT / "v154-1-day-records.png"))

    # ── 3) 시간 조정 — 수어 11:00~12:00 을 11:00~13:00 으로 (2시간) ──
    pg.click("[data-ses-open='rB']")
    pg.wait_for_timeout(250)
    check("3a 줄을 누르면 고치기 상자가 열린다",
          pg.evaluate("!!document.querySelector('[data-ses-edit=\\'rB\\']')"))
    check("3b 시작·끝·과목이 지금 값으로 채워진다",
          pg.evaluate("document.querySelector('[data-se=\\'s\\']').value") == "11:00"
          and pg.evaluate("document.querySelector('[data-se=\\'e\\']').value") == "12:00"
          and pg.evaluate("document.querySelector('[data-se=\\'sid\\']').value") == "s2")
    pg.fill("[data-se='e']", "13:00")
    pg.wait_for_timeout(200)
    check("3c 고치는 동안 예상 시간·번 돈이 보인다",
          "2시간 0분" in pg.evaluate("document.querySelector('[data-se-dur]').textContent"),
          pg.evaluate("document.querySelector('[data-se-dur]').textContent"))
    pg.screenshot(path=str(OUT / "v154-2-editor.png"))
    pg.click("[data-ses-save]")
    pg.wait_for_timeout(600)
    check("3d 저장하면 오늘 합계 3시간 · ₩30,960", "3시간 0분" in dd_stat() and "30,960" in dd_stat(), dd_stat())
    check("3e 히어로도 목표(3시간)를 다 채우고 " + "100%",
          pg.evaluate("document.querySelector('#leftText').textContent.trim()") == "목표 달성"
          and pg.evaluate("document.querySelector('#earnedPct').textContent.trim()") == "100%",
          pg.evaluate("[document.querySelector('#leftText').textContent, document.querySelector('#earnedPct').textContent]"))
    check("3f 히어로 오늘 번 돈 ₩30,960", "30,960" in hero_money(), hero_money())
    check("3g 저장된 기록이 11:00~13:00 (7200초)",
          any(x["rid"] == "rB" and x["sec"] == 7200 and abs(x["e"] - x["s"] - 7200000) < 1000
              for x in store()["terms"]["t1"]["days"]["2026-12-07"]["sessions"]),
          store()["terms"]["t1"]["days"]["2026-12-07"]["sessions"])
    check("3h 과목별 합계 수어 2시간",
          any("수어" in s and "2시간" in s for s in [dd_subj()]), dd_subj())

    # ── 4) 과목 변경 — 청소년문제론 09:00~10:00 을 수어로 ──
    pg.click("[data-ses-open='rA']")
    pg.wait_for_timeout(250)
    pg.select_option("[data-se='sid']", "s2")
    pg.wait_for_timeout(150)
    pg.click("[data-ses-save]")
    pg.wait_for_timeout(600)
    check("4a 과목을 바꾸면 그날 칩이 수어 하나로", "청소년문제론" not in dd_subj() and "수어" in dd_subj(), dd_subj())
    check("4b 바꾼 과목이 저장된다",
          all(x["sid"] == "s2" for x in store()["terms"]["t1"]["days"]["2026-12-07"]["sessions"]),
          store()["terms"]["t1"]["days"]["2026-12-07"]["sessions"])
    check("4c 시간·번 돈은 그대로 3시간 · ₩30,960", "3시간 0분" in dd_stat() and "30,960" in dd_stat(), dd_stat())
    check("4d 플래너 범례도 수어만", pg.evaluate(
        "[...document.querySelectorAll('#ddSessions .pl-legend .pl-lg')].map(x => x.innerText.trim()).join('|')")
        == "수어 3시간 0분",
        pg.evaluate("[...document.querySelectorAll('#ddSessions .pl-legend .pl-lg')].map(x => x.innerText.trim())"))
    pg.screenshot(path=str(OUT / "v154-3-subject-changed.png"))

    # ── 5) 주간 PDF 리포트에 고친 값이 그대로 들어간다 ──
    pg.evaluate("""() => {
        window.__blob = null;
        const orig = URL.createObjectURL;
        URL.createObjectURL = (b) => { window.__blob = b; return orig(b); };
        window.open = () => ({});
    }""")
    pg.click("#menu [data-nav='settings']")
    pg.wait_for_timeout(500)
    pg.evaluate("""() => {
        const sec = document.querySelector("#sheet-settings .set-fold[data-fold-sec='record']");
        const body = sec && sec.querySelector('.set-fold-body');
        if (body && body.hidden) sec.querySelector('.set-fold-head').click();
    }""")
    pg.wait_for_timeout(300)
    pg.click("[data-report='week']")
    pg.wait_for_timeout(2500)
    report = pg.evaluate("window.__blob ? window.__blob.text() : ''")
    check("5a 주간 리포트가 만들어졌다", bool(report) and "이번 주 공부 리포트" in report, len(report))
    check("5b 리포트 총 공부 시간이 고친 값(3시간)", "총 공부 시간</span><b>3시간 0분</b>" in report.replace("\n", ""),
          [s for s in report.split("<") if "시간" in s][:6])
    check("5c 리포트 번 돈도 고친 값", "30,960" in report)
    check("5d 리포트 과목 범례에 수어 3시간만 (바꾼 과목 반영)",
          "수어 <b>3시간 0분</b>" in report and "청소년문제론" not in report,
          "청소년문제론" in report)
    (OUT / "v154-week-report.html").write_text(report, encoding="utf-8")
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(400)
    # ── 6) 삭제 — 11:00~13:00 수어 기록을 지운다 ──
    pg.click("[data-date='2026-12-07']")
    pg.wait_for_timeout(400)
    before = len(rows())
    pg.click("[data-ses-open='rB']")
    pg.wait_for_timeout(250)
    pg.click("[data-ses-del='rB']")
    pg.wait_for_timeout(600)
    check("6a 삭제하면 그 줄이 사라진다", len(rows()) == before - 1, rows())
    check("6b 오늘 합계 1시간 · ₩10,320", "1시간 0분" in dd_stat() and "10,320" in dd_stat(), dd_stat())
    check("6c 과목별 칩도 1시간", "수어 1시간" in dd_subj(), dd_subj())
    check("6d 지운 기록은 저장소에서도 사라진다",
          not any(x["rid"] == "rB" for x in store()["terms"]["t1"]["days"]["2026-12-07"]["sessions"]),
          store()["terms"]["t1"]["days"]["2026-12-07"]["sessions"])
    check("6e 지웠다는 표시(recs)가 남는다",
          "rB" in store()["terms"]["t1"].get("deleted", {}).get("recs", {}),
          store()["terms"]["t1"].get("deleted"))
    check("6f 학기 누적도 줄었다 (2시간)", store()["terms"]["t1"]["total"]["seconds"] == 7200,
          store()["terms"]["t1"]["total"])
    pg.screenshot(path=str(OUT / "v154-4-deleted.png"))

    # ── 6-2) 월간 PDF 리포트도 고친 값으로 (12/07 1시간 + 12/05 1시간 = 2시간) ──
    pg.evaluate("window.__blob = null")
    pg.click("#menu [data-nav='settings']")
    pg.wait_for_timeout(500)
    pg.evaluate("""() => {
        const sec = document.querySelector("#sheet-settings .set-fold[data-fold-sec='record']");
        const body = sec && sec.querySelector('.set-fold-body');
        if (body && body.hidden) sec.querySelector('.set-fold-head').click();
    }""")
    pg.wait_for_timeout(300)
    pg.click("[data-report='month']")
    pg.wait_for_timeout(2500)
    mreport = pg.evaluate("window.__blob ? window.__blob.text() : ''")
    check("6g 월간 리포트가 만들어졌다", bool(mreport) and "공부 리포트" in mreport, len(mreport))
    check("6h 월간 총 공부 시간이 고친 값(2시간)", "총 공부 시간</span><b>2시간 0분</b>" in mreport.replace("\n", ""),
          [s for s in mreport.split("<") if "시간" in s][:6])
    check("6i 월간 리포트에 지운 기록(3시간)이 안 남는다", "3시간" not in mreport,
          [s for s in mreport.split("<") if "3시간" in s][:4])
    (OUT / "v154-month-report.html").write_text(mreport, encoding="utf-8")
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(400)

    # ── 7) 새로고침해도 그대로 ──
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1200)
    pg.click("[data-date='2026-12-07']")
    pg.wait_for_timeout(400)
    check("7a 새로고침 뒤에도 지운 기록이 안 돌아온다", len(rows()) == 1, rows())
    check("7b 새로고침 뒤에도 1시간 · ₩10,320", "1시간 0분" in dd_stat() and "10,320" in dd_stat(), dd_stat())
    pg.screenshot(path=str(OUT / "v154-5-reloaded.png"))

    # ── 8) 다른 날(지난 토요일) 기록도 같은 방식으로 고쳐진다 ──
    pg.click("[data-date='2026-12-05']")
    pg.wait_for_timeout(400)
    check("8a 지난날 기록도 줄로 보인다", len(rows()) == 1 and "13:00~14:00" in rows()[0], rows())
    pg.click("[data-ses-open='rC']")
    pg.wait_for_timeout(250)
    pg.fill("[data-se='e']", "13:30")
    pg.wait_for_timeout(150)
    pg.click("[data-ses-save]")
    pg.wait_for_timeout(500)
    check("8b 30분으로 줄이면 그날 합계 30분",
          "30분" in pg.evaluate("document.querySelector('#ddStat').textContent"), dd_stat())
    check("8c 달력 칸에도 30분", "30분" in pg.evaluate(
        "document.querySelector('[data-date=\\'2026-12-05\\'] .time').textContent"))

    # ── 9) 잘못된 시간은 저장되지 않는다 ──
    pg.click("[data-ses-open='rC']")
    pg.wait_for_timeout(250)
    pg.fill("[data-se='e']", "12:00")
    pg.wait_for_timeout(150)
    warn = pg.evaluate("document.querySelector('[data-se-dur]').classList.contains('warn')")
    pg.click("[data-ses-save]")
    pg.wait_for_timeout(500)
    check("9a 끝이 시작보다 빠르면 경고를 보여 준다", warn)
    check("9b 그대로 저장되지 않고 30분이 유지된다",
          "30분" in pg.evaluate("document.querySelector('#ddStat').textContent"),
          pg.evaluate("document.querySelector('#ddStat').textContent"))
    ctx.close()

    # ── 10) 폰 화면 — 줄·버튼이 손으로 누를 만한 크기 ──
    ctx2, pg2 = open_state(base_state(), width=390, height=844, touch=True)
    pg2.click("[data-date='2026-12-07']")
    pg2.wait_for_timeout(500)
    box = pg2.evaluate("""(() => {
        const b = document.querySelector('.ses-row').getBoundingClientRect();
        const fsz = getComputedStyle(document.querySelector('.ses-row')).fontSize;
        return { h: b.height, w: b.width, fsz };
    })()""")
    check("10a 폰에서 기록 줄 높이 32px 이상", box["h"] >= 32, box)
    pg2.click("[data-ses-open='rB']")
    pg2.wait_for_timeout(300)
    inp = pg2.evaluate("""(() => {
        const el = document.querySelector('[data-se="e"]');
        const r = el.getBoundingClientRect();
        return { h: r.height, fsz: parseFloat(getComputedStyle(el).fontSize) };
    })()""")
    check("10b 폰에서 시간 입력칸 16px 글자·높이 36px 이상", inp["fsz"] >= 16 and inp["h"] >= 36, inp)
    pg2.screenshot(path=str(OUT / "v154-6-mobile.png"))
    ctx2.close()

    check("11 콘솔 오류 0건", not errors, errors[:5])
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])
        rc = main(browser)
        browser.close()
    sys.exit(rc)
