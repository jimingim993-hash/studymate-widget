#!/usr/bin/env python3
"""공부메이트 v1.7.2 라이브 검수 — 배포된 GitHub Pages 에서 플래너 시간 경계선 확인

  · 라이브 data-app-version=1.7.2 · STUDYMATE_VERSION 1.7.2 · 서비스워커 캐시 studymate-v55 · styles.css 에 --pl-hour-on
  · 캘린더 → 날짜 클릭 → 10분 플래너: 라이트·다크 픽셀 검사(칠한 칸 1시간 선 · 빈 칸 분선/시간선 · 채운 색) — tools/qa-v172-local.py 와 같은 기준
  · 회귀: 1분 단위 채움 · 그날 기록 목록 · 할 일 박스 · 달력 월|년 · 내 방 · 콘솔 오류 0
  · 폰(390 터치) 다크 화면 스크린샷

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-live-v172.py [출력폴더]
"""
import importlib.util
import json
import pathlib
import sys

from PIL import Image
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("q172", str(HERE / "qa-v172-local.py"))
q = importlib.util.module_from_spec(spec)
spec.loader.exec_module(q)

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "qa-v172"
OUT.mkdir(parents=True, exist_ok=True)

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def open_live(browser, theme, width=1280, height=1000, touch=False):
    ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                              locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch, is_mobile=touch,
                              service_workers="block")
    st = q.make_state(theme)
    ctx.add_init_script(
        "try{if(!localStorage.getItem('__seeded')){"
        "localStorage.setItem('studymate.v1', %s);"
        "localStorage.setItem('__seeded','1');}}catch(e){}" % json.dumps(json.dumps(st)))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())
    pg.clock.install(time=q.FIXED)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(2600)
    if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(300)
    return ctx, pg


def run_theme(browser, theme):
    ctx, pg = open_live(browser, theme)
    ver = pg.evaluate("document.documentElement.getAttribute('data-app-version')")
    js_ver = pg.evaluate("window.STUDYMATE_VERSION || ''")
    sw_txt = pg.evaluate("() => fetch('sw.js', {cache:'no-store'}).then(r => r.text())")
    css_txt = pg.evaluate("() => fetch('styles.css', {cache:'no-store'}).then(r => r.text())")
    check(f"1[{theme}] 라이브 버전 — data-app-version=1.7.2 · STUDYMATE_VERSION=1.7.2 · sw 캐시 studymate-v55",
          ver == "1.7.2" and js_ver == "1.7.2" and "const CACHE = 'studymate-v55';" in sw_txt, (ver, js_ver))
    check(f"1[{theme}] 라이브 styles.css — --pl-hour-on · .pl-c.on::after 규칙 반영",
          "--pl-hour-on:#A8926F;" in css_txt and "--pl-hour-on:#554B3E;" in css_txt
          and ".pl-c.on::after{content:'';position:absolute;left:0;right:-1px;bottom:0;height:1px;background:var(--pl-hour-on);pointer-events:none}" in css_txt
          and ".pl-row:last-child .pl-c.on::after{display:none}" in css_txt)

    q.open_day(pg)
    views = []
    for which in ("top", "bottom"):
        img, g = q.capture_view(pg, OUT / f"live-v172-panel-{theme}-{which}.png", which)
        views.append((img, g))
    g = views[0][1]
    check(f"2[{theme}] 라이브 플래너 17줄(08~23, 00) · 숫자 라벨 줄과 맞물림",
          [r["label"] for r in g["rows"]] == [f"{h % 24:02d}" for h in range(8, 25)]
          and all(abs(r["labelTop"]) < 0.01 for r in g["rows"]))
    check(f"2[{theme}] ::after 1px 시간선 (var(--pl-hour-on)) — 채운 칸만, 빈 칸·맨아래 줄 제외",
          g["afterOn"]["h"] == "1px" and g["afterOn"]["bg"] == f"rgb({q.HOUR_ON[theme][0]}, {q.HOUR_ON[theme][1]}, {q.HOUR_ON[theme][2]})"
          and g["afterOff"]["content"] in ("none", "normal")
          and (g["afterLast"] is None or g["afterLast"].get("display") == "none"))
    q.pixel_checks(theme, views, f"live-{theme}")
    stitched = OUT / f"live-v172-planner-{theme}.png"
    okst = q.stitch_planner(views, stitched)
    check(f"2[{theme}] 라이브 플래너 전체 스크린샷 저장", okst and stitched.exists(),
          Image.open(stitched).size if stitched.exists() else None)

    # 회귀 — 1분 단위 채움 · 기록 목록 · 할 일 박스
    rows = g["rows"]
    c080 = rows[0]["cells"][0]
    check(f"3[{theme}]a 1분 단위 채움 — 08:05 칸 왼쪽 절반 비움", "transparent50%,#7FAF8F50%" in c080["style"].replace(" ", ""))
    rows_html = pg.evaluate("() => [...document.querySelectorAll('#ddSessions .ses-row')].map(r => r.innerText.replace(/\\s+/g,' ').trim())")
    check(f"3[{theme}]b 그날 기록 6줄 (14:10~15:25 수어통역 1시간 15분)", len(rows_html) == 6 and "14:10~15:25" in rows_html[4] and "1시간 15분" in rows_html[4])
    done = pg.evaluate("() => (document.querySelector('#ddSessions .pl-done') || {}).innerText || ''")
    check(f"3[{theme}]c 날짜별 할 일 박스 (📝 할 일 2개 · 끝낸 것 1개)", "📝 할 일 2개 · 끝낸 것 1개" in done)

    # 회귀 — 월|년 전환 · 내 방
    pg.evaluate("() => { document.querySelector('#panel-cal').scrollTop = 0; }")
    pg.click("#calViewSeg [data-cal-view='year']")
    pg.wait_for_timeout(450)
    yv = pg.evaluate("() => ({bars: document.querySelectorAll('#yrChart [data-yr-month]').length, title: document.querySelector('#yrTitle').textContent.trim(), shown: !document.querySelector('#calYearView').hidden})")
    check(f"3[{theme}]d 캘린더 년 보기 — 막대 12개 · 2027년", yv["shown"] and yv["bars"] == 12 and yv["title"] == "2027년", yv)
    pg.click("#calViewSeg [data-cal-view='month']")
    pg.wait_for_timeout(350)
    pg.click("#tabs [data-tab='room']")
    pg.wait_for_timeout(600)
    room = pg.evaluate("""() => { const bg = document.querySelector('#roomBg');
      return {panel: [...document.querySelectorAll('.panel.on')].map(p => p.id), room: document.querySelector('#roomStage').dataset.room,
              bgOk: bg.complete && bg.naturalWidth > 300, bar: !!document.querySelector('#roomArrangeBtn')}; }""")
    check(f"3[{theme}]e 내 방 꾸미기 — 내 방 탭 · 방 그림 로드 · 배치 꾸미기 버튼", room["panel"] == ["panel-room"] and room["bgOk"] and room["bar"], room)
    pg.screenshot(path=str(OUT / f"live-v172-room-{theme}.png"))
    ctx.close()


def run_mobile(browser):
    ctx, pg = open_live(browser, "dark", 390, 844, True)
    q.open_day(pg)
    img, g = q.capture_view(pg, OUT / "live-v172-mobile-dark-panel.png", "top")
    rows = g["rows"]
    r10 = rows[2]; filled = [c for c in r10["cells"] if c["on"]]
    hit = q.has_run(q.vband(img, g, (filled[2]["l"] + filled[2]["r"]) / 2, r10["bottom"] - 2.5, r10["bottom"] + 1.5), q.HOUR_ON["dark"], 2)
    check("4 폰 390 다크 — 줄 18px · 칠한 줄(10시) 시간선 보임 · 가로 넘침 0",
          round(rows[0]["h"]) == 18 and hit is not None and g["sw"] <= g["vw"] + 1, g["panel"])
    q.capture_view(pg, OUT / "live-v172-mobile-dark-panel2.png", "top")
    pg.screenshot(path=str(OUT / "live-v172-mobile-dark.png"))
    ctx.close()


def main(browser):
    for theme in ("light", "dark"):
        run_theme(browser, theme)
    run_mobile(browser)
    check("5 콘솔 오류 0건", len(errors) == 0, errors[:3])
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        code = main(b)
        b.close()
    sys.exit(code)
