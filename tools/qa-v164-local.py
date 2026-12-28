#!/usr/bin/env python3
"""공부메이트 v1.6.4 검수 — 캘린더 `년` 보기(연간 막대그래프 · 날짜별 내역) + v1.6.3 회귀

  · 캘린더 탭 맨 위 `월 | 년` 전환 토글 — 기본 `월`(기존 월간 달력 그대로), `년` 을 누르면 같은 패널 안에 연간 뷰
  · 연간 뷰: `< 2026년 >` 이동 · 요약(총 공부 시간 · 모인 금액 · 공부한 날) — buildYearlyReportBody 와 같은 기준
  · `시간 | 금액` 지표 전환 — 막대 높이·세로축 눈금이 바뀐다
  · 1~12월 세로 막대그래프 — 기록 없는 달은 얇은 둥근 캡, 고른 달은 강조, 막대마다 aria-label/title `N월: X시간 Y분 · ₩Z`
  · 막대/월 숫자를 누르면 그 달의 월 헤더(`12월 · 3시간 30분 · ₩36,120 · 3일`)와 날짜별 내역이 바로 바뀐다
  · 기록 없는 달 — `이 달은 아직 공부 기록이 없어요.`
  · 날짜를 누르면 `월` 뷰로 돌아가 그 날을 선택(그날 메모·일정·기록)
  · 연간 리포트 PDF 바로가기 — 지금 보고 있는 해로 `exportReport('year', 연도)`
  · 반응형: 360·390(모바일)·400·420·1280 — 겹침·잘림·가로 스크롤 0건 / 다크·파스텔 테마
  · v1.6.3 보존: #totalLine 월 누적, 설정 `올해/작년` 연간 리포트, 월 바뀜 리셋
  · 콘솔 에러 0건

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-v164-local.py [출력폴더]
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
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads/studymate-v164")
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8814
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
# 2025년: 12-30 1시간 ₩10,320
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

# 다른 모양의 해 — 눈금·1분 미만·기록 없는 달 변형 확인
#   2월: 02-01 5시간 ₩51,600 (1일) / 4월: 04-01 1시간 30분 ₩15,480 (1일) / 10월: 10-15 30초 ₩0 (1분 미만 → 공부한 날 아님)
#   합계: 6시간 30분 · ₩67,080 · 2일
ALT_DAYS = {
    "2026-02-01": day_rec(18000, 51600),
    "2026-04-01": day_rec(5400, 15480),
    "2026-10-15": day_rec(30, 0),
}


def base_state(theme="light", extra=None):
    st = {
        "version": 2, "updatedAt": int(time.time() * 1000),
        "settings": {"wage": WAGE, "goalHours": 3, "theme": theme, "character": "doodleDog",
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
    if extra:
        extra(st)
    return st


def alt_state():
    def x(st):
        st["terms"]["t1"]["days"] = dict(ALT_DAYS)
        st["terms"]["t2"]["days"] = {}
    return base_state(extra=x)


def static_checks():
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    js = (APP / "app.js").read_text(encoding="utf-8")
    html = (APP / "index.html").read_text(encoding="utf-8")
    main_js = (ROOT / "electron" / "main.js").read_text(encoding="utf-8")
    sw = (APP / "sw.js").read_text(encoding="utf-8")
    tml = (ROOT / "tools" / "test-main-load.mjs").read_text(encoding="utf-8")
    css = (APP / "styles.css").read_text(encoding="utf-8")
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    check("1a 버전 1.6.4 (package/app.js/index.html/electron/test-main-load)",
          pkg["version"] == "1.6.4" and "const APP_VERSION = '1.6.4';" in js
          and 'data-app-version="1.6.4"' in html and "const APP_VERSION = '1.6.4';" in main_js
          and "const APP_VERSION = '1.6.4';" in tml)
    check("1b 서비스워커 캐시 studymate-v52", "const CACHE = 'studymate-v52';" in sw)
    check("1c 캘린더 월|년 토글 · 연간 뷰 요소",
          'id="calViewSeg"' in html and 'data-cal-view="month"' in html and 'data-cal-view="year"' in html
          and 'id="calMonthView"' in html and 'id="calYearView"' in html
          and all(x in html for x in ['id="yrPrev"', 'id="yrNext"', 'id="yrTitle"', 'id="yrSumTime"',
                                      'id="yrSumMoney"', 'id="yrSumDays"', 'id="yrMetricSeg"', 'id="yrChart"',
                                      'id="yrMonthHead"', 'id="yrDayList"', 'id="yrEmpty"', 'id="yrPdfBtn"']))
    check("1d 연간 보기 JS — yearOverview · yearAxis · renderYearView · setCalView · openDayFromYear",
          all(x in js for x in ["function yearOverview(", "function yearAxis(", "function renderYearView(",
                                "function setCalView(", "function openDayFromYear(", "function yearDefaultMonth("]))
    check("1e 보고 있는 해 PDF — exportReport(kind, yearOpt) · reportRange(kind, yearOpt)",
          "async function exportReport(kind, yearOpt)" in js and "function reportRange(kind, yearOpt)" in js
          and "buildReportHtml(kind, fit, yearOpt)" in js and "exportReport('year', yearViewY)" in js)
    check("1f 연간 보기 스타일 — 테마 변수(--accent/--card/--line)만 사용 (Forest 복제 없음)",
          ".yr-col.yr-on .yr-fill" in css and "var(--accent)" in css.split("연간 보기 (v1.6.4)")[1].split("연간 보기 모바일")[0]
          and "var(--card)" in css.split("연간 보기 (v1.6.4)")[1].split("연간 보기 모바일")[0]
          and "forest" not in css.lower())
    check("1g v1.6.3 보존 — monthTotal · #totalLine 월 누적 · buildYearlyReportBody · 올해/작년 버튼",
          "function monthTotal(" in js and "월 누적 ${won(monthTotal(ym).earned)}" in js
          and "function buildYearlyReportBody(" in js and 'data-report="year"' in html and 'data-report="lastyear"' in html)
    check("1h README v1.6.4 기능 안내 · exe 파일명", "v1.6.4" in readme and "StudyMate-Widget-1.6.4-portable.exe" in readme
          and "StudyMate-Setup-1.6.4.exe" in readme)


def scroll_to(pg, sel, pad=6):
    pg.evaluate("""([sel, pad]) => {
      const p = document.querySelector('#panel-cal');
      const el = document.querySelector(sel);
      const d = el.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop - pad;
      p.scrollTop = Math.max(0, d);
    }""", [sel, pad])
    pg.wait_for_timeout(180)


# 화면 배치 검수 — 겹침·잘림·가로 넘침 (반환: 문제 목록)
LAYOUT_JS = """() => {
  const q = s => document.querySelector(s);
  const qa = s => [...document.querySelectorAll(s)];
  const R = e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
  const issues = [];
  const vw = window.innerWidth;
  const panel = q('#panel-cal');
  const yr = q('#calYearView');
  const chart = q('#yrChart');
  const barTop = q('.yr-bar-top');
  const sumsBox = q('.yr-sums');
  const yHead = q('#calYearView .cal-head');
  const toprow = q('.cal-toprow');
  const detail = q('.yr-detail');
  const note = q('#yrNote');
  const bars = q('.yr-bars');
  const cols = qa('.yr-col');
  const nums = qa('.yr-mnum');
  const ticks = qa('.yr-yaxis span');
  const sumVals = qa('.yr-sum b');
  const sumLabels = qa('.yr-sum span');
  const dayRows = qa('.yr-day');

  // 1) 가로 넘침 없음
  if (document.documentElement.scrollWidth > vw + 0.5) issues.push('doc 가로 넘침 ' + document.documentElement.scrollWidth + '>' + vw);
  if (document.body.scrollWidth > vw + 0.5) issues.push('body 가로 넘침 ' + document.body.scrollWidth + '>' + vw);
  if (panel.scrollWidth > panel.clientWidth + 0.5) issues.push('panel 가로 넘침 ' + panel.scrollWidth + '>' + panel.clientWidth);
  if (yr.scrollWidth > panel.clientWidth + 0.5) issues.push('연간 뷰 가로 넘침 ' + yr.scrollWidth + '>' + panel.clientWidth);
  if (chart.scrollWidth > chart.clientWidth + 0.5) issues.push('차트 가로 넘침 ' + chart.scrollWidth + '>' + chart.clientWidth);

  // 2) 블록 세로 순서 (겹침 없음)
  const chain = [['toprow', toprow], ['yearHead', yHead], ['sums', sumsBox], ['barTop', barTop], ['chart', chart], ['detail', detail], ['note', note]];
  for (let i = 1; i < chain.length; i++) {
    const a = R(chain[i - 1][1]), b = R(chain[i][1]);
    if (a.b > b.t + 0.5) issues.push('블록 겹침 ' + chain[i - 1][0] + '→' + chain[i][0] + ' ' + (a.b - b.t).toFixed(1));
  }

  // 3) 막대 12개 — 순서·겹침·잘림
  if (cols.length !== 12) issues.push('막대 개수 ' + cols.length);
  const before = { br: bars ? R(bars) : null, cr: R(chart) };
  cols.forEach((c, i) => {
    const r = R(c);
    if (r.w < 8) issues.push('막대 칸 너무 좁음 ' + (i + 1) + ' ' + r.w.toFixed(1));
    if (before.br && (r.l < before.br.l - 0.5 || r.r > before.br.r + 0.5)) issues.push('막대 칸 plot 밖 ' + (i + 1));
    if (i > 0 && r.l < R(cols[i - 1]).r - 0.5) issues.push('막대 칸 겹침 ' + i + '/' + (i + 1));
    const fill = c.querySelector('.yr-fill');
    const track = c.querySelector('.yr-track');
    if (!fill || !track) { issues.push('막대 요소 없음 ' + (i + 1)); return; }
    const f = R(fill), tr = R(track);
    if (f.w < 4) issues.push('막대 너비 부족 ' + (i + 1) + ' ' + f.w.toFixed(1));
    if (f.h < 2.5) issues.push('막대 높이 부족 ' + (i + 1) + ' ' + f.h.toFixed(1));
    if (f.l < r.l - 0.6 || f.r > r.r + 0.6) issues.push('막대 칸 밖 ' + (i + 1));
    if (f.b > tr.b + 0.6) issues.push('막대가 트랙 아래로 ' + (i + 1));
    const nr = R(nums[i]);
    if (nr.t < tr.b - 0.5) issues.push('숫자가 막대와 겹침 ' + (i + 1) + ' ' + (tr.b - nr.t).toFixed(1));
    if (nr.b > R(chart).b + 0.5) issues.push('숫자 잘림(아래) ' + (i + 1));
    if (i > 0 && nr.l < R(nums[i - 1]).r - 0.5) issues.push('월 숫자 겹침 ' + i + '/' + (i + 1) + ' ' + (R(nums[i - 1]).r - nr.l).toFixed(1));
    if (nr.l < r.l - 1 || nr.r > r.r + 1) issues.push('월 숫자 칸 밖 ' + (i + 1));
    if (nums[i].scrollWidth > nums[i].clientWidth + 1) issues.push('월 숫자 잘림 ' + (i + 1));
    // 막대 가운데를 실제로 누를 수 있는가 (다른 요소에 가리지 않음)
    const cx = (r.l + r.r) / 2;
    const cy = (Math.max(R(chart).t, tr.t) + Math.min(tr.b, tr.b)) / 2;
    const hit = document.elementFromPoint(cx, Math.min(cy, window.innerHeight - 1));
    if (hit && !(hit === c || c.contains(hit))) issues.push('막대 클릭 가림 ' + (i + 1) + ' → ' + (hit.id || hit.className || hit.tagName));
  });

  // 4) 세로축 눈금 — 축 칸 안에 있고 서로 겹치지 않는다
  if (ticks.length < 3) issues.push('눈금 개수 ' + ticks.length);
  ticks.forEach((t, i) => {
    const r = R(t);
    if (r.l < before.cr.l + 1) issues.push('눈금이 차트 밖(왼쪽) ' + i + ' ' + (before.cr.l - r.l).toFixed(1));
    if (before.br && r.r > before.br.l + 0.5) issues.push('눈금이 막대 영역 침범 ' + i);
    if (r.t < before.cr.t - 0.5 || r.b > before.cr.b + 0.5) issues.push('눈금 차트 밖(위아래) ' + i);
    if (i > 0) {
      const p = R(ticks[i - 1]);
      if (r.b > p.t + 0.5) issues.push('눈금 겹침 ' + i + ' ' + (r.b - p.t).toFixed(1));
    }
  });

  // 5) 요약 카드 — 숫자·라벨 잘림 없음
  sumVals.concat(sumLabels).forEach((el, i) => {
    if (el.scrollWidth > el.clientWidth + 1) issues.push('요약 글자 잘림 ' + el.textContent + ' ' + el.scrollWidth + '>' + el.clientWidth);
  });

  // 6) 월 헤더 · 날짜별 줄 — 잘림·겹침 없음
  const mh = q('#yrMonthHead');
  if (mh.scrollWidth > mh.clientWidth + 1) issues.push('월 헤더 잘림');
  if (R(mh).r > R(detail).r + 0.5) issues.push('월 헤더 상세 카드 밖');
  const dd = R(detail);
  dayRows.forEach((row, i) => {
    const r = R(row);
    if (r.l < dd.l - 0.5 || r.r > dd.r + 0.5) issues.push('날짜 줄 카드 밖 ' + i);
    if (row.scrollWidth > row.clientWidth + 1) issues.push('날짜 줄 가로 넘침 ' + i + ' ' + row.scrollWidth + '>' + row.clientWidth);
    const [b, s, e] = [...row.children].map(R);
    if (b && s && b.r > s.l + 0.5) issues.push('날짜 줄 날짜↔시간 겹침 ' + i);
    if (s && e && s.r > e.l + 0.5) issues.push('날짜 줄 시간↔금액 겹침 ' + i);
    if (e && e.r > r.r + 0.5) issues.push('날짜 줄 금액 잘림 ' + i);
  });
  return issues;
}"""


def main(browser):
    static_checks()

    handler = lambda *a, **k: SimpleHTTPRequestHandler(*a, directory=str(APP), **k)
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{PORT}/index.html"

    def open_state(st, fixed=FIXED, width=400, height=900, touch=False, seed=True):
        ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                  locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch, is_mobile=touch,
                                  service_workers="block")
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

    def year_snapshot(pg):
        return pg.evaluate("""() => {
          const q = s => document.querySelector(s);
          const qa = s => [...document.querySelectorAll(s)];
          return {
            hiddenMonth: q('#calMonthView').hidden, hiddenYear: q('#calYearView').hidden,
            viewOn: qa('#calViewSeg button').filter(b => b.classList.contains('on')).map(b => b.dataset.calView),
            viewPressed: qa('#calViewSeg button').map(b => b.getAttribute('aria-pressed')),
            hint: q('#calViewHint').textContent.trim(),
            title: q('#yrTitle').textContent.trim(), sub: q('#yrSub').textContent.trim(),
            sums: [q('#yrSumTime').textContent.trim(), q('#yrSumMoney').textContent.trim(), q('#yrSumDays').textContent.trim()],
            metricOn: qa('#yrMetricSeg button').filter(b => b.classList.contains('on')).map(b => b.dataset.yrMetric),
            ticks: qa('.yr-yaxis span').map(s => s.textContent.trim()),
            heights: qa('.yr-col .yr-fill').map(i => i.style.height),
            cols: qa('.yr-col').map(c => ({ m: c.dataset.yrMonth, label: c.getAttribute('aria-label'), title: c.title,
                                            pressed: c.getAttribute('aria-pressed'),
                                            on: c.classList.contains('yr-on'), zero: c.classList.contains('zero') })),
            sel: qa('.yr-col.yr-on').map(c => c.dataset.yrMonth),
            head: q('#yrMonthHead').textContent.trim(),
            days: qa('#yrDayList .yr-day').map(b => b.innerText.replace(/\\s+/g, ' ').trim()),
            dayKeys: qa('#yrDayList .yr-day').map(b => b.dataset.yrDay),
            listHidden: q('#yrDayList').hidden,
            emptyHidden: q('#yrEmpty').hidden, emptyText: q('#yrEmpty').textContent.trim(),
            chartAria: q('#yrChart').getAttribute('aria-label'),
            panelSum: q('#panelSum').textContent.trim(),
          };
        }""")

    def install_capture(pg):
        pg.evaluate("""() => {
            window.__blob = null;
            if (!window.__wrapOrig) {
                const orig = URL.createObjectURL;
                URL.createObjectURL = (b) => { window.__blob = b; return orig(b); };
                window.open = () => ({});
                window.__wrapOrig = true;
            }
        }""")

    ctx, pg = open_state(base_state())

    # ── 2) 기본 월 뷰 · 월|년 토글 ──
    y0 = year_snapshot(pg)
    check("2a 기본은 `월` 뷰 — 월간 달력 보임 · 연간 뷰 숨김 · 토글 month on",
          y0["hiddenMonth"] is False and y0["hiddenYear"] is True and y0["viewOn"] == ["month"]
          and y0["viewPressed"] == ["true", "false"], (y0["hiddenMonth"], y0["hiddenYear"], y0["viewOn"]))
    check("2b 월간 달력 그대로 — 2026. 12 · 이번 달 ₩36,120 · 날짜 칸 42개",
          pg.evaluate("document.querySelector('#calTitle').textContent.trim()") == "2026. 12"
          and pg.evaluate("document.querySelector('#calSum').textContent.trim()") == "이번 달 ₩36,120"
          and pg.evaluate("document.querySelectorAll('#calGrid .cell[data-date]').length") >= 28)
    check("2c #totalLine 월 누적 그대로 (12월 누적 ₩36,120)",
          pg.evaluate("document.querySelector('#totalLine').textContent.trim()") == "12월 누적 ₩36,120")
    pg.screenshot(path=str(OUT / "v164-1-cal-month.png"))

    pg.click("#calViewSeg [data-cal-view='year']")
    pg.wait_for_timeout(450)
    y1 = year_snapshot(pg)
    check("3a `년` 전환 — 연간 뷰 보임 · 월간 숨김 · 토글 year on",
          y1["hiddenMonth"] is True and y1["hiddenYear"] is False and y1["viewOn"] == ["year"]
          and y1["viewPressed"] == ["false", "true"], (y1["viewOn"], y1["hiddenMonth"]))
    check("3b 연도 제목 2026년 · 부제 '올해 1~12월'", y1["title"] == "2026년" and y1["sub"] == "올해 1~12월", (y1["title"], y1["sub"]))
    check("3c 상단 요약 — 총 10시간 0분 · ₩103,200 · 7일", y1["sums"] == ["10시간 0분", "₩103,200", "7일"], y1["sums"])
    check("3d 기본 지표 `시간` · 기본 선택 달 12월(현재 공부월)",
          y1["metricOn"] == ["time"] and y1["sel"] == ["12"] and y1["cols"][11]["on"] is True and y1["cols"][11]["pressed"] == "true",
          (y1["metricOn"], y1["sel"]))
    check("3e 막대 12개 · 기록 없는 달 8개(2·4·5·7·8·9·10·11)는 zero",
          len(y1["cols"]) == 12 and sorted(int(c["m"]) for c in y1["cols"] if c["zero"]) == [2, 4, 5, 7, 8, 9, 10, 11],
          [c["m"] for c in y1["cols"] if c["zero"]])
    check("3f 세로축 눈금(시간) — 0분·1시간·2시간·3시간·4시간",
          y1["ticks"] == ["0분", "1시간", "2시간", "3시간", "4시간"], y1["ticks"])
    check("3g 막대 높이(시간) — 1월 25% · 3월 100% · 6월 37.5% · 12월 87.5% · 나머지 0%",
          y1["heights"] == ["25%", "0%", "100%", "0%", "0%", "37.5%", "0%", "0%", "0%", "0%", "0%", "87.5%"], y1["heights"])
    check("3h 막대 aria-label/title — `N월: X시간 Y분 · ₩Z`",
          y1["cols"][0]["label"] == "1월: 1시간 0분 · ₩10,320" and y1["cols"][2]["label"] == "3월: 4시간 0분 · ₩41,280"
          and y1["cols"][5]["label"] == "6월: 1시간 30분 · ₩15,480" and y1["cols"][11]["label"] == "12월: 3시간 30분 · ₩36,120"
          and y1["cols"][1]["label"] == "2월: 0분 · ₩0" and all(c["title"] == c["label"] for c in y1["cols"]), y1["cols"][0])
    check("3i 월 헤더 — `12월 · 3시간 30분 · ₩36,120 · 3일`", y1["head"] == "12월 · 3시간 30분 · ₩36,120 · 3일", y1["head"])
    check("3j 날짜별 내역 3줄 — 12-01 (화) · 12-05 (토) · 12-28 (월)",
          y1["days"] == ["12-01 (화) 1시간 0분 ₩10,320", "12-05 (토) 30분 ₩5,160", "12-28 (월) 2시간 0분 ₩20,640"]
          and y1["dayKeys"] == ["2026-12-01", "2026-12-05", "2026-12-28"], y1["days"])
    check("3k 연간 뷰에서도 가로 넘침·겹침 없음 (400px)", pg.evaluate(LAYOUT_JS) == [], pg.evaluate(LAYOUT_JS)[:5])
    pg.screenshot(path=str(OUT / "v164-2-year-top.png"))
    scroll_to(pg, "#yrChart")
    pg.screenshot(path=str(OUT / "v164-3-year-chart-time.png"))

    # ── 4) 지표 전환 시간 → 금액 ──
    pg.click("#yrMetricSeg [data-yr-metric='money']")
    pg.wait_for_timeout(400)
    ym = year_snapshot(pg)
    check("4a `금액` 전환 — 지표 on=money · 요약은 그대로",
          ym["metricOn"] == ["money"] and ym["sums"] == ["10시간 0분", "₩103,200", "7일"], ym["metricOn"])
    check("4b 금액 눈금 — ₩0 · ₩2만 · ₩4만 · ₩6만", ym["ticks"] == ["₩0", "₩2만", "₩4만", "₩6만"], ym["ticks"])
    check("4c 금액 막대 높이 — 1월 17.2% · 3월 68.8% · 6월 25.8% · 12월 60.2% (시간과 달라짐)",
          ym["heights"] == ["17.2%", "0%", "68.8%", "0%", "0%", "25.8%", "0%", "0%", "0%", "0%", "0%", "60.2%"]
          and ym["heights"] != y1["heights"], ym["heights"])
    check("4d 금액 기준에서도 월 헤더·내역·aria-label 그대로",
          ym["head"] == y1["head"] and ym["days"] == y1["days"] and ym["cols"][2]["label"] == "3월: 4시간 0분 · ₩41,280")
    check("4e 금액 눈금·막대 겹침 없음", pg.evaluate(LAYOUT_JS) == [], pg.evaluate(LAYOUT_JS)[:5])
    pg.screenshot(path=str(OUT / "v164-4-year-chart-money.png"))
    pg.click("#yrMetricSeg [data-yr-metric='time']")
    pg.wait_for_timeout(350)
    yt = year_snapshot(pg)
    check("4f `시간` 으로 되돌리면 눈금·막대 높이가 시간 기준으로 복귀",
          yt["metricOn"] == ["time"] and yt["ticks"] == y1["ticks"] and yt["heights"] == y1["heights"],
          (yt["metricOn"], yt["ticks"]))
    pg.click("#yrMetricSeg [data-yr-metric='money']")
    pg.wait_for_timeout(300)
    check("4g 금액을 눌러 다시 money — 선택 달·요약 유지", year_snapshot(pg)["metricOn"] == ["money"]
          and year_snapshot(pg)["sel"] == ["12"] and year_snapshot(pg)["sums"] == ["10시간 0분", "₩103,200", "7일"])
    pg.click("#yrMetricSeg [data-yr-metric='time']")
    pg.wait_for_timeout(300)

    # ── 5) 막대 클릭 → 그 달 상세 ──
    pg.click("#yrChart [data-yr-month='3']")
    pg.wait_for_timeout(400)
    y3 = year_snapshot(pg)
    check("5a 3월 막대 클릭 — 선택 달 3월 · 헤더 `3월 · 4시간 0분 · ₩41,280 · 2일`",
          y3["sel"] == ["3"] and y3["head"] == "3월 · 4시간 0분 · ₩41,280 · 2일"
          and y3["cols"][2]["on"] is True and y3["cols"][11]["on"] is False
          and y3["cols"][2]["pressed"] == "true" and y3["cols"][11]["pressed"] == "false", (y3["sel"], y3["head"]))
    check("5b 날짜별 내역 — 03-02 (월) 3시간 0분 ₩30,960 · 03-03 (화) 1시간 0분 ₩10,320",
          y3["days"] == ["03-02 (월) 3시간 0분 ₩30,960", "03-03 (화) 1시간 0분 ₩10,320"]
          and y3["dayKeys"] == ["2026-03-02", "2026-03-03"], y3["days"])
    check("5c 선택 달이 바뀌어도 요약·눈금·막대는 그대로",
          y3["sums"] == ["10시간 0분", "₩103,200", "7일"] and y3["ticks"] == y1["ticks"] and y3["heights"] == y1["heights"])
    check("5d 3월 선택 상태 겹침 없음", pg.evaluate(LAYOUT_JS) == [], pg.evaluate(LAYOUT_JS)[:5])
    pg.screenshot(path=str(OUT / "v164-5-year-march.png"))

    # 월 숫자(4월) 를 눌러도 선택된다
    pg.click("#yrChart .yr-col[data-yr-month='4'] .yr-mnum")
    pg.wait_for_timeout(300)
    y4 = year_snapshot(pg)
    check("5e 월 숫자를 눌러도 그 달이 선택 — 4월(기록 없음) → `4월 · 0분 · ₩0 · 0일`",
          y4["sel"] == ["4"] and y4["head"] == "4월 · 0분 · ₩0 · 0일", (y4["sel"], y4["head"]))
    check("5f 기록 없는 달 — 안내 `이 달은 아직 공부 기록이 없어요.` · 날짜 목록 숨김",
          y4["emptyHidden"] is False and y4["emptyText"] == "이 달은 아직 공부 기록이 없어요."
          and y4["listHidden"] is True and y4["days"] == [], (y4["emptyHidden"], y4["listHidden"]))
    check("5g 빈 달 상태 겹침 없음", pg.evaluate(LAYOUT_JS) == [], pg.evaluate(LAYOUT_JS)[:5])

    # 12월로 돌아가 날짜 클릭 → 월 뷰 전환 + 그 날 선택
    pg.click("#yrChart [data-yr-month='12']")
    pg.wait_for_timeout(300)
    pg.click("#yrDayList .yr-day[data-yr-day='2026-12-28']")
    pg.wait_for_timeout(500)
    back = pg.evaluate("""() => {
      const q = s => document.querySelector(s);
      return {
        hiddenMonth: q('#calMonthView').hidden, hiddenYear: q('#calYearView').hidden,
        viewOn: [...document.querySelectorAll('#calViewSeg button')].filter(b => b.classList.contains('on')).map(b => b.dataset.calView),
        calTitle: q('#calTitle').textContent.trim(),
        cellSel: !!q("#calGrid .cell[data-date='2026-12-28'].sel"),
        ddTitle: q('#ddTitle').textContent.trim(), ddStat: q('#ddStat').textContent.trim(),
        ddMemoKey: q('#ddMemo').dataset.key, memoVal: q('#ddMemo').value,
      };
    }""")
    check("5h 날짜 클릭 → `월` 뷰로 전환 · 토글 month on · 2026. 12",
          back["hiddenMonth"] is False and back["hiddenYear"] is True and back["viewOn"] == ["month"]
          and back["calTitle"] == "2026. 12", (back["viewOn"], back["calTitle"]))
    check("5i 그 날짜가 선택돼 바로 메모·일정·기록 확인 가능 — 12월 28일 (월) · 2시간 0분 · ₩20,640",
          back["cellSel"] is True and back["ddTitle"] == "12월 28일 (월)" and back["ddStat"] == "2시간 0분 · ₩20,640"
          and back["ddMemoKey"] == "2026-12-28", back)
    pg.screenshot(path=str(OUT / "v164-6-day-from-year-month.png"))

    # 월 뷰에서 날짜를 눌러도 그대로 동작 (기존 기능)
    pg.click("#calGrid .cell[data-date='2026-12-05']")
    pg.wait_for_timeout(250)
    check("5j 월 뷰 날짜 클릭 그대로 — 12월 5일 (토) · 30분 · ₩5,160",
          pg.evaluate("document.querySelector('#ddTitle').textContent.trim()") == "12월 5일 (토)"
          and pg.evaluate("document.querySelector('#ddStat').textContent.trim()") == "30분 · ₩5,160")

    # 다시 년 뷰 — 직전 고른 달(12월) 유지 · 2026년
    pg.click("#calViewSeg [data-cal-view='year']")
    pg.wait_for_timeout(350)
    y5 = year_snapshot(pg)
    check("5k 다시 `년` — 2026년 · 선택 달 12월 유지", y5["title"] == "2026년" and y5["sel"] == ["12"] and y5["head"].startswith("12월"), (y5["title"], y5["sel"]))

    # ── 6) 탭 접기(아코디언) 요약도 연간 뷰에 맞춰 나온다 (v1.6.2 접힘 유지) ──
    pg.click("#panelFoldBtn")
    pg.wait_for_timeout(300)
    sub_sum = pg.evaluate("document.querySelector('#panelSum').textContent.trim()")
    check("6a 탭 칸을 접으면 한 줄 요약에 연간 정보 — `2026년 · 10시간 0분 · ₩103,200`",
          sub_sum == "2026년 · 10시간 0분 · ₩103,200", sub_sum)
    pg.screenshot(path=str(OUT / "v164-10-year-panel-folded.png"))
    pg.click("#panelSumBar")
    pg.wait_for_timeout(300)
    check("6b 다시 펼치면 연간 뷰 그대로", year_snapshot(pg)["hiddenYear"] is False and pg.evaluate("document.querySelectorAll('.yr-col').length") == 12)

    # 탭을 옮겼다 돌아와도 연간 보기 유지
    pg.click("#tabs [data-tab='memo']")
    pg.wait_for_timeout(250)
    pg.click("#tabs [data-tab='cal']")
    pg.wait_for_timeout(300)
    check("6c 메모 탭 → 캘린더 탭으로 돌아와도 `년` 뷰 유지 (12개 막대)",
          pg.evaluate("document.querySelectorAll('.yr-col').length") == 12 and year_snapshot(pg)["hiddenYear"] is False)

    # ── 7) 연도 이동 < > ──
    pg.click("#yrPrev")
    pg.wait_for_timeout(350)
    y25 = year_snapshot(pg)
    check("7a `<` → 2025년 · 부제 '1~12월 기록' · 요약 1시간 0분 · ₩10,320 · 1일",
          y25["title"] == "2025년" and y25["sub"] == "1~12월 기록" and y25["sums"] == ["1시간 0분", "₩10,320", "1일"],
          (y25["title"], y25["sub"], y25["sums"]))
    check("7b 다른 해 기본 선택 달 — 기록이 있는 가장 최근 달 12월 · 헤더 `12월 · 1시간 0분 · ₩10,320 · 1일`",
          y25["sel"] == ["12"] and y25["head"] == "12월 · 1시간 0분 · ₩10,320 · 1일", (y25["sel"], y25["head"]))
    check("7c 2025 날짜별 내역 — 12-30 (화) 1시간 0분 ₩10,320",
          y25["days"] == ["12-30 (화) 1시간 0분 ₩10,320"] and y25["dayKeys"] == ["2025-12-30"], y25["days"])
    check("7d 2025 눈금 — 0분 · 30분 · 60분 · 12월 막대 100%",
          y25["ticks"] == ["0분", "30분", "60분"] and y25["heights"][11] == "100%"
          and y25["heights"][:11] == ["0%"] * 11, (y25["ticks"], y25["heights"]))
    check("7e 2025 겹침·잘림 없음", pg.evaluate(LAYOUT_JS) == [], pg.evaluate(LAYOUT_JS)[:5])
    scroll_to(pg, "#yrChart")
    pg.screenshot(path=str(OUT / "v164-7-year-2025.png"))

    pg.click("#yrPrev")
    pg.wait_for_timeout(350)
    y24 = year_snapshot(pg)
    check("7f `<` → 2024년 빈 해 — 부제 '기록 없음' · 0분 · ₩0 · 0일 · 기본 선택 1월",
          y24["title"] == "2024년" and y24["sub"] == "기록 없음" and y24["sums"] == ["0분", "₩0", "0일"]
          and y24["sel"] == ["1"] and y24["head"] == "1월 · 0분 · ₩0 · 0일", (y24["title"], y24["sub"], y24["sums"], y24["sel"], y24["head"]))
    check("7g 빈 해 — 12개 모두 zero · 안내 문구 · 눈금 0분·60분·120분",
          all(c["zero"] for c in y24["cols"]) and y24["emptyHidden"] is False and y24["ticks"] == ["0분", "60분", "120분"], y24["ticks"])
    check("7h 빈 해 겹침·잘림 없음", pg.evaluate(LAYOUT_JS) == [], pg.evaluate(LAYOUT_JS)[:5])
    pg.screenshot(path=str(OUT / "v164-8-year-2024-empty.png"))

    pg.click("#yrNext")
    pg.wait_for_timeout(300)
    check("7i `>` → 2025년 (다시 12월 선택 · 12-30)", year_snapshot(pg)["title"] == "2025년" and year_snapshot(pg)["sel"] == ["12"])
    pg.click("#yrNext")
    pg.wait_for_timeout(300)
    y26b = year_snapshot(pg)
    check("7j `>` → 2026년 (지금 공부월 12월)", y26b["title"] == "2026년" and y26b["sel"] == ["12"] and y26b["sums"] == ["10시간 0분", "₩103,200", "7일"])
    pg.click("#yrNext")
    pg.wait_for_timeout(300)
    y27 = year_snapshot(pg)
    check("7k `>` → 2027년 빈 해 — 0분 · ₩0 · 0일 · 1월 · 안내 문구",
          y27["title"] == "2027년" and y27["sub"] == "기록 없음" and y27["sums"] == ["0분", "₩0", "0일"]
          and y27["sel"] == ["1"] and y27["emptyHidden"] is False and y27["head"] == "1월 · 0분 · ₩0 · 0일",
          (y27["title"], y27["sums"], y27["sel"]))
    pg.click("#yrMetricSeg [data-yr-metric='money']")
    pg.wait_for_timeout(300)
    y27m = year_snapshot(pg)
    check("7l 빈 해 금액 눈금 — ₩0 · ₩1만 · ₩2만 · ₩3만 · 막대 전부 0%",
          y27m["ticks"] == ["₩0", "₩1만", "₩2만", "₩3만"] and all(h == "0%" for h in y27m["heights"]), y27m["ticks"])
    pg.screenshot(path=str(OUT / "v164-9-year-2027-empty.png"))
    pg.click("#yrMetricSeg [data-yr-metric='time']")
    pg.wait_for_timeout(250)

    # ── 8) 연간 리포트 PDF 바로가기 — 보고 있는 해 기준 ──
    install_capture(pg)
    pg.click("#yrPdfBtn")
    pg.wait_for_timeout(1200)
    html27 = pg.evaluate("window.__blob ? window.__blob.text() : ''")
    check("8a 2027년에서 `연간 리포트 PDF` → 2027년 연간 리포트 (기록 없음 안내)",
          "2027년 연간 공부 리포트" in html27 and "2027.01.01 ~ 2027.12.31" in html27
          and "아직 공부 기록이 없어요." in html27, len(html27))

    pg.click("#yrPrev")
    pg.wait_for_timeout(300)
    pg.click("#yrPdfBtn")
    pg.wait_for_timeout(1500)
    html26 = pg.evaluate("window.__blob ? window.__blob.text() : ''")
    (OUT / "v164-year-2026-from-yearview.html").write_text(html26, encoding="utf-8")
    check("8b 2026년에서 `연간 리포트 PDF` → 2026년 연간 리포트 (10시간 0분 · ₩103,200 · 12-28)",
          "2026년 연간 공부 리포트" in html26 and "2026.01.01 ~ 2026.12.31" in html26
          and "가장 많이 공부한 달 3월 (4시간 0분 · ₩41,280)" in html26 and "12-28 <i>(월)</i>" in html26, len(html26))
    pg.click("#yrPrev")
    pg.wait_for_timeout(300)
    pg.click("#yrPdfBtn")
    pg.wait_for_timeout(1000)
    html25 = pg.evaluate("window.__blob ? window.__blob.text() : ''")
    check("8c 2025년에서 `연간 리포트 PDF` → 2025년 연간 리포트 (12-30 (화) 1시간 0분)",
          "2025년 연간 공부 리포트" in html25 and "2025.01.01 ~ 2025.12.31" in html25 and "12-30 <i>(화)</i>" in html25, len(html25))
    pg.click("#yrNext")
    pg.wait_for_timeout(300)

    # ── 9) v1.6.3 회귀 — 설정 `올해/작년` 리포트는 오늘(2026) 기준 그대로 ──
    pg.click("#menu [data-nav='settings']")
    pg.wait_for_timeout(450)
    pg.evaluate("""() => {
        const sec = document.querySelector("#sheet-settings .set-fold[data-fold-sec='record']");
        const body = sec && sec.querySelector('.set-fold-body');
        if (body && body.hidden) sec.querySelector('.set-fold-head').click();
    }""")
    pg.wait_for_timeout(300)
    btns = pg.evaluate("""[...document.querySelectorAll("#sheet-settings [data-report]")].map(b => b.dataset.report + ':' + b.textContent.trim())""")
    check("9a 설정 공부 리포트 버튼 6개 그대로 (올해/작년 포함)",
          btns == ["week:이번 주", "lastweek:지난 주", "month:이번 달", "lastmonth:지난 달", "year:올해", "lastyear:작년"], btns)
    pg.click("[data-report='year']")
    pg.wait_for_timeout(1500)
    html_setting = pg.evaluate("window.__blob ? window.__blob.text() : ''")
    check("9b 설정 `올해` — 2026년 연간 리포트 그대로 (집계 기준 일치: 10시간 0분 · ₩103,200 · 7일)",
          "2026년 연간 공부 리포트" in html_setting and "10시간 0분" in html_setting and "103,200" in html_setting
          and "12-28 <i>(월)</i>" in html_setting, len(html_setting))
    pg.click("[data-report='lastyear']")
    pg.wait_for_timeout(1200)
    html_last = pg.evaluate("window.__blob ? window.__blob.text() : ''")
    check("9c 설정 `작년` — 2025년 연간 리포트 그대로",
          "2025년 연간 공부 리포트" in html_last and "12-30 <i>(화)</i>" in html_last, len(html_last))
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(250)

    # 목표 게이지(#goalLine·#totalLine) 그대로
    check("9d 목표·누적 줄 그대로 — #goalLine '하루 다 채우면 ₩30,960' · #totalLine '12월 누적 ₩36,120'",
          "30,960" in pg.evaluate("document.querySelector('#goalLine').textContent")
          and pg.evaluate("document.querySelector('#totalLine').textContent.trim()") == "12월 누적 ₩36,120")

    # ── 10) 타이머를 돌려도(루프가 renderCalendar 호출) 연간 뷰가 유지된다 ──
    pg.click("#playBtn")
    pg.wait_for_timeout(200)
    pg.clock.fast_forward(6500)
    pg.wait_for_timeout(700)
    running = pg.evaluate("""() => ({
      title: document.querySelector('#yrTitle').textContent.trim(),
      cols: document.querySelectorAll('.yr-col').length,
      hidden: document.querySelector('#calYearView').hidden,
      sec: JSON.parse(localStorage.getItem('studymate.v1')).terms.t2.days['2026-12-28'].seconds,
    })""")
    pg.click("#playBtn")
    pg.wait_for_timeout(300)
    check("10a 타이머 실행 중에도 연간 뷰 유지 · 오늘(12-28) 기록이 늘어남",
          running["title"] == "2026년" and running["cols"] == 12 and running["hidden"] is False and running["sec"] > 7200, running)

    ctx.close()

    # ── 11) 다른 모양의 해 — 눈금 변형 · 1분 미만 · 여러 달 ──
    ctx_alt, pg_alt = open_state(alt_state())
    pg_alt.click("#calViewSeg [data-cal-view='year']")
    pg_alt.wait_for_timeout(400)
    ya = year_snapshot(pg_alt)
    check("11a 변형 데이터 요약 — 6시간 30분 · ₩67,080 · 2일 (30초짜리 날은 공부한 날에서 제외)",
          ya["sums"] == ["6시간 30분", "₩67,080", "2일"], ya["sums"])
    check("11b 눈금(시간) — 0분·2시간·4시간·6시간 (5시간 막대 83.3%)",
          ya["ticks"] == ["0분", "2시간", "4시간", "6시간"] and ya["heights"][1] == "83.3%"
          and ya["heights"][3] == "25%" and ya["heights"][9] == "2%", (ya["ticks"], ya["heights"][:4], ya["heights"][9]))
    pg_alt.click("#yrMetricSeg [data-yr-metric='money']")
    pg_alt.wait_for_timeout(300)
    yam = year_snapshot(pg_alt)
    check("11c 변형 금액 눈금 — ₩0·₩2만·₩4만·₩6만 · 2월 86.0% · 4월 25.8%",
          yam["ticks"] == ["₩0", "₩2만", "₩4만", "₩6만"] and yam["heights"][1] == "86%" and yam["heights"][3] == "25.8%",
          (yam["ticks"], yam["heights"][:4]))
    pg_alt.click("#yrChart [data-yr-month='10']")
    pg_alt.wait_for_timeout(300)
    y10 = year_snapshot(pg_alt)
    check("11d 10월(30초) — 헤더 `10월 · 1분 미만 · ₩0 · 0일` · 날짜 내역 없음 안내 (집계 기준 일치)",
          y10["head"] == "10월 · 1분 미만 · ₩0 · 0일" and y10["emptyHidden"] is False and y10["days"] == [], y10["head"])
    pg_alt.click("#yrChart [data-yr-month='4']")
    pg_alt.wait_for_timeout(300)
    check("11e 4월 — `4월 · 1시간 30분 · ₩15,480 · 1일` · 04-01 (수) 1시간 30분 ₩15,480",
          year_snapshot(pg_alt)["head"] == "4월 · 1시간 30분 · ₩15,480 · 1일"
          and year_snapshot(pg_alt)["days"] == ["04-01 (수) 1시간 30분 ₩15,480"], year_snapshot(pg_alt)["days"])
    check("11f 변형 데이터에서도 겹침·잘림 없음", pg_alt.evaluate(LAYOUT_JS) == [], pg_alt.evaluate(LAYOUT_JS)[:5])
    ctx_alt.close()

    # ── 12) 반응형 — 360~420px · 모바일(390) · 데스크톱(1280) ──
    for tag, w, h, touch, label in [
        ("360x740", 360, 740, False, "위젯 좁은 폭 360"),
        ("390x844-mobile", 390, 844, True, "모바일 390×844"),
        ("400x900", 400, 900, False, "기본 400"),
        ("420x800-mobile", 420, 800, True, "모바일 420×800"),
        ("1280x900-desktop", 1280, 900, False, "데스크톱 1280"),
    ]:
        c2, p2 = open_state(base_state(), width=w, height=h, touch=touch)
        p2.click("#calViewSeg [data-cal-view='year']")
        p2.wait_for_timeout(450)
        scroll_to(p2, "#yrChart")
        issues = p2.evaluate(LAYOUT_JS)
        check(f"12a {label} — 연간 뷰 겹침·잘림·가로 넘침 0건", issues == [], issues[:6])
        # 차트가 화면 안에 다 들어오고 12개 막대가 모두 누를 수 있다
        vis = p2.evaluate("""() => {
          const ch = document.querySelector('#yrChart').getBoundingClientRect();
          const pn = document.querySelector('#panel-cal').getBoundingClientRect();
          return { inView: ch.top >= pn.top - 1 && ch.bottom <= pn.bottom + 1, top: Math.round(ch.top), bottom: Math.round(ch.bottom), ptop: Math.round(pn.top), pbottom: Math.round(pn.bottom) };
        }""")
        check(f"12b {label} — 스크롤 후 그래프 전체가 패널 안에 보인다", vis["inView"], vis)
        p2.screenshot(path=str(OUT / f"v164-resp-{tag}.png"))
        if touch:
            p2.click("#yrChart [data-yr-month='3']")
            p2.wait_for_timeout(350)
            check(f"12c {label} — 터치로 3월 막대 선택 → 헤더 변경",
                  p2.evaluate("document.querySelector('#yrMonthHead').textContent.trim()") == "3월 · 4시간 0분 · ₩41,280 · 2일",
                  p2.evaluate("document.querySelector('#yrMonthHead').textContent.trim()"))
            p2.click("#yrChart [data-yr-month='1']")
            p2.wait_for_timeout(350)
            p2.click("#yrDayList .yr-day")
            p2.wait_for_timeout(450)
            check(f"12d {label} — 터치로 날짜 선택 → 월 뷰 전환 · 1월 15일 (목) 선택",
                  p2.evaluate("document.querySelector('#calMonthView').hidden") is False
                  and p2.evaluate("document.querySelector('#ddTitle').textContent.trim()") == "1월 15일 (목)")
        c2.close()

    # ── 13) 테마 — 다크 · 파스텔(라벤더) ──
    def lavender(st):
        st["settings"]["palette"] = {"point": "#a99bc4", "card": "#fcfafe", "bg": "#f2eef8", "text": "#4a3f63"}
        st["settings"]["accentPreset"] = False
        st["settings"]["accentCustom"] = ""
        st["settings"]["themePreset"] = "lavender"
    c3, p3 = open_state(base_state(theme="dark"))
    p3.click("#calViewSeg [data-cal-view='year']")
    p3.wait_for_timeout(400)
    scroll_to(p3, "#yrChart")
    dark = p3.evaluate("""() => {
      const q = s => document.querySelector(s);
      const cs = getComputedStyle;
      const sel = q('.yr-col.yr-on .yr-fill'), oth = q('.yr-col:not(.yr-on):not(.zero) .yr-fill');
      return { theme: document.documentElement.dataset.theme, card: cs(q('.yr-chart')).backgroundColor,
               selBg: cs(sel).backgroundImage, othBg: cs(oth).backgroundColor,
               dayColor: cs(q('.yr-day')).color, tickColor: cs(q('.yr-yaxis span')).color };
    }""")
    check("13a 다크 테마 — 카드·막대·글자 색이 다크 값으로 바뀐다 (투명·같은 색 아님)",
          dark["theme"] == "dark" and dark["card"] == "rgb(43, 39, 34)" and "gradient" in dark["selBg"]
          and dark["othBg"] != dark["card"] and dark["dayColor"] == "rgb(244, 236, 225)", dark)
    check("13b 다크 테마 — 겹침·잘림 없음", p3.evaluate(LAYOUT_JS) == [], p3.evaluate(LAYOUT_JS)[:5])
    p3.screenshot(path=str(OUT / "v164-dark-year.png"))
    c3.close()

    c4, p4 = open_state(base_state(extra=lavender))
    p4.click("#calViewSeg [data-cal-view='year']")
    p4.wait_for_timeout(400)
    scroll_to(p4, "#yrChart")
    lav = p4.evaluate("""() => {
      const q = s => document.querySelector(s);
      const cs = getComputedStyle;
      const sel = q('.yr-col.yr-on .yr-fill');
      return { accent: cs(document.documentElement).getPropertyValue('--accent').trim(),
               bg: cs(q('.yr-chart')).backgroundColor, selBg: cs(sel).backgroundImage, numColor: cs(q('.yr-col.yr-on .yr-mnum')).color };
    }""")
    check("13c 파스텔(라벤더) 테마 — 포인트 색이 막대·숫자에 그대로 반영된다",
          lav["accent"] == "#a99bc4" and "rgb(169, 155, 196)" in lav["selBg"] and lav["bg"] == "rgb(252, 250, 254)", lav)
    check("13d 파스텔 테마 — 겹침·잘림 없음", p4.evaluate(LAYOUT_JS) == [], p4.evaluate(LAYOUT_JS)[:5])
    p4.screenshot(path=str(OUT / "v164-theme-lavender-year.png"))
    c4.close()

    # ── 14) v1.6.3 회귀 — 달이 바뀌면 1월 누적 ₩0 (열어 둔 채 2027-01-01 07:05) ──
    c5, p5 = open_state(base_state())
    p5.clock.fast_forward(293100000)      # 2026-12-28 21:40 → 2027-01-01 07:05
    p5.wait_for_timeout(900)
    tl2 = p5.evaluate("document.querySelector('#totalLine').textContent.trim()")
    check("14a 월이 바뀌면 `1월 누적 ₩0` 으로 리셋 (v1.6.3 그대로)", tl2 == "1월 누적 ₩0", tl2)
    p5.click("#calViewSeg [data-cal-view='year']")
    p5.wait_for_timeout(400)
    y27b = year_snapshot(p5)
    check("14b 새해 2027년 연간 뷰 — 빈 해 0분·₩0·0일 · 1월",
          y27b["title"] == "2027년" and y27b["sums"] == ["0분", "₩0", "0일"] and y27b["sel"] == ["1"], (y27b["title"], y27b["sums"]))
    p5.click("#yrPrev")
    p5.wait_for_timeout(350)
    y26c = year_snapshot(p5)
    check("14c `<` 로 2026년 — 12월 기록 보존 (10시간 0분 · ₩103,200 · 7일)",
          y26c["title"] == "2026년" and y26c["sums"] == ["10시간 0분", "₩103,200", "7일"], (y26c["title"], y26c["sums"]))
    c5.close()

    srv.shutdown()

    check("15 콘솔 에러 0건", len(errors) == 0, errors[:5])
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
