#!/usr/bin/env python3
"""공부메이트 v1.7.3 라이브 검수 — 배포된 GitHub Pages 에서 최저시급 10,700원 · 갤탭 할 일 등록 확인

  · 라이브 data-app-version=1.7.3 · STUDYMATE_VERSION 1.7.3 · sw 캐시 studymate-v56
  · 새 방문 기본 시급 ₩10,700 · 설정 안내 '2027년 최저시급은 10,700원이에요.'
  · 옛 기본값(10,320원, wageRev 없음) 저장 → 10,700원 한 번 자동 변경 · 과거 기록·저금통 그대로 · 사용자 지정 15,000원 유지
  · 갤탭 1280×800 터치: ＋ 탭 · 안드로이드 IME Enter(keydown 229→compositionend→keyup) · 조합 stuck ＋ 탭 → 등록·저장
  · v1.7.2 플래너 시간 경계선 회귀 없음(라이트·다크 ::after + 픽셀) · 콘솔 오류 0
  · 라이브 스크린샷: qa-v173/live-v173-main.png · live-v173-settings-wage.png · live-v173-tablet-todo.png

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-live-v173.py [출력폴더]
"""
import importlib.util
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("q173", str(HERE / "qa-v173-local.py"))
q = importlib.util.module_from_spec(spec)
spec.loader.exec_module(q)

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "qa-v173"
OUT.mkdir(parents=True, exist_ok=True)

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def open_live(browser, theme="light", width=1280, height=1000, touch=False, mobile=False, ua=None, state=None):
    kw = dict(viewport={"width": width, "height": height}, device_scale_factor=2, locale="ko-KR",
              timezone_id="Asia/Seoul", has_touch=touch, is_mobile=mobile, service_workers="block")
    if ua:
        kw["user_agent"] = ua
    ctx = browser.new_context(**kw)
    if state is not None:
        ctx.add_init_script(
            "try{if(!localStorage.getItem('__seeded')){"
            "localStorage.setItem('studymate.v1', %s);"
            "localStorage.setItem('__seeded','1');}}catch(e){}" % json.dumps(json.dumps(state)))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())
    pg.clock.install(time=q.FIXED)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(2600)
    if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(350)
    return ctx, pg


def main(browser):
    # 1) 라이브 소스·버전
    ctx, pg = open_live(browser, "light")
    ver = pg.evaluate("document.documentElement.getAttribute('data-app-version')")
    js_ver = pg.evaluate("window.STUDYMATE_VERSION || ''")
    sw_txt = pg.evaluate("() => fetch('sw.js', {cache:'no-store'}).then(r => r.text())")
    app_js = pg.evaluate("() => fetch('app.js', {cache:'no-store'}).then(r => r.text())")
    manifest = pg.evaluate("() => fetch('manifest.webmanifest', {cache:'no-store'}).then(r => r.text())")
    check("1a 라이브 버전 — data-app-version=1.7.3 · STUDYMATE_VERSION=1.7.3 · sw studymate-v56",
          ver == "1.7.3" and js_ver == "1.7.3" and "const CACHE = 'studymate-v56';" in sw_txt, (ver, js_ver))
    check("1b 라이브 app.js — WAGE_DEFAULT 10700 · 2027년 최저시급 안내 · 할 일 등록 수정 포함",
          "const WAGE_DEFAULT = 10700;" in app_js and "2027년 최저시급은 10,700원이에요." in app_js
          and "function submitTodoForm(form)" in app_js and "const touchIme = (() => {" in app_js)
    check("1c 라이브 manifest — 2027년 최저시급", "2027년 최저시급" in manifest and "2026년" not in manifest)

    # 2) 새 방문 기본 10,700원 + 설정 안내 + 스크린샷
    line = pg.evaluate("() => document.querySelector('#wageLine').textContent")
    st = q.state_of(pg)
    check("2a 라이브 새 방문 — 저장 시급 10700 · wageRev 2027 · 카드에 시급 ₩10,700",
          st["settings"]["wage"] == 10700 and st["settings"].get("wageRev") == 2027 and "시급 ₩10,700" in line,
          (st["settings"].get("wage"), line))
    pg.screenshot(path=str(OUT / "live-v173-main.png"))
    q.open_settings_time_fold(pg)
    info = pg.evaluate("() => ({val: document.querySelector('#setWage').value, hint: document.querySelector('#wageHint').textContent})")
    check("2b 라이브 설정 — 시급칸 10700 · '2027년 최저시급은 10,700원이에요. 1시간 공부하면 ₩10,700이 쌓여요.'",
          info["val"] == "10700" and info["hint"] == "2027년 최저시급은 10,700원이에요. 1시간 공부하면 ₩10,700이 쌓여요.", info)
    pg.screenshot(path=str(OUT / "live-v173-settings-wage.png"))
    ctx.close()

    # 3) 옛 기본값(10,320원) 라이브 마이그레이션 · 과거 기록·저금통 보존
    ctx, pg = open_live(browser, "light", state=q.make_state(wage=10320, wage_rev=None, legacy_records=True))
    a = q.state_of(pg)
    line = pg.evaluate("() => document.querySelector('#wageLine').textContent")
    piggy = pg.evaluate("() => document.querySelector('#piggyLine').textContent")
    days = a["terms"]["t2"]["days"]
    check("3a 라이브 기존 사용자 — 옛 기본 10,320원 → 10,700원 한 번 자동 변경",
          a["settings"]["wage"] == 10700 and a["settings"].get("wageRev") == 2027 and "시급 ₩10,700" in line,
          (a["settings"].get("wage"), line))
    check("3b 라이브 과거 기록·저금통 보존 — 12-31/01-01 각 10,320 · 학기 20,640 · 저금통 ₩10,640",
          days["2026-12-31"]["earned"] == 10320 and days["2027-01-01"]["earned"] == 10320
          and a["terms"]["t2"]["total"] == {"seconds": 7200, "earned": 20640} and piggy == "₩10,640",
          (days["2026-12-31"]["earned"], a["terms"]["t2"]["total"], piggy))
    q.open_settings_time_fold(pg)
    hint = pg.evaluate("() => document.querySelector('#wageHint').textContent")
    check("3c 라이브 기존 사용자 안내 — 2027년 최저시급 10,700원 안내",
          hint == "2027년 최저시급은 10,700원이에요. 1시간 공부하면 ₩10,700이 쌓여요.", hint)
    ctx.close()

    # 4) 사용자 지정 시급 15,000원 유지
    ctx, pg = open_live(browser, "light", state=q.make_state(wage=15000, wage_rev=None))
    a = q.state_of(pg)
    check("4 라이브 사용자 지정 시급 15,000원 유지 · wageRev 2027",
          a["settings"]["wage"] == 15000 and a["settings"].get("wageRev") == 2027, a["settings"].get("wage"))
    ctx.close()

    # 5) 갤탭 라이브 — 할 일 등록(＋ 탭 · 안드로이드 IME Enter · stuck 조합 탭) + 스크린샷
    ctx, pg = open_live(browser, "light", 1280, 800, True, True, q.ANDROID_UA,
                        q.make_state(wage=10700, wage_rev=2027))
    pg.click("#tabs [data-tab='subject']")
    pg.wait_for_timeout(500)
    inp = pg.locator("[data-add-stodo] input").first
    inp.fill("갤탭 라이브 터치")
    pg.locator("[data-add-stodo] button").first.tap()
    pg.wait_for_timeout(500)
    texts = q.todo_texts(pg)
    check("5a 라이브 갤탭 ＋ 탭 — 할 일 즉시 등록·저장",
          "갤탭 라이브 터치" in texts and "갤탭 라이브 터치" in q.stored_texts(pg, "s1"), texts)

    inp = pg.locator("[data-add-stodo] input").first
    inp.focus(); inp.fill("갤탭 라이브 엔터")
    pg.evaluate("""() => { const i=document.querySelector('[data-add-stodo] input');
      i.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'갤'}));
      i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:229,which:229,isComposing:true,bubbles:true,cancelable:true}));
      i.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'갤탭 라이브 엔터'}));
      i.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',code:'Enter',keyCode:229,which:229,bubbles:true}));
    }""")
    pg.wait_for_timeout(550)
    texts = q.todo_texts(pg)
    check("5b 라이브 갤탭 안드로이드 IME Enter — 한 번에 등록",
          "갤탭 라이브 엔터" in texts and "갤탭 라이브 엔터" in q.stored_texts(pg, "s1"), texts)

    inp = pg.locator("[data-add-stodo] input").first
    inp.focus(); inp.fill("갤탭 조합중 탭")
    pg.evaluate("""() => { const i=document.querySelector('[data-add-stodo] input');
      i.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'갤'})); }""")
    pg.locator("[data-add-stodo] button").first.tap()
    pg.wait_for_timeout(500)
    texts = q.todo_texts(pg)
    check("5c 라이브 갤탭 한글 조합 stuck 상태에서 ＋ 탭 — 등록",
          "갤탭 조합중 탭" in texts and "갤탭 조합중 탭" in q.stored_texts(pg, "s1"), texts)
    pg.screenshot(path=str(OUT / "live-v173-tablet-todo.png"))
    ctx.close()

    # 6) v1.7.2 플래너 시간 경계선 회귀 없음(라이브 라이트·다크)
    for theme in ("light", "dark"):
        ctx, pg = open_live(browser, theme, state=q.make_state(theme=theme, wage=10700, wage_rev=2027))
        pg.click("#tabs [data-tab='cal']")
        pg.wait_for_timeout(350)
        pg.click(f"#calGrid [data-date='{q.DAY}']")
        pg.wait_for_timeout(450)
        views = []
        for which in ("top", "bottom"):
            img, g = q.capture_view(pg, OUT / f"live-v173-planner-{theme}-{which}.png", which)
            views.append((img, g))
        g0 = views[0][1]
        check(f"6[{theme}]a 라이브 플래너 ::after — 채운 칸만 1px --pl-hour-on",
              g0["afterOn"] and g0["afterOn"]["h"] == "1px"
              and g0["afterOn"]["bg"] == "rgb(%d, %d, %d)" % q.HOUR_ON[theme]
              and g0["afterOff"]["content"] in ("none", "normal"), (g0["afterOn"], g0["afterOff"]))
        filled_ok = empty_ok = None
        for img, g in views:
            for ri, row in enumerate(g["rows"]):
                if not q.row_visible(g, ri) or ri == len(g["rows"]) - 1:
                    continue
                filled = [c for c in row["cells"] if c["on"]]
                if filled and filled_ok is None:
                    c = next((x for x in filled if 2 <= x["i"] <= 4), filled[0])
                    col = q.vband(img, g, q.filled_x(c), row["bottom"] - 2.5, row["bottom"] + 1.5)
                    filled_ok = q.has_run(col, q.HOUR_ON[theme], 2) is not None
                elif not filled and empty_ok is None:
                    c = row["cells"][3]
                    col = q.vband(img, g, (c["l"] + c["r"]) / 2, row["bottom"] - 2.5, row["bottom"] + 1.5)
                    empty_ok = q.has_run(col, q.PL_LINE[theme], 2) is not None
        check(f"6[{theme}]b 라이브 픽셀 — 채운 칸 시간선 보임 · 빈 줄 시간선 그대로",
              filled_ok is True and empty_ok is True, (filled_ok, empty_ok))
        ctx.close()

    check("7 콘솔 오류 0건", len(errors) == 0, errors[:4])
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        code = main(b)
        b.close()
    sys.exit(code)
