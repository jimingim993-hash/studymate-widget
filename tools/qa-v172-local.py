#!/usr/bin/env python3
"""공부메이트 v1.7.2 검수 — 달력 아래 10분 플래너 '칠한 칸 위의 1시간 경계선' 가독성 수정

  · 버전 1.7.2 (package/app.js/index.html/electron/test-main-load) · 서비스워커 캐시 studymate-v55 · dist 단일 파일
  · CSS 최소 변경 — 색을 채운 칸(.pl-c.on) 아래 1px 에만 1시간 경계선을 겹쳐 그린다(--pl-hour-on)
    라이트 #A8926F · 다크 #554B3E, 맨아래 줄(테두리 없음)은 제외. 빈 칸의 분선·시간선 규칙은 그대로
  · 픽셀 검사(라이트·다크) — ① 칠한 칸 경계에 1시간 선이 보인다(채운 색 위에서도) ② 안 칠한 빈 칸의
    10분 분선(세로)·1시간 선(가로)이 그대로 보인다 ③ 채운 색·1분 단위 채움은 그대로
  · 시간 숫자 라벨(08..23, 00)과 시간 줄이 맞물리는지 · 라이트/다크 스크린샷 · 360/390/620/768/1280 반응형
  · 회귀 — 1분 단위 채움, 그날 기록 목록(시간·분), 날짜별 할 일 박스, 달력 월|년 전환, 내 방, 콘솔 오류 0

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-v172-local.py [출력폴더]
"""
import json
import pathlib
import re
import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "qa-v172"
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8812
FIXED = "2027-01-02T16:00:00"
WAGE = 10320
DAY = "2027-01-02"
KST = timezone(timedelta(hours=9))

HOUR_ON = {"light": (168, 146, 111), "dark": (85, 75, 62)}      # --pl-hour-on
PL_LINE = {"light": (217, 201, 178), "dark": (85, 75, 62)}      # --pl-line
FILL = {"s1": (127, 175, 143), "s2": (227, 162, 122), "s3": (142, 167, 217)}   # #7FAF8F · #E3A27A · #8EA7D9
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
    mk_rec("s3", "일본어", ms(22, 40), ms(0, 30, "2027-01-03")),   # 자정 넘어 00:30 까지 (공부일은 01-02)
]


def make_state(theme="light", mode="general"):
    subs = [
        {"id": "s1", "name": "청소년문제론", "created": 1, "todos": []},
        {"id": "s2", "name": "수어통역", "created": 2, "todos": []},
        {"id": "s3", "name": "일본어", "created": 3, "todos": []},
    ]
    total = sum(x["sec"] for x in SESSIONS)
    earned = sum(round(x["sec"] * WAGE / 3600) for x in SESSIONS)
    bysub = {}
    for x in SESSIONS:
        b = bysub.setdefault(x["sid"], {"name": x["n"], "seconds": 0, "earned": 0})
        b["seconds"] += x["sec"]
        b["earned"] += round(x["sec"] * WAGE / 3600)
    todo_log = [
        {"id": "td1", "t": "청소년문제론 1강 정리", "s": "청소년문제론", "done": True, "at": 1, "doneAt": 2},
        {"id": "td2", "t": "일본어 단어 20개", "s": "일본어", "done": False, "at": 1, "doneAt": 0},
    ]
    st = {
        "version": 2, "updatedAt": int(time.time() * 1000),
        "settings": {"wage": WAGE, "goalHours": 3, "theme": theme, "character": "doodleDog",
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
                             "firstStart": "08:05", "subjects": bysub, "sessions": SESSIONS,
                             "todoLog": todo_log},
                       "2027-01-05": {"seconds": 600, "earned": 1720, "memo": "", "events": [],
                                      "firstStart": "10:00", "subjects": {"s1": {"name": "청소년문제론", "seconds": 600, "earned": 1720}},
                                      "sessions": [mk_rec("s1", "청소년문제론", ms(10, 0, "2027-01-05"), ms(10, 10, "2027-01-05"))]},
                   }},
        },
        "activeTerm": "t2", "memos": [], "goals": [],
        "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""},
        "pomo": {"day": DAY, "phase": "focus", "left": 1500, "sets": 0, "at": 1},
        "alerts": [], "alertsDel": {},
        "room": {"setupDone": True, "followMode": True, "roomByMode": {}, "customRoom": "",
                 "purchased": {}, "placed": {}, "at": 1000},
    }
    return st


def static_checks():
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    js = (APP / "app.js").read_text(encoding="utf-8")
    html = (APP / "index.html").read_text(encoding="utf-8")
    css = (APP / "styles.css").read_text(encoding="utf-8")
    sw = (APP / "sw.js").read_text(encoding="utf-8")
    main_js = (ROOT / "electron" / "main.js").read_text(encoding="utf-8")
    tml = (ROOT / "tools" / "test-main-load.mjs").read_text(encoding="utf-8")
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    dist = (ROOT / "dist" / "공부메이트_위젯.html").read_text(encoding="utf-8")
    check("1a 버전 1.7.2 (package/app.js/index.html/electron/test-main-load)",
          pkg["version"] == "1.7.2" and "const APP_VERSION = '1.7.2';" in js
          and 'data-app-version="1.7.2"' in html and "const APP_VERSION = '1.7.2';" in main_js
          and "const APP_VERSION = '1.7.2';" in tml and "StudyMate · v1.7.2" in html)
    check("1b 서비스워커 캐시 studymate-v55", "const CACHE = 'studymate-v55';" in sw)
    check("1c CSS — --pl-hour-on 라이트 #A8926F · 다크 #554B3E (기존 격자선 색은 그대로)",
          "--pl-hour-on:#A8926F;" in css and "--pl-hour-on:#554B3E;" in css
          and "--pl-line:#D9C9B2;" in css and "--pl-line2:#C4B096;" in css
          and "--pl-line:#554B3E;" in css and "--pl-line2:#6B5F4E;" in css)
    check("1d CSS — 채운 칸(.pl-c.on) 아래 1px 만 덧그리고 맨아래 줄은 제외",
          ".pl-c.on{position:relative}" in css
          and ".pl-c.on::after{content:'';position:absolute;left:0;right:-1px;bottom:0;height:1px;background:var(--pl-hour-on);pointer-events:none}" in css
          and ".pl-row .pl-c:last-child.on::after{right:0}" in css
          and ".pl-row:last-child .pl-c.on::after{display:none}" in css)
    check("1e CSS — 빈 칸 분선·시간선 규칙 그대로 (행 border-bottom · 칸 border-right · background-clip)",
          ".pl-row{display:grid;grid-template-columns:22px repeat(6,1fr);height:15px;border-bottom:1px solid var(--pl-line)}" in css
          and ".pl-c{display:block;background-clip:padding-box;border-right:1px solid var(--pl-line)}" in css
          and ".pl-c.on{border-right-color:var(--pl-line)}" in css
          and ".pl-row .pl-c:last-child{border-right:0}" in css)
    check("1f 플래너 JS 렌더(plannerHtml·cellBg·plannerCells)는 바뀌지 않음 — CSS만으로 수정",
          "function plannerHtml(key, opts)" in js and "function cellBg(cell)" in js
          and "function plannerCells(key, list)" in js
          and "background-image:linear-gradient(to right,${stops.join(',')})" in js)
    check("1g README v1.7.2 항목 · exe 파일 이름 1.7.2",
          "v1.7.2" in readme and "StudyMate-Widget-1.7.2-portable.exe" in readme and "StudyMate-Setup-1.7.2.exe" in readme)
    check("1h dist 단일 파일 재빌드 — 1.7.2 · --pl-hour-on 포함",
          'data-app-version="1.7.2"' in dist and "--pl-hour-on:#A8926F;" in dist
          and ".pl-c.on::after{" in dist and "const APP_VERSION = '1.7.2';" in dist)


def open_state(browser, theme, width=1280, height=1000, touch=False, fixed=FIXED):
    ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                              locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch, is_mobile=touch,
                              service_workers="block")
    st = make_state(theme)
    ctx.add_init_script(
        "try{if(!localStorage.getItem('__seeded')){"
        "localStorage.setItem('studymate.v1', %s);"
        "localStorage.setItem('__seeded','1');}}catch(e){}" % json.dumps(json.dumps(st)))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())
    pg.clock.install(time=fixed)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="load")
    pg.wait_for_timeout(1300)
    if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(300)
    return ctx, pg


def open_day(pg, day=DAY):
    pg.click("#tabs [data-tab='cal']")
    pg.wait_for_timeout(400)
    pg.click(f"#calGrid [data-date='{day}']")
    pg.wait_for_timeout(500)


GEOM_JS = """(which) => {
  const p = document.querySelector('#panel-cal');
  const pl = document.querySelector('#ddSessions .pl');
  if (!pl) return null;
  const pr = p.getBoundingClientRect(), er = pl.getBoundingClientRect();
  if (which === 'top') p.scrollTop = Math.round(p.scrollTop + (er.top - pr.top) - 4);
  else if (which === 'bottom') p.scrollTop = Math.round(p.scrollTop + (er.bottom - pr.bottom) + 4);
  else if (typeof which === 'number') p.scrollTop = which;
  const pr2 = p.getBoundingClientRect(), b = pl.getBoundingClientRect();
  const rows = [...pl.querySelectorAll('.pl-row')].map(r => {
    const rb = r.getBoundingClientRect(); const h = r.querySelector('.pl-h');
    return { label: h.textContent.trim(), top: rb.top, bottom: rb.bottom, h: rb.height,
      labelTop: h.getBoundingClientRect().top - rb.top, labelH: h.getBoundingClientRect().height,
      cells: [...r.querySelectorAll('.pl-c')].map((c, i) => { const cb = c.getBoundingClientRect();
        return { i, on: c.classList.contains('on'), l: cb.left, r: cb.right, t: cb.top, b: cb.bottom,
                 style: c.getAttribute('style') || '', title: c.getAttribute('title') || '' }; }) };
  });
  const cs = el => el ? getComputedStyle(el, '::after') : null;
  const onCell = pl.querySelector('.pl-c.on'), offCell = pl.querySelector('.pl-c:not(.on)');
  const lastRow = pl.querySelector('.pl-row:last-child'); const lastOn = lastRow && lastRow.querySelector('.pl-c.on');
  return {
    panel: { x: pr2.left, y: pr2.top, w: pr2.width, h: pr2.height, st: p.scrollTop, sh: p.scrollHeight, ch: p.clientHeight },
    pl: { top: b.top, bottom: b.bottom, left: b.left, right: b.right, w: b.width, h: b.height },
    rows,
    afterOn: onCell ? { content: cs(onCell).content, bg: cs(onCell).backgroundColor, h: cs(onCell).height,
                        pos: cs(onCell).position, pe: cs(onCell).pointerEvents, bottom: cs(onCell).bottom } : null,
    afterOff: offCell ? { content: cs(offCell).content } : null,
    afterLast: lastOn ? { content: cs(lastOn).content, display: cs(lastOn).display } : null,
    hourOn: getComputedStyle(document.documentElement).getPropertyValue('--pl-hour-on').trim(),
    plLine: getComputedStyle(document.documentElement).getPropertyValue('--pl-line').trim(),
    vw: innerWidth, sw: document.documentElement.scrollWidth,
  };
}"""


def capture_view(pg, path, which):
    """패널을 which 위치로 스크롤하고 패널 보이는 영역을 캡처 → (PIL 이미지, geom)."""
    geom = pg.evaluate(GEOM_JS, which)
    pg.wait_for_timeout(120)
    geom = pg.evaluate(GEOM_JS, "none")
    clip = {"x": geom["panel"]["x"], "y": geom["panel"]["y"], "width": geom["panel"]["w"], "height": geom["panel"]["h"]}
    pg.screenshot(path=str(path), clip=clip)
    return Image.open(path).convert("RGB"), geom


def near(c1, c2, tol=10):
    return all(abs(a - b) <= tol for a, b in zip(c1, c2))


def lum(c):
    def f(v):
        v = v / 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])


def sample(im, geom, vx, vy, dsf=2):
    x = int(round((vx - geom["panel"]["x"]) * dsf))
    y = int(round((vy - geom["panel"]["y"]) * dsf))
    x = min(im.width - 1, max(0, x)); y = min(im.height - 1, max(0, y))
    return im.getpixel((x, y))


def vband(im, geom, vx, y_css_lo, y_css_hi, dsf=2):
    """뷰포트 x 의 세로 픽셀 줄 — 뷰포트 y [lo, hi] (css)."""
    x = min(im.width - 1, max(0, int(round((vx - geom["panel"]["x"]) * dsf))))
    y0 = max(0, int(round((y_css_lo - geom["panel"]["y"]) * dsf)))
    y1 = min(im.height - 1, int(round((y_css_hi - geom["panel"]["y"]) * dsf)))
    return [(y, im.getpixel((x, y))) for y in range(y0, y1 + 1)]


def hband(im, geom, vx_lo, vx_hi, vy, dsf=2):
    y = min(im.height - 1, max(0, int(round((vy - geom["panel"]["y"]) * dsf))))
    x0 = max(0, int(round((vx_lo - geom["panel"]["x"]) * dsf)))
    x1 = min(im.width - 1, int(round((vx_hi - geom["panel"]["x"]) * dsf)))
    return [im.getpixel((x, y)) for x in range(x0, x1 + 1)]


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
    """채운 칸에서 실제로 색이 칠해진 쪽의 x — 부분 채움 칸(08:05→오른쪽 절반, 15:20→왼쪽 절반)을 피한다."""
    st = c["style"].replace(" ", "")
    w = c["r"] - c["l"]
    if st.startswith("background-image:linear-gradient(toright,transparent"):
        return c["l"] + w * 0.8
    if ",transparent" in st:
        return c["l"] + w * 0.2
    return c["l"] + w * 0.5


def row_visible(g, ri, pad=3):
    r = g["rows"][ri]
    return r["top"] >= g["panel"]["y"] + pad and r["bottom"] <= g["panel"]["y"] + g["panel"]["h"] - pad


def stitch_planner(views, out_path):
    """위/아래 두 스크롤 뷰에서 플래너 전체를 이어 붙인다 (한 뷰에 다 보이면 그대로 잘라 저장)."""
    for img, g in views:
        if g["pl"]["top"] >= g["panel"]["y"] - 0.01 and g["pl"]["bottom"] <= g["panel"]["y"] + g["panel"]["h"] + 0.01:
            x0 = int(round((g["pl"]["left"] - g["panel"]["x"]) * 2)); x1 = int(round((g["pl"]["right"] - g["panel"]["x"]) * 2))
            y0 = int(round((g["pl"]["top"] - g["panel"]["y"]) * 2)); y1 = int(round((g["pl"]["bottom"] - g["panel"]["y"]) * 2))
            img.crop((x0, y0, x1, y1)).save(out_path)
            return True
    top_img, tg = views[0]; bot_img, bg = views[-1]
    seam = None
    for k in range(len(tg["rows"]) - 1):
        b = tg["rows"][k]["bottom"]
        if tg["rows"][k]["top"] >= tg["panel"]["y"] + 1 and b <= tg["panel"]["y"] + tg["panel"]["h"] - 1:
            # 같은 경계가 아래 뷰에도 (그 아래 줄이) 보여야
            b2 = bg["rows"][k]["bottom"]
            if b2 >= bg["panel"]["y"] + 1 and bg["rows"][k + 1]["bottom"] <= bg["panel"]["y"] + bg["panel"]["h"] - 1:
                seam = (k, b, b2); break
    if seam is None:
        return False
    k, b_top, b_bot = seam
    x0 = int(round((tg["pl"]["left"] - tg["panel"]["x"]) * 2)); x1 = int(round((tg["pl"]["right"] - tg["panel"]["x"]) * 2))
    t_y0 = int(round((tg["pl"]["top"] - tg["panel"]["y"]) * 2)); t_y1 = int(round((b_top - tg["panel"]["y"]) * 2))
    b_y0 = int(round((b_bot - bg["panel"]["y"]) * 2)); b_y1 = int(round((bg["pl"]["bottom"] - bg["panel"]["y"]) * 2))
    part1 = top_img.crop((x0, t_y0, x1, t_y1)); part2 = bot_img.crop((x0, b_y0, x1, b_y1))
    out = Image.new("RGB", (part1.width, part1.height + part2.height))
    out.paste(part1, (0, 0)); out.paste(part2, (0, part1.height))
    out.save(out_path)
    return True


def pixel_checks(theme, views, tag):
    """views: [(img, geom), ...] — 각 줄이 온전히 보이는 뷰에서 픽셀을 읽는다."""
    hour_col = HOUR_ON[theme]; line_col = PL_LINE[theme]
    n_any = len(views[0][1]["rows"])
    bad = {"hour": [], "hour_join": [], "above_fill": [], "below_row": [], "empty_hour": [], "empty_min": [], "fill": []}
    n = {"hour": 0, "join": 0, "empty_hour": 0, "empty_min": 0, "fill": 0}
    for ri in range(n_any):
        for img, g in views:
            if row_visible(g, ri):
                break
        else:
            bad["empty_hour"].append(("row-not-visible", ri)); continue
        row = g["rows"][ri]; last = ri == n_any - 1
        filled = [c for c in row["cells"] if c["on"]]
        if not last and filled:
            for c in filled:
                cx = filled_x(c)
                col = vband(img, g, cx, row["bottom"] - 2.5, row["bottom"] + 1.5)
                hit = has_run(col, hour_col, 2)
                n["hour"] += 1
                if not hit:
                    bad["hour"].append((row["label"], c["i"], [p for _, p in col]))
                    continue
                # 선 위(칸 안쪽)는 채운 색 그대로 — 선이 맨 아래 1px 만 차지
                p_above = sample(img, g, cx, row["bottom"] - 2.5)
                if not any(near(p_above, colr, 16) for colr in FILL.values()):
                    bad["above_fill"].append((row["label"], c["i"], p_above))
                # 선 아래(다음 줄 첫 픽셀)는 다음 줄 색/빈 배경 그대로
                if ri + 1 < n_any:
                    nxt = g["rows"][ri + 1]["cells"][c["i"]]
                    bx = filled_x(nxt) if nxt["on"] else (nxt["l"] + nxt["r"]) / 2
                    p_below = sample(img, g, bx, row["bottom"] + 1.5)
                    if nxt["on"]:
                        if not any(near(p_below, colr, 16) for colr in FILL.values()):
                            bad["below_row"].append((row["label"], c["i"], p_below))
                    else:
                        if not near(p_below, CARD_BG[theme], 18):
                            bad["below_row"].append((row["label"], c["i"], p_below))
            # 채운 칸 사이 10분 경계에서도 시간선이 끊기지 않는지
            for c in filled:
                if c["i"] >= 5:
                    continue
                if not row["cells"][c["i"] + 1]["on"]:
                    continue
                n["join"] += 1
                col = vband(img, g, c["r"] - 0.5, row["bottom"] - 2.5, row["bottom"] + 1.5)
                if not has_run(col, hour_col, 2):
                    bad["hour_join"].append((row["label"], c["i"], [p for _, p in col]))
        elif not last:
            c = row["cells"][3]; cx = (c["l"] + c["r"]) / 2
            col = vband(img, g, cx, row["bottom"] - 2.5, row["bottom"] + 1.5)
            n["empty_hour"] += 1
            if not has_run(col, line_col, 2):
                bad["empty_hour"].append((row["label"], [p for _, p in col]))
            mid = (row["top"] + row["bottom"]) / 2
            # 빈 칸의 10분 분선(세로 border-right) — 칸 오른쪽 끝 근처 가로 띠에서 찾기
            for cc in row["cells"][:5]:
                n["empty_min"] += 1
                hb = hband(img, g, cc["r"] - 1.6, cc["r"] + 0.6, mid)
                if not any(near(p, line_col, 10) for p in hb):
                    bad["empty_min"].append((row["label"], cc["i"], "min", hb))
                # 칸 안쪽은 빈 배경 그대로
                pb = sample(img, g, cc["l"] + (cc["r"] - cc["l"]) * 0.5, mid)
                if not near(pb, CARD_BG[theme], 14):
                    bad["empty_min"].append((row["label"], cc["i"], "bg", pb))
        # 채운 칸 안쪽 색 — 꽉 채운 칸만
        for c in filled:
            st = c["style"].replace(" ", "")
            if not re.fullmatch(r"background-image:linear-gradient\(toright,#[0-9A-Fa-f]{6}0%,#[0-9A-Fa-f]{6}100%\)", st):
                continue
            mid = (row["top"] + row["bottom"]) / 2
            pp = sample(img, g, (c["l"] + c["r"]) / 2, mid)
            n["fill"] += 1
            if not any(near(pp, colr, 12) for colr in FILL.values()):
                bad["fill"].append((row["label"], c["i"], pp))
    check(f"2[{theme}]a 칠한 줄 — 채운 칸 위 1시간 경계 {n['hour']}곳 모두 --pl-hour-on {hour_col}",
          n["hour"] >= 40 and not bad["hour"], bad["hour"][:2])
    check(f"2[{theme}]b 시간 경계선은 맨 아래 1px 만 — 위쪽은 채운 과목 색({n['hour']}곳) · 아래쪽은 다음 줄 색 그대로",
          not bad["above_fill"] and not bad["below_row"], (bad["above_fill"][:2], bad["below_row"][:2]))
    check(f"2[{theme}]c 채운 칸 사이 10분 경계 {n['join']}곳에서도 1시간 선이 끊기지 않음",
          n["join"] >= 25 and not bad["hour_join"], bad["hour_join"][:2])
    check(f"2[{theme}]d 빈 줄 — 1시간 경계선 {n['empty_hour']}줄 모두 --pl-line {line_col} 그대로",
          n["empty_hour"] >= 5 and not bad["empty_hour"], bad["empty_hour"][:2])
    check(f"2[{theme}]e 빈 칸 — 10분 분선 {n['empty_min']}곳 모두 --pl-line 그대로 · 칸 안쪽은 빈 배경",
          n["empty_min"] >= 30 and not bad["empty_min"], bad["empty_min"][:2])
    check(f"2[{theme}]f 채운 칸 안쪽 {n['fill']}곳 과목 색 그대로 (색·채움 변경 없음)", n["fill"] >= 20 and not bad["fill"], bad["fill"][:2])


def run_desktop(browser, theme):
    ctx, pg = open_state(browser, theme, 1280, 1000)
    open_day(pg)
    views = []
    for which in ("top", "bottom"):
        img, g = capture_view(pg, OUT / f"v172-panel-{theme}-{which}.png", which)
        views.append((img, g))
    g = views[0][1]
    check(f"2[{theme}]0 캘린더 → 날짜 클릭 → 10분 플래너 17줄(08~23, 00) · 숫자 라벨이 줄과 맞물림",
          g is not None and [r["label"] for r in g["rows"]] == [f"{h % 24:02d}" for h in range(8, 25)]
          and all(abs(r["labelTop"]) < 0.01 and abs(r["labelH"] - r["h"]) < 0.01 for r in g["rows"])
          and all(abs(r["bottom"] - r["top"] - g["rows"][0]["h"]) < 0.01 for r in g["rows"]),
          None if not g else [r["label"] for r in g["rows"]])
    check(f"2[{theme}]1 ::after — 채운 칸에만 1px 시간선(var(--pl-hour-on)) · 빈 칸엔 없음 · 맨아래 줄 제외",
          g["afterOn"]["content"] not in ("none", "normal", "") and g["afterOn"]["h"] == "1px"
          and g["afterOn"]["bg"] == f"rgb({HOUR_ON[theme][0]}, {HOUR_ON[theme][1]}, {HOUR_ON[theme][2]})"
          and g["afterOn"]["pe"] == "none" and g["afterOff"]["content"] in ("none", "normal")
          and (g["afterLast"] is None or g["afterLast"]["content"] in ("none", "normal")
               or g["afterLast"].get("display") == "none"),
          (g["afterOn"], g["afterOff"], g["afterLast"]))
    pixel_checks(theme, views, theme)
    top_img, tg = views[0]
    # 플래너 전체 이어 붙인 그림 (위/아래 뷰에서)
    stitched = OUT / f"v172-planner-{theme}.png"
    okst = stitch_planner(views, stitched)
    check(f"2[{theme}]2 플래너 전체 이어 붙인 스크린샷 저장", okst and stitched.exists() and Image.open(stitched).height >= 500,
          Image.open(stitched).size if stitched.exists() else None)

    # ── 회귀: 1분 단위 채움 — 08:05 칸 왼쪽 50% 비움 / 14:10 칸 꽉 참 / 15:20 칸 왼쪽 절반 ──
    rows = g["rows"]
    c080 = rows[0]["cells"][0]; c141 = rows[6]["cells"][1]; c152 = rows[7]["cells"][2]
    s080 = c080["style"].replace(" ", ""); s141 = c141["style"].replace(" ", ""); s152 = c152["style"].replace(" ", "")
    check(f"3[{theme}]a 플래너 1분 단위 채움 유지 — 08:05 칸 왼쪽 50% 비움 · 14:10 칸 꽉 참 · 15:20 칸 왼쪽 절반만",
          "transparent50%,#7FAF8F50%" in s080 and "08:00" in c080["title"] and "5분" in c080["title"]
          and s141 == "background-image:linear-gradient(toright,#E3A27A0%,#E3A27A100%)" and "14:10" in c141["title"]
          and "#E3A27A0%,#E3A27A50%,transparent50%" in s152 and "15:20" in c152["title"],
          (s080[:70], s141[:60], s152[:70]))
    # 기록 목록·할 일 박스가 보이게 아래로 스크롤해서 캡처
    pg.evaluate("""() => { const p = document.querySelector('#panel-cal'), t = document.querySelector('#ddSessions .pl-legend');
      if (t) p.scrollTop = Math.round(p.scrollTop + (t.getBoundingClientRect().top - p.getBoundingClientRect().top) - 8); }""")
    pg.wait_for_timeout(150)
    box = pg.evaluate("""() => { const p = document.querySelector('#panel-cal').getBoundingClientRect();
      return {x:p.left, y:p.top, width:p.width, height:p.height}; }""")
    pg.screenshot(path=str(OUT / f"v172-day-{theme}-list.png"), clip=box)
    rows_html = pg.evaluate("""() => [...document.querySelectorAll('#ddSessions .ses-row')].map(r => r.innerText.replace(/\\s+/g,' ').trim())""")
    check(f"3[{theme}]b 그날 기록 6줄 — 시간·과목·분 그대로 (14:10~15:25 수어통역 1시간 15분)",
          len(rows_html) == 6 and "14:10~15:25" in rows_html[4] and "수어통역" in rows_html[4]
          and "1시간 15분" in rows_html[4] and "08:05~09:00" in rows_html[0], rows_html[:2])
    done = pg.evaluate("() => (document.querySelector('#ddSessions .pl-done') || {}).innerText || ''")
    check(f"3[{theme}]c 날짜별 할 일 박스 — 📝 할 일 2개 · 끝낸 것 1개 (그날 todoLog 그대로)",
          "📝 할 일 2개 · 끝낸 것 1개" in done and "청소년문제론 1강 정리" in done and "일본어 단어 20개" in done,
          done.replace("\n", " ")[:80])

    # ── 회귀: 캘린더 월|년 전환 ──
    pg.evaluate("() => { document.querySelector('#panel-cal').scrollTop = 0; }")
    pg.click("#calViewSeg [data-cal-view='year']")
    pg.wait_for_timeout(450)
    yv = pg.evaluate("""() => ({monthHidden: document.querySelector('#calMonthView').hidden,
      yearShown: !document.querySelector('#calYearView').hidden,
      bars: document.querySelectorAll('#yrChart [data-yr-month]').length,
      title: document.querySelector('#yrTitle').textContent.trim()})""")
    pg.screenshot(path=str(OUT / f"v172-year-{theme}.png"))
    check(f"3[{theme}]d 캘린더 월|년 — 년 보기 1~12월 막대 12개 · 2027년",
          yv["monthHidden"] and yv["yearShown"] and yv["bars"] == 12 and yv["title"] == "2027년", yv)
    pg.click("#calViewSeg [data-cal-view='month']")
    pg.wait_for_timeout(400)
    back = pg.evaluate("() => !document.querySelector('#calMonthView').hidden && document.querySelector('#calYearView').hidden")
    check(f"3[{theme}]e 월 보기로 복귀", back)

    # ── 회귀: 내 방 꾸미기 ──
    pg.click("#tabs [data-tab='room']")
    pg.wait_for_timeout(500)
    room = pg.evaluate("""() => { const bg = document.querySelector('#roomBg');
      return {panel: [...document.querySelectorAll('.panel.on')].map(p => p.id),
              room: document.querySelector('#roomStage').dataset.room,
              bg: bg.getAttribute('src') || '', bgOk: bg.complete && bg.naturalWidth > 300,
              bar: !!document.querySelector('#roomArrangeBtn')}; }""")
    pg.screenshot(path=str(OUT / f"v172-room-{theme}.png"))
    check(f"3[{theme}]f 내 방 꾸미기 — 내 방 탭 · room-general.webp 로드 · 배치 꾸미기 버튼",
          room["panel"] == ["panel-room"] and room["room"] == "general" and "room-general.webp" in room["bg"]
          and room["bgOk"] and room["bar"], room)

    # ── 다른 날(01-05, 10:00~10:10)도 같은 규칙 ──
    pg.click("#tabs [data-tab='cal']")
    pg.wait_for_timeout(350)
    open_day(pg, "2027-01-05")
    g2 = pg.evaluate(GEOM_JS, "top")
    check(f"3[{theme}]g 다른 날(01-05, 10:00~10:10) 플래너 — 2줄 · 칠한 칸 시간선 적용",
          g2 is not None and len(g2["rows"]) == 2 and g2["afterOn"] is not None, None if not g2 else len(g2["rows"]))
    ctx.close()


def run_width(browser, theme, width, height, touch, name):
    ctx, pg = open_state(browser, theme, width, height, touch)
    open_day(pg)
    img, g = capture_view(pg, OUT / f"v172-{name}-{theme}-panel.png", "top")
    img2, g2 = capture_view(pg, OUT / f"v172-{name}-{theme}-panel2.png", "bottom")
    rows = g["rows"]
    r10 = rows[2]; filled = [c for c in r10["cells"] if c["on"]]
    hit_hour = None
    if filled and row_visible(g, 2):
        c = filled[2]
        hit_hour = has_run(vband(img, g, (c["l"] + c["r"]) / 2, r10["bottom"] - 2.5, r10["bottom"] + 1.5), HOUR_ON[theme], 2)
    r2 = g2["rows"]
    hit_line = None; p_min = None
    for ri, rr in enumerate(r2):
        if not [c for c in rr["cells"] if c["on"]] and ri < len(r2) - 1 and row_visible(g2, ri):
            c = rr["cells"][3]; mid = (rr["top"] + rr["bottom"]) / 2
            hit_line = has_run(vband(img2, g2, (c["l"] + c["r"]) / 2, rr["bottom"] - 2.5, rr["bottom"] + 1.5), PL_LINE[theme], 2)
            hb = hband(img2, g2, c["r"] - 1.6, c["r"] + 0.6, mid)
            p_min = next((p for p in hb if near(p, PL_LINE[theme], 10)), None)
            break
    cellw = [round(c["r"] - c["l"], 1) for c in rows[2]["cells"]]
    good = (g["sw"] <= g["vw"] + 1 and g["pl"]["right"] <= width + 1 and len(rows) == 17
            and max(cellw) - min(cellw) < 1.5 and hit_hour is not None and hit_line is not None
            and p_min is not None and g["afterOn"]["h"] == "1px"
            and g["afterOn"]["bg"] == f"rgb({HOUR_ON[theme][0]}, {HOUR_ON[theme][1]}, {HOUR_ON[theme][2]})")
    check(f"4 {name} {theme} — 가로 넘침 0 · 줄 {round(rows[0]['h'])}px · 칸 폭 {cellw[0]}px×6 · "
          f"칠한 줄 시간선 {hit_hour is not None} · 빈 줄 시간선 {hit_line is not None} · 빈 분선 {p_min} · 라벨 {rows[0]['label']}..{rows[-1]['label']}",
          good, {"panel": g["panel"], "pl": g["pl"], "avgRowH": rows[0]["h"]})

    # 플래너가 한 화면에 다 보이면(긴 폰) 전체 그림도 저장
    if g["pl"]["bottom"] <= g["panel"]["y"] + g["panel"]["h"] and g["pl"]["top"] >= g["panel"]["y"]:
        x0 = int(round((g["pl"]["left"] - g["panel"]["x"]) * 2)); x1 = int(round((g["pl"]["right"] - g["panel"]["x"]) * 2))
        y0 = int(round((g["pl"]["top"] - g["panel"]["y"]) * 2)); y1 = int(round((g["pl"]["bottom"] - g["panel"]["y"]) * 2))
        img.crop((x0, y0, x1, y1)).save(OUT / f"v172-{name}-{theme}-pl.png")
    # 전체 화면 그림은 마지막에 (캡처 도중 스크롤·치수가 흔들리지 않게 맨 끝에서)
    capture_view(pg, OUT / f"v172-{name}-{theme}-panel3.png", "top")
    pg.screenshot(path=str(OUT / f"v172-{name}-{theme}.png"))
    ctx.close()


def main(browser):
    static_checks()
    handler = lambda *a, **k: SimpleHTTPRequestHandler(*a, directory=str(APP), **k)
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    for theme in ("light", "dark"):
        run_desktop(browser, theme)

    # 반응형 — 폰(390 터치) · 좁은 폰(360) · 좁은 PC(620) · 갤탭 가로(768) · PC(1280) · 긴 폰(390×1400, 플래너 전체)
    run_width(browser, "light", 390, 844, True, "mobile390")
    run_width(browser, "dark", 390, 844, True, "mobile390")
    run_width(browser, "light", 360, 780, True, "mobile360")
    run_width(browser, "light", 620, 900, False, "pc620")
    run_width(browser, "light", 768, 1024, True, "tablet768")
    run_width(browser, "light", 1280, 1000, False, "pc1280")
    run_width(browser, "dark", 1280, 1000, False, "pc1280")
    run_width(browser, "light", 390, 1400, True, "mobileTall")
    run_width(browser, "dark", 390, 1400, True, "mobileTall")

    check("5 콘솔 오류 0건", len(errors) == 0, errors[:3])
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        code = main(b)
        b.close()
    sys.exit(code)
