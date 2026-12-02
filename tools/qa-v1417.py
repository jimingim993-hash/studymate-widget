#!/usr/bin/env python3
"""공부메이트 v1.4.17 검수 — 플래너 격자선(정렬·선명도) + 구간/합계 시간 표시

지민 님 피드백 (12월 2일 캡처)
  · 13시 줄과 14시 줄의 세로선이 맞지 않고 14시 첫 칸이 좁게 밀려 보인다
  · 격자선이 너무 연해서 잘 보이지 않는다
  · `13:03~13:08` 로 나오는데 합계·과목 칩은 `4분` — 서로 어긋난다

검수 항목
 1. 버전 1.4.17 (package/main/app.js/index.html) · 서비스워커 캐시 studymate-v25
 2. 플래너: 모든 시간 줄의 10분 칸 경계 x 가 같다 (줄마다 열 너비 동일)
 3. 칠한 칸도 격자선을 지우지 않는다 — 모든 칸의 오른쪽 선 색·두께가 같다
 4. 격자선이 배경과 구분된다 (라이트·다크 대비 ≥ 1.25, 화면 픽셀 실측)
 5. 예전 기록(13:03:59~13:08:00, 4분 1초) → `13:04~13:08` + `4분` (5분처럼 읽히지 않음)
 6. 새 기록(sec 포함) → 보이는 구간 길이 == 그 구간의 시간 표시
 7. 실제 타이머로 1분 남짓 공부 → 일시정지 카드의 구간·합계 일치, 저장된 구간에 sec
 8. 주간 PDF 리포트가 열리고 플래너 격자가 그려진다 · 콘솔 오류 0
 9. 폰 390×844 터치에서도 줄 정렬·가로 넘침 없음
10. 스크린샷: 라이트/다크 달력 아래 플래너 · 일시정지 카드 · 폰 · 리포트

사용법: python3 tools/qa-v1417.py [출력폴더]
"""
import datetime
import functools
import http.server
import json
import pathlib
import re
import socketserver
import sys
import threading
import time

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8797
BASE = f"http://127.0.0.1:{PORT}/index.html"
STAMP = time.strftime("%m%d%H%M%S")

WAGE = 11760
fails = []
errors = []


def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (f" — {detail}" if detail else ""))
    if not cond:
        fails.append(name)


def ms(iso):
    return int(datetime.datetime.fromisoformat(iso).timestamp() * 1000)


def lumi(rgb):
    def ch(v):
        v = v / 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = rgb[:3]
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)


def contrast(a, b):
    la, lb = lumi(a), lumi(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def cdiff(a, b):
    """두 색의 가장 큰 채널 차이 — 밝기가 비슷해도 색이 다르면 선이 보인다"""
    return max(abs(int(x) - int(y)) for x, y in zip(a[:3], b[:3]))


def parse_rgb(s):
    nums = [int(float(x)) for x in s.replace("rgba(", "").replace("rgb(", "").replace(")", "").split(",")[:3]]
    return tuple(nums)


def day(seconds, sessions, subject="평생교육방법론", sid="sub1"):
    return {
        "seconds": seconds,
        "earned": seconds * WAGE / 3600,
        "memo": "",
        "events": [],
        "firstStart": "13:00",
        "sessions": sessions,
        "subjects": {sid: {"name": subject, "seconds": seconds, "earned": seconds * WAGE / 3600}},
    }


today_key = datetime.datetime.now().strftime("%Y-%m-%d")
yday_key = (datetime.datetime.now() - datetime.timedelta(days=1)).strftime("%Y-%m-%d")

# 5) 예전 기록: sec 없이 s~e 만 (4분 1초짜리 구간이 `13:03~13:08` 로 보이던 그 기록)
legacy = day(240, [{"s": ms(yday_key + "T13:03:59"), "e": ms(yday_key + "T13:08:00"),
                    "sid": "sub1", "n": "평생교육방법론"}])
# 6) 새 기록: sec 포함 — 13:00:30 에 시작해 45분, 14:10:20 에 7분 40초, 15:30 에 1시간 20분
S1, S2, S3 = 45 * 60, 460, 80 * 60
newday = day(S1 + S2, [
    {"s": ms(today_key + "T13:00:30"), "e": ms(today_key + "T13:45:30"), "sec": S1,
     "sid": "sub1", "n": "평생교육방법론"},
    {"s": ms(today_key + "T14:10:20"), "e": ms(today_key + "T14:18:00"), "sec": S2,
     "sid": "sub1", "n": "평생교육방법론"},
    {"s": ms(today_key + "T15:30:00"), "e": ms(today_key + "T16:50:00"), "sec": S3,
     "sid": "sub2", "n": "청소년상담"},
])
newday["seconds"] = S1 + S2 + S3
newday["earned"] = (S1 + S2 + S3) * WAGE / 3600
newday["subjects"]["sub1"]["seconds"] = S1 + S2
newday["subjects"]["sub2"] = {"name": "청소년상담", "seconds": S3, "earned": S3 * WAGE / 3600}

TERM_SUBJECTS = [{"id": "sub1", "name": "평생교육방법론", "color": "#C98A5F"},
                 {"id": "sub2", "name": "청소년상담", "color": "#8EA7D9"}]


def make_state(days, theme="light"):
    total = sum(d["seconds"] for d in days.values())
    return {
        "version": 1,
        "settings": {"wage": WAGE, "goalHours": 0, "dayStart": 7, "ddayName": "기말",
                     "ddayDate": "2026-12-08", "theme": theme, "character": "husky",
                     "badge": "기말 D-8", "accent": "sage"},
        "terms": [{"id": "t1", "name": "2026-2학기", "from": "2026-09-01", "to": "2027-02-28",
                   "subjects": TERM_SUBJECTS, "days": days,
                   "total": {"seconds": total, "earned": 0}}],
        "total": {"seconds": total, "earned": 0},
        "memos": [], "todos": [], "goals": [],
        "timer": {"running": False, "lastAt": None},
    }


state = make_state({yday_key: legacy, today_key: newday})


def row_geometry(pg):
    return pg.evaluate("""() => {
      const rows = [...document.querySelectorAll('#ddSessions .pl-row')];
      const base = rows[0] ? rows[0].getBoundingClientRect().left : 0;
      return rows.map(r => ({
        cells: [...r.querySelectorAll('.pl-c')].map(c => ({
          x: +(c.getBoundingClientRect().left - base).toFixed(2),
          w: +c.getBoundingClientRect().width.toFixed(2),
          border: getComputedStyle(c).borderRightWidth + ' ' + getComputedStyle(c).borderRightColor,
        })),
        hw: +r.querySelector('.pl-h').getBoundingClientRect().width.toFixed(2),
      }));
    }""")


def planner_pixels(pg, path, label):
    """플래너만 따로 찍어, 칸 경계마다 선이 보이는지 픽셀로 잰다"""
    el = pg.locator("#ddSessions .pl")
    el.screenshot(path=str(path))
    img = Image.open(path).convert("RGB")
    px = img.load()
    geo = pg.evaluate("""() => {
      const pl = document.querySelector('#ddSessions .pl').getBoundingClientRect();
      const rows = [...document.querySelectorAll('#ddSessions .pl-row')];
      return {
        pl: pl.toJSON(),
        labelW: document.querySelector('#ddSessions .pl-h').getBoundingClientRect().width,
        rows: rows.map(r => {
          const rr = r.getBoundingClientRect();
          return {
            top: rr.top - pl.top, bottom: rr.bottom - pl.top,
            cells: [...r.querySelectorAll('.pl-c')].map(c => {
              const cr = c.getBoundingClientRect();
              return { l: cr.left - pl.left, r: cr.right - pl.left };
            }),
          };
        }),
      };
    }""")
    dsf = img.width / geo["pl"]["width"]
    ok_lines = True
    ok_spans = True
    detail = []
    row_lines = []
    for row in geo["rows"]:
        y = int((row["top"] + row["bottom"]) / 2 * dsf)
        cells = row["cells"]
        # 경계 = 각 칸의 오른쪽 선 (마지막 칸은 바깥 테두리가 대신한다)
        for i, c in enumerate(cells[:-1]):
            bx = min(int(c["r"] * dsf), img.width - 1)
            # 경계 자리에 배경과 다른 픽셀(선)이 있는지 — 라이트는 어둡게, 다크는 밝게 보인다
            win = [px[x, y][:3] for x in range(max(0, bx - 2), min(img.width, bx + 2))]
            left_c = px[int((c["l"] + 6) * dsf), y][:3]
            right_c = px[int(min(c["r"] + 6, geo["pl"]["width"] - 2) * dsf), y][:3]
            spread = max(max(cdiff(a, b) for a in win for b in win),
                         max(cdiff(a, left_c) for a in win),
                         max(cdiff(a, right_c) for a in win))
            if spread < 12:
                ok_lines = False
                detail.append(f"row y={y} x={bx}: {spread}")
        row_lines.append([round(c["r"], 1) for c in cells])
    # 줄마다 경계 x 가 같은가
    ok_spans = len({tuple(r) for r in row_lines}) == 1
    check(f"{label} 모든 시간 줄의 칸 경계가 같다", ok_spans, " / ".join(str(r) for r in row_lines))
    check(f"{label} 칸 경계마다 선이 보인다 (양옆 칸보다 6 이상 어둡다)", ok_lines, ", ".join(detail[:4]))
    # 바깥 테두리도 보이는지 — 오른쪽 끝 2픽셀과 칸 안쪽 밝기 비교
    frame = []
    for row in geo["rows"]:
        y = int((row["top"] + row["bottom"]) / 2 * dsf)
        edge = [px[x, y][:3] for x in range(img.width - 2, img.width)]
        inner = px[int((geo["pl"]["width"] - 10) * dsf), y][:3]
        frame.append(max(max(cdiff(a, b) for a in edge for b in edge),
                         max(cdiff(a, inner) for a in edge)))
    check(f"{label} 바깥 테두리도 보인다", all(v >= 8 for v in frame), str(frame))
    widths = [round(b - a, 1) for a, b in zip(row_lines[0], row_lines[0][1:])] if row_lines else []
    check(f"{label} 칸 너비가 고르다 (±1.5px)", bool(widths) and max(widths) - min(widths) <= 1.5, str(widths))


handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(APP))
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", PORT), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

# ── 1. 정적 검사 ──────────────────────────────────────────────────────
pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
main_js = (ROOT / "electron" / "main.js").read_text(encoding="utf-8")
app_js = (ROOT / "app" / "app.js").read_text(encoding="utf-8")
html = (ROOT / "app" / "index.html").read_text(encoding="utf-8")
sw = (ROOT / "app" / "sw.js").read_text(encoding="utf-8")
css = (ROOT / "app" / "styles.css").read_text(encoding="utf-8")
check("1a 버전 1.4.17 (package/main/app.js/index.html)",
      pkg["version"] == "1.4.17" and "const APP_VERSION = '1.4.17';" in main_js
      and "const APP_VERSION = '1.4.17';" in app_js and 'data-app-version="1.4.17"' in html)
check("1b 서비스워커 캐시 studymate-v25", "const CACHE = 'studymate-v25';" in sw)
check("1c 칠한 칸이 격자선을 지우지 않는다(.pl-c.on 이 선 색을 바꾸지 않음)",
      ".pl-c.on{border-right-color:var(--pl-line)}" in css)
check("1d 구간 표시가 '센 시간' 기준 (sessionSpan·creditedSec)",
      "function sessionSpan(r)" in app_js and "function creditedSec(r)" in app_js)

with sync_playwright() as p:
    browser = p.chromium.launch(args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                              locale="ko-KR", timezone_id="Asia/Seoul")
    ctx.add_init_script("localStorage.setItem('studymate.v1', %s)" % json.dumps(json.dumps(state)))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.on("console", lambda m: errors.append(f"console: {m.text}") if m.type == "error" else None)
    pg.goto(BASE)
    pg.wait_for_timeout(900)

    # ── 5) 예전 기록 표시 ─────────────────────────────────────────────
    pg.click(f'.cell[data-date="{yday_key}"]')
    pg.wait_for_timeout(350)
    head = pg.inner_text(".dd-head").replace("\n", " | ")
    subj = pg.inner_text("#ddSubj").replace("\n", " | ")
    ses = pg.inner_text("#ddSessions").replace("\n", " | ")
    legend = pg.inner_text(".pl-legend").replace("\n", " | ")
    check("5a 예전 기록: 구간이 13:04~13:08 로 보인다", "13:04~13:08" in ses, ses[:80])
    check("5b 예전 기록: 합계·칩·범례 모두 4분", head.endswith("4분 · ₩784") and "4분" in subj and "4분" in legend,
          f"{head} / {subj} / {legend}")

    # ── 2·3·4) 줄 정렬·선 색·대비 (라이트) ───────────────────────────
    geo = row_geometry(pg)
    xs = [[c["x"] for c in r["cells"]] for r in geo]
    check("2a 모든 시간 줄의 칸 경계 x 가 같다", len({tuple(x) for x in xs}) == 1, str(xs))
    bset = {c["border"] for r in geo for c in r["cells"][:-1]}
    check("3a 칸마다 오른쪽 선 색·두께가 같다 (마지막 칸은 바깥 테두리)",
          len(bset) == 1 and all(v.startswith("1px") for v in bset), str(bset))
    colors = pg.evaluate("""() => {
      const cell = document.querySelector('#ddSessions .pl-c');
      const card = document.querySelector('.day-detail');
      return { line: getComputedStyle(cell).borderRightColor,
               bg: getComputedStyle(card).backgroundColor };
    }""")
    cr = contrast(parse_rgb(colors["line"]), parse_rgb(colors["bg"]))
    check("4a 라이트 격자선 대비 ≥ 1.25", cr >= 1.25, f"{cr:.2f} ({colors['line']} / {colors['bg']})")
    planner_pixels(pg, OUT / f"v1417-legacy-light-{STAMP}.png", "라이트")
    pg.locator(".day-detail").screenshot(path=str(OUT / f"v1417-daydetail-legacy-{STAMP}.png"))

    # 다크
    pg.click("#themeBtn")
    pg.wait_for_timeout(400)
    dark = pg.evaluate("""() => {
      const cell = document.querySelector('#ddSessions .pl-c');
      const card = document.querySelector('.day-detail');
      return { line: getComputedStyle(cell).borderRightColor, bg: getComputedStyle(card).backgroundColor };
    }""")
    crd = contrast(parse_rgb(dark["line"]), parse_rgb(dark["bg"]))
    check("4b 다크 격자선 대비 ≥ 1.25", crd >= 1.25, f"{crd:.2f} ({dark['line']} / {dark['bg']})")
    planner_pixels(pg, OUT / f"v1417-legacy-dark-{STAMP}.png", "다크")
    pg.locator(".day-detail").screenshot(path=str(OUT / f"v1417-daydetail-dark-{STAMP}.png"))
    pg.click("#themeBtn")
    pg.wait_for_timeout(300)

    # ── 6) 새 기록: 구간 길이 == 시간 표시 ────────────────────────────
    pg.click(f'.cell[data-date="{today_key}"]')
    pg.wait_for_timeout(350)
    ses = pg.inner_text("#ddSessions")
    legend = pg.inner_text(".pl-legend").replace("\n", " | ")
    head = pg.inner_text(".dd-head").replace("\n", " | ")
    spans = []
    for m in re.finditer(r"(\d{2}):(\d{2})~(\d{2}):(\d{2})", ses):
        h1, m1, h2, m2 = map(int, m.groups())
        spans.append((h2 * 60 + m2) - (h1 * 60 + m1))
    want = [S1 // 60, S2 // 60, S3 // 60]        # 45 · 7 · 80 — 화면에 보이는 구간 길이
    check("6a 새 기록 세 구간이 45분·7분·80분 길이로 보인다", spans == want, f"{spans} (기대 {want})")
    check("6b 보이는 구간 길이 합 == 합계(분)", sum(spans) == int(newday["seconds"] // 60),
          f"{sum(spans)} vs {int(newday['seconds'] // 60)}")
    check("6c 합계·범례도 같은 값", "2시간 12분" in head and "52분" in legend and "1시간 20분" in legend,
          f"{head} / {legend}")
    pg.locator(".day-detail").screenshot(path=str(OUT / f"v1417-daydetail-new-{STAMP}.png"))
    pg.screenshot(path=str(OUT / f"v1417-full-light-{STAMP}.png"))
    ctx.close()

    # ── 7) 실제 타이머 1분 남짓 → 일시정지 카드 ───────────────────────
    lctx = browser.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                               locale="ko-KR", timezone_id="Asia/Seoul")
    lctx.add_init_script("localStorage.setItem('studymate.v1', %s)" % json.dumps(json.dumps(make_state({}))))
    lctx.add_init_script("localStorage.setItem('studymate.timelapse.v1', 'timeline')")
    lp = lctx.new_page()
    lp.on("pageerror", lambda e: errors.append(f"live pageerror: {e}"))
    lp.on("console", lambda m: errors.append(f"live console: {m.text}") if m.type == "error" else None)
    lp.goto(BASE)
    lp.wait_for_timeout(800)
    lp.click('[data-tab="subject"]') if lp.locator('[data-tab="subject"]').count() else None
    lp.wait_for_timeout(200)
    lp.click("#playBtn")
    lp.wait_for_timeout(62000)
    lp.click("#playBtn")
    lp.wait_for_timeout(1500)
    card = lp.inner_text("#tlCard")
    print("   카드:", card.replace("\n", " | ")[:160])
    m = re.search(r"(\d{2}):(\d{2}) ~ (\d{2}):(\d{2})", card)
    span = (int(m.group(3)) * 60 + int(m.group(4))) - (int(m.group(1)) * 60 + int(m.group(2))) if m else -1
    shown = re.search(r"(\d+)분\s*·", card)
    check("7a 일시정지 카드: 보이는 구간 길이 == 시간 표시",
          m is not None and shown is not None and span == int(shown.group(1)),
          f"{m.group(0) if m else None} / {shown.group(0) if shown else None}")
    last_sec = lp.evaluate("""() => {
      const s = JSON.parse(localStorage.getItem('studymate.v1') || '{}');
      const terms = Object.values(s.terms || {});
      let last = null;
      terms.forEach(t => ((t.days || {})[Object.keys(t.days || {}).sort().pop()] || {}).sessions && null);
      terms.forEach(t => Object.keys(t.days || {}).forEach(k => {
        ((t.days[k] || {}).sessions || []).forEach(x => { if (!last || x.e > last.e) last = x; });
      }));
      return last ? { s: last.s, e: last.e, sec: last.sec, secAsSpan: (last.e - last.s) / 1000 } : null;
    }""")
    check("7b 저장된 구간에 센 시간(sec)이 있고 s~e 와 2초 안쪽",
          bool(last_sec) and (last_sec.get("sec") or 0) > 30
          and abs(last_sec["secAsSpan"] - last_sec["sec"]) <= 2, str(last_sec))
    lp.screenshot(path=str(OUT / f"v1417-card-{STAMP}.png"))
    lp.click('[data-tl-close]')
    lp.wait_for_timeout(300)

    # ── 8) 주간 PDF 리포트 ───────────────────────────────────────────
    lp.click('button[data-nav="settings"]')
    lp.wait_for_timeout(400)
    lp.click('.set-fold-head[data-fold="record"]')
    lp.wait_for_timeout(300)
    with lctx.expect_page(timeout=8000) as pop_info:
        lp.click('[data-report="week"]')
    rp = pop_info.value
    rp.wait_for_load_state("domcontentloaded")
    rp.wait_for_timeout(800)
    rows = rp.evaluate("() => document.querySelectorAll('.wk-r').length")
    txt = rp.inner_text("body")
    check("8 주간 리포트: 플래너 격자가 그려진다", rows >= 7 and "공부 리포트" in txt, f"{rows}줄")
    rp.screenshot(path=str(OUT / f"v1417-report-week-{STAMP}.png"), full_page=True)
    rp.close()
    lctx.close()

    # ── 9) 폰 390×844 ────────────────────────────────────────────────
    mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                               has_touch=True, is_mobile=True,
                               locale="ko-KR", timezone_id="Asia/Seoul")
    mctx.add_init_script("localStorage.setItem('studymate.v1', %s)" % json.dumps(json.dumps(state)))
    mp = mctx.new_page()
    mp.on("pageerror", lambda e: errors.append(f"mobile pageerror: {e}"))
    mp.on("console", lambda mm: errors.append(f"mobile console: {mm.text}") if mm.type == "error" else None)
    mp.goto(BASE)
    mp.wait_for_timeout(900)
    mp.click(f'.cell[data-date="{today_key}"]')
    mp.wait_for_timeout(350)
    mgeo = row_geometry(mp)
    mxs = [[c["x"] for c in r["cells"]] for r in mgeo]
    overflow = mp.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check("9a 폰에서도 모든 줄의 칸 경계가 같다", len({tuple(x) for x in mxs}) == 1, str(mxs))
    check("9b 폰 가로 넘침 없음", overflow <= 1, f"{overflow}px")
    planner_pixels(mp, OUT / f"v1417-phone-{STAMP}.png", "폰")
    mp.screenshot(path=str(OUT / f"v1417-phone-full-{STAMP}.png"))
    mctx.close()

    browser.close()

check("10 콘솔 오류 0", not errors, " / ".join(errors[:4]))

print()
print("실패:", len(fails), fails if fails else "없음")
print("스크린샷:", OUT)
sys.exit(1 if fails else 0)
