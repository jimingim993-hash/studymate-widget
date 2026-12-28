#!/usr/bin/env python3
"""공부메이트 v1.6.3 검수 — 월간 누적 금액 리셋 · 연간 리포트(월별 요약 + 날짜별 내역)

   · #totalLine 이 이번 달(공부일 YYYY-MM) 누적만 보여 준다 (12월 누적 ₩36,120 — 전체 누적 ₩113,520 아님)
   · 달이 바뀌면(2027-01-01 07:05) 저절로 '1월 누적 ₩0' 으로 리셋, 12월 기록은 그대로 보존
   · 설정 → 기록 · 부가 기능에 올해/작년 버튼 · 안내 문구
   · 연간 리포트: 1~12월 월별 공부 시간·모인 금액·공부 일수 + 연간 합계 + 가장 많이 한 달 강조
   · 연간 리포트: 월별 → 날짜별(MM-DD (요일)) 공부 시간·금액 내역 (기록 없는 날 제외)
   · 기록 없는 해: '아직 공부 기록이 없어요.'
   · PDF: 기록이 많으면 1페이지 요약 / 2페이지부터 날짜별, 기록이 적으면 1장에 이어서
   · 콘솔 오류 0건

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-v163-local.py [출력폴더]
"""
import json
import pathlib
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright
from pypdf import PdfReader

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads/studymate-v163")
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8803
FIXED = "2026-12-28T21:40:00"          # 월요일 밤 — 공부일 2026-12-28
WAGE = 10320

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def day_rec(seconds, earned, name="청소년문제론", sid="s1"):
    return {"seconds": seconds, "earned": earned, "memo": "", "events": [], "firstStart": "09:00",
            "subjects": {sid: {"name": name, "seconds": seconds, "earned": earned}}, "sessions": []}


# 2026년 기록 (학기 두 개에 나눠 담아 '모든 학기 합산'도 함께 확인)
#   1월: 01-15 1시간 ₩10,320 (1일)
#   3월: 03-02 3시간 ₩30,960 + 03-03 1시간 ₩10,320 = 4시간 ₩41,280 (2일) ← 가장 많이 한 달
#   6월: 06-10 1시간 30분 ₩15,480 (1일)
#   12월: 12-01 1시간 ₩10,320 + 12-05 30분 ₩5,160 + 12-28 2시간 ₩20,640 = 3시간 30분 ₩36,120 (3일)
#   연간 합계: 10시간 0분 · ₩103,200 · 7일
# 2025년: 12-30 1시간 ₩10,320 (작년 리포트용)
T1_DAYS = {
    "2025-12-30": day_rec(3600, 10320),
    "2026-01-15": day_rec(3600, 10320),
    "2026-03-02": day_rec(10800, 30960),
    "2026-03-03": day_rec(3600, 10320),
    "2026-06-10": day_rec(5400, 15480),
}
T2_DAYS = {
    "2026-12-01": day_rec(3600, 10320),
    "2026-12-05": day_rec(1800, 5160),
    "2026-12-28": day_rec(7200, 20640),
}


def base_state():
    return {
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
                   "freeTodos": [], "days": T1_DAYS},
            "t2": {"id": "t2", "name": "2026-겨울학기", "activeSubject": "all", "created": 2, "renamedAt": 0,
                   "total": {"seconds": 12600, "earned": 36120},
                   "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1, "todos": []}],
                   "freeTodos": [], "days": T2_DAYS},
        },
        "activeTerm": "t2", "memos": [], "goals": [],
        "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""},
        "pomo": {"day": "2026-12-28", "phase": "focus", "left": 1500, "sets": 0, "at": 1},
        "alerts": [], "alertsDel": {},
    }


def static_checks():
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    js = (APP / "app.js").read_text(encoding="utf-8")
    html = (APP / "index.html").read_text(encoding="utf-8")
    main_js = (ROOT / "electron" / "main.js").read_text(encoding="utf-8")
    sw = (APP / "sw.js").read_text(encoding="utf-8")
    tml = (ROOT / "tools" / "test-main-load.mjs").read_text(encoding="utf-8")
    check("1a 버전 1.6.3 (package/app.js/index.html/electron/test-main-load)",
          pkg["version"] == "1.6.3" and "const APP_VERSION = '1.6.3';" in js
          and 'data-app-version="1.6.3"' in html and "const APP_VERSION = '1.6.3';" in main_js
          and "const APP_VERSION = '1.6.3';" in tml)
    check("1b 서비스워커 캐시 studymate-v51", "const CACHE = 'studymate-v51';" in sw)
    check("1c monthTotal 헬퍼 · #totalLine 월 누적 표시",
          "function monthTotal(" in js and "월 누적 ${won(monthTotal(ym).earned)}" in js)
    check("1d grandTotal 보존 (목표·누적 평점 등 그대로)", "function grandTotal()" in js and "grandTotal().earned" in js)
    check("1e 올해/작년 버튼 (data-report=year/lastyear)",
          'data-report="year"' in html and 'data-report="lastyear"' in html)
    check("1f 안내 문구에 연간 추가",
          "주간/월간/연간 플래너 PDF" in html and "주간/월간/연간 플래너 PDF" in js and "연간은 1~12월" in html)
    check("1g reportRange 연간 분기 · buildYearlyReportBody",
          "kind === 'year' || kind === 'lastyear'" in js and "function buildYearlyReportBody(" in js)
    check("1h 연간 export 는 축소(fit) 없이 페이지 넘김",
          "if (!R.yearly) {" in js and "R.yearly ? '연간'" in js)


def strip_all(s):
    return " ".join(s.split())


def nospace(s):
    return "".join(s.split())


def main(browser):
    static_checks()

    handler = lambda *a, **k: SimpleHTTPRequestHandler(*a, directory=str(APP), **k)
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{PORT}/index.html"

    def open_state(st, fixed=FIXED, width=400, height=900, seed=True):
        ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                  locale="ko-KR", timezone_id="Asia/Seoul", service_workers="block")
        if seed:
            ctx.add_init_script(
                "try{if(!localStorage.getItem('__seeded')){"
                "localStorage.setItem('studymate.v1', %s);"
                "localStorage.setItem('__seeded','1');}}catch(e){}" % json.dumps(json.dumps(st)))
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
        pg.on("dialog", lambda d: d.accept())
        pg.clock.install(time=fixed)
        pg.goto(url, wait_until="load")
        pg.wait_for_timeout(1400)
        if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(300)
        return ctx, pg

    def capture_report(pg, kind, wait=1800):
        pg.evaluate("""() => {
            window.__blob = null;
            if (!window.__wrapOrig) {
                const orig = URL.createObjectURL;
                URL.createObjectURL = (b) => { window.__blob = b; return orig(b); };
                window.open = () => ({});
                window.__wrapOrig = true;
            }
        }""")
        # 설정 시트 → 기록 · 부가 기능 펼치기 → 버튼 클릭
        pg.click("#menu [data-nav='settings']")
        pg.wait_for_timeout(450)
        pg.evaluate("""() => {
            const sec = document.querySelector("#sheet-settings .set-fold[data-fold-sec='record']");
            const body = sec && sec.querySelector('.set-fold-body');
            if (body && body.hidden) sec.querySelector('.set-fold-head').click();
        }""")
        pg.wait_for_timeout(250)
        pg.click(f"[data-report='{kind}']")
        pg.wait_for_timeout(wait)
        html = pg.evaluate("window.__blob ? window.__blob.text() : ''")
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(250)
        return html

    def report_page(ctx, html, name):
        rp = ctx.new_page()
        rp.on("pageerror", lambda e: errors.append("report pageerror: " + str(e)))
        rp.on("console", lambda m: errors.append("report console: " + m.text) if m.type == "error" else None)
        rp.set_viewport_size({"width": 1200, "height": 900})
        rp.set_content(html, wait_until="load")
        rp.wait_for_timeout(400)
        return rp

    def to_pdf(rp, name):
        pdf_path = OUT / f"{name}.pdf"
        rp.emulate_media(media="print")
        rp.pdf(path=str(pdf_path), format="A4", landscape=True, print_background=True,
               prefer_css_page_size=True)
        rp.emulate_media(media="screen")
        rd = PdfReader(str(pdf_path))
        texts = [strip_all(p.extract_text() or "") for p in rd.pages]
        return pdf_path, texts

    ctx, pg = open_state(base_state())
    store = lambda: pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1'))")

    # ── 2) 메인 화면 — 이번 달 누적 ──
    tl = pg.evaluate("document.querySelector('#totalLine').textContent.trim()")
    check("2a #totalLine 이 '12월 누적 ₩36,120'", tl == "12월 누적 ₩36,120", tl)
    check("2b 전체 누적(₩113,520)이 아니라 이번 달만", "113,520" not in tl, tl)
    pg.screenshot(path=str(OUT / "v163-1-main-dec.png"))

    # ── 3) 설정 → 올해 / 작년 버튼 ──
    pg.click("#menu [data-nav='settings']")
    pg.wait_for_timeout(450)
    pg.evaluate("""() => {
        const sec = document.querySelector("#sheet-settings .set-fold[data-fold-sec='record']");
        const body = sec && sec.querySelector('.set-fold-body');
        if (body && body.hidden) sec.querySelector('.set-fold-head').click();
    }""")
    pg.wait_for_timeout(300)
    btns = pg.evaluate("""[...document.querySelectorAll("#sheet-settings [data-report]")].map(b => b.dataset.report + ':' + b.textContent.trim())""")
    check("3a 리포트 버튼 6개 (주/달/연)", btns == ["week:이번 주", "lastweek:지난 주", "month:이번 달",
                                                "lastmonth:지난 달", "year:올해", "lastyear:작년"], btns)
    fold_sum = pg.evaluate("document.querySelector('#foldRecordSum').textContent.trim()")
    check("3b 접힌 칸 요약에 연간 추가", "주간/월간/연간 플래너 PDF" in fold_sum, fold_sum)
    hint = pg.evaluate("document.querySelector('#foldRecordBody .hint:last-of-type') ? document.querySelector('#foldRecordBody').innerText : ''")
    check("3c 안내 문구에 연간 설명", "연간은 1~12월 월별 공부 시간·모인 금액·공부 일수" in hint, "")
    pg.screenshot(path=str(OUT / "v163-2-report-buttons.png"))
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(250)

    # ── 4) 올해(2026) 연간 리포트 ──
    html_year = capture_report(pg, "year")
    (OUT / "v163-year-2026.html").write_text(html_year, encoding="utf-8")
    check("4a 올해 리포트가 만들어졌다", bool(html_year) and "2026년 연간 공부 리포트" in html_year, len(html_year))
    check("4b 기간 2026.01.01 ~ 2026.12.31", "2026.01.01 ~ 2026.12.31" in html_year)
    check("4c 제목에 연간 · 가장 많이 공부한 달 3월",
          "가장 많이 공부한 달 3월 (4시간 0분 · ₩41,280)" in html_year)
    check("4d 날짜별 내역 HTML 존재 · 과목 범례는 연간에서 생략",
          "날짜별 공부 내역" in html_year and 'class="legend"' not in html_year)

    rp = report_page(ctx, html_year, "year-2026")
    rows = rp.evaluate("""[...document.querySelectorAll('.yr .yr-row')].map(r => [...r.children].map(c => c.textContent.trim()))""")
    check("4e 월별 행 12개 + 머리행 + 합계행", len(rows) == 14, len(rows))
    exp = {
        1: ["1월", "1시간 0분", "₩10,320", "1일"],
        2: ["2월", "0분", "₩0", "0일"],
        3: ["3월 ★", "4시간 0분", "₩41,280", "2일"],
        4: ["4월", "0분", "₩0", "0일"],
        6: ["6월", "1시간 30분", "₩15,480", "1일"],
        11: ["11월", "0분", "₩0", "0일"],
        12: ["12월", "3시간 30분", "₩36,120", "3일"],
    }
    for m, e in exp.items():
        check(f"4f {m}월 월별 요약", rows[m][:4] == e, rows[m][:4])
    check("4g 연간 합계 행", rows[13][:4] == ["연간 합계", "10시간 0분", "₩103,200", "7일"], rows[13][:4])
    best_rows = rp.evaluate("[...document.querySelectorAll('.yr-row.best .ym')].map(x => x.textContent.trim())")
    check("4h 가장 많이 한 달(3월)만 강조", best_rows == ["3월 ★"], best_rows)
    kpis = rp.evaluate("[...document.querySelectorAll('.kpi')].map(k => k.innerText.replace(/\\s+/g, ' ').trim())")
    check("4i 상단 KPI — 총 10시간 0분 / 모인 금액 ₩103,200 / 공부한 날 7/365일",
          kpis[0] == "총 공부 시간 10시간 0분" and kpis[1] == "모인 금액 ₩103,200"
          and kpis[2] == "공부한 날 7/365일", kpis)
    mblocks = rp.evaluate("[...document.querySelectorAll('.yr-m')].map(x => x.querySelector('.yr-mh').innerText.replace(/\\s+/g, ' ').trim())")
    check("4j 날짜별 내역은 기록 있는 4개월만 (1·3·6·12월)",
          mblocks == ["1월 1시간 0분 · ₩10,320 · 1일", "3월 4시간 0분 · ₩41,280 · 2일",
                      "6월 1시간 30분 · ₩15,480 · 1일", "12월 3시간 30분 · ₩36,120 · 3일"], mblocks)
    days = rp.evaluate("[...document.querySelectorAll('.yr-d')].map(x => x.innerText.replace(/\\s+/g, ' ').trim())")
    check("4k 날짜별 7줄 (기록 없는 날 없음)", len(days) == 7, days)
    check("4l 날짜 표기 MM-DD (요일) · 시간 · 금액",
          days[0] == "01-15 (목) 1시간 0분 ₩10,320"
          and days[1] == "03-02 (월) 3시간 0분 ₩30,960"
          and days[-1] == "12-28 (월) 2시간 0분 ₩20,640", days)
    check("4m 기록이 많아(7일>6일) 표는 1페이지로 분리 (yr-cover brk)",
          rp.evaluate("!!document.querySelector('.yr-cover.brk')"))
    rp.emulate_media(media="screen")
    rp.screenshot(path=str(OUT / "v163-3-year-report-screen.png"), full_page=True)
    pdf_path, texts = to_pdf(rp, "v163-year-2026")
    check("4r PDF 에 [PDF로 저장] 버튼·화면 배경이 안 나온다(인쇄용 CSS)",
          "PDF로 저장" not in nospace(texts[0]))
    check("4n 연간 PDF 2장 (1장 요약 / 2장 날짜별)", len(texts) == 2, len(texts))
    check("4o PDF 1장에 제목·연간 합계·12월 행", all(x in nospace(texts[0]) for x in ["2026년연간공부리포트", "연간합계", "103,200"]), texts[0][:160])
    check("4p PDF 1장에는 날짜별 내역이 없다", "날짜별공부내역" not in nospace(texts[0]))
    check("4q PDF 2장에 날짜별 내역(12-28 포함)",
          "날짜별공부내역" in nospace(texts[1]) and "12-28" in texts[1] and "03-02" in texts[1], texts[1][:160])
    rp.close()

    # ── 5) 작년(2025) — 기록 적음(1일) → 한 장에 이어서 ──
    html_last = capture_report(pg, "lastyear")
    (OUT / "v163-lastyear-2025.html").write_text(html_last, encoding="utf-8")
    check("5a 작년 리포트 2025년 · 12-30 (화) 1시간 ₩10,320",
          "2025년 연간 공부 리포트" in html_last and "12-30 <i>(화)</i>" in html_last
          and "1시간 0분 · ₩10,320 · 1일" in html_last)
    check("5b 기록이 적어(1일≤6일) 페이지 분리 없음", "yr-cover brk" not in html_last)
    rp = report_page(ctx, html_last, "lastyear-2025")
    rows5 = rp.evaluate("""[...document.querySelectorAll('.yr .yr-row')].map(r => [...r.children].map(c => c.textContent.trim()))""")
    check("5c 작년 연간 합계 1시간 · ₩10,320 · 1일", rows5[13][:4] == ["연간 합계", "1시간 0분", "₩10,320", "1일"], rows5[13][:4])
    rp.emulate_media(media="screen")
    rp.screenshot(path=str(OUT / "v163-4-lastyear-report-screen.png"), full_page=True)
    pdf_path, texts = to_pdf(rp, "v163-lastyear-2025")
    check("5d 작년 PDF 1장 (요약+날짜별 한 장)", len(texts) == 1 and "날짜별공부내역" in nospace(texts[0]) and "12-30" in texts[0],
          (len(texts), texts[0][:120] if texts else ""))
    rp.close()

    # ── 6) 달 바뀜 — 열어 둔 채 2027-01-01 07:05 로 → '1월 누적 ₩0' ──
    pg.clock.fast_forward(293100000)      # 2026-12-28 21:40 → 2027-01-01 07:05 (약 3일 9시간 25분)
    pg.wait_for_timeout(900)
    tl2 = pg.evaluate("document.querySelector('#totalLine').textContent.trim()")
    check("6a 월이 바뀌면 '1월 누적 ₩0' 으로 리셋", tl2 == "1월 누적 ₩0", tl2)
    saved = store()
    check("6b 12월 기록(12-28 2시간)은 그대로 보존",
          saved["terms"]["t2"]["days"]["2026-12-28"]["seconds"] == 7200
          and saved["terms"]["t2"]["days"]["2026-12-01"]["seconds"] == 3600, "")
    check("6c 전체 누적(t.total)도 그대로", saved["terms"]["t1"]["total"]["earned"] == 77400
          and saved["terms"]["t2"]["total"]["earned"] == 36120)
    pg.screenshot(path=str(OUT / "v163-5-main-jan-reset.png"))

    # ── 6-2) 그 상태에서 작년 리포트 = 2026 → 아까 그 연간 합계 ──
    html_last2 = capture_report(pg, "lastyear")
    check("6d 1월이 된 뒤 '작년' 리포트가 2026년 연간 합계(10시간 · ₩103,200)를 그대로 보여 준다",
          "2026년 연간 공부 리포트" in html_last2 and "10시간 0분" in html_last2 and "103,200" in html_last2)
    html_now = capture_report(pg, "year")
    check("6e 2027 '올해' 리포트 — 기록 없음 안내 · 12개월 0분 · 합계 0",
          "2027년 연간 공부 리포트" in html_now and "아직 공부 기록이 없어요." in html_now
          and "0분" in html_now and "yr-cover brk" not in html_now)
    rp = report_page(ctx, html_now, "year-2027-empty")
    rows7 = rp.evaluate("""[...document.querySelectorAll('.yr .yr-row')].map(r => [...r.children].map(c => c.textContent.trim()))""")
    check("6f 2027 리포트 12개월 모두 0분 ₩0", all(rows7[m][1] == "0분" and rows7[m][2] == "₩0" for m in range(1, 13))
          and rows7[13][:4] == ["연간 합계", "0분", "₩0", "0일"], rows7[13][:4])
    rp.emulate_media(media="screen")
    rp.screenshot(path=str(OUT / "v163-6-year-empty-screen.png"), full_page=True)
    pdf_path, texts = to_pdf(rp, "v163-year-2027-empty")
    check("6g 빈 해 PDF 1장 + 안내 문구", len(texts) == 1 and "아직공부기록이없어요" in nospace(texts[0]), len(texts))
    rp.close()

    # ── 7) 하루만 지난 경우 (같은 달 안) — 여전히 12월 누적 유지 ──
    ctx2, pg2 = open_state(base_state(), fixed="2026-12-29T10:00:00")
    tl3 = pg2.evaluate("document.querySelector('#totalLine').textContent.trim()")
    check("7a 다음 날(같은 달) — '12월 누적 ₩36,120' 그대로", tl3 == "12월 누적 ₩36,120", tl3)
    # 새 달에 이미 기록이 있으면 그 달 것만
    st = base_state()
    st["terms"]["t2"]["days"]["2027-01-01"] = day_rec(3600, 10320)
    ctx3, pg3 = open_state(st, fixed="2027-01-01T09:00:00")
    tl4 = pg3.evaluate("document.querySelector('#totalLine').textContent.trim()")
    check("7b 새 달에 기록이 있으면 '1월 누적 ₩10,320' (12월·다른 달 미포함)",
          tl4 == "1월 누적 ₩10,320", tl4)

    ctx.close(); ctx2.close(); ctx3.close()
    srv.shutdown()

    check("8 콘솔 에러 0건", len(errors) == 0, errors[:5])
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
