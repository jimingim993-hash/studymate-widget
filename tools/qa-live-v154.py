#!/usr/bin/env python3
"""공부메이트 v1.5.4 라이브 검수 — 배포된 GitHub Pages 에서
   달력 아래 플래너의 공부기록 지우기·시간 조정·과목 변경 · PDF 리포트 반영 · 콘솔 오류 0건

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-live-v154.py [출력폴더]
"""
import importlib.util
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("qa_local", HERE / "qa-v154-local.py")
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
FIXED = "2026-12-07T14:10:00"
errors, ok = [], True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def main():
    stamp = int(time.time())
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])

        def open_state(st, width=400, height=900, touch=False):
            ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                      locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch,
                                      is_mobile=touch, service_workers="block")
            ctx.add_init_script(
                "try{if(!localStorage.getItem('__seeded')){"
                "localStorage.setItem('studymate.v1', %s);"
                "localStorage.setItem('__seeded','1');}}catch(e){}" % qa.json.dumps(qa.json.dumps(st)))
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            pg.on("dialog", lambda d: d.accept())
            pg.clock.install(time=FIXED)
            pg.goto(f"{URL}?v={stamp}", wait_until="load")
            pg.wait_for_timeout(1600)
            if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
                pg.keyboard.press("Escape")
                pg.wait_for_timeout(300)
            return ctx, pg

        ctx, pg = open_state(qa.base_state())
        rows = lambda: pg.evaluate("[...document.querySelectorAll('.ses-row')].map(b => b.innerText.replace(/\\s+/g, ' ').trim())")
        dd_stat = lambda: pg.evaluate("document.querySelector('#ddStat').textContent.trim()")

        check("L1 라이브 버전 1.5.4", pg.evaluate("document.documentElement.dataset.appVersion") == "1.5.4",
              pg.evaluate("document.documentElement.dataset.appVersion"))
        pg.screenshot(path=str(OUT / "v154-live-1-home.png"))

        pg.click("[data-date='2026-12-07']")
        pg.wait_for_timeout(500)
        r = rows()
        check("L2 달력 아래 플래너에 그날 기록 두 줄", len(r) == 2 and "09:00~10:00" in r[0], r)

        pg.click("[data-ses-open='rB']")
        pg.wait_for_timeout(300)
        pg.fill("[data-se='e']", "13:00")
        pg.wait_for_timeout(200)
        pg.click("[data-ses-save]")
        pg.wait_for_timeout(700)
        check("L3 라이브에서 시간 조정 → 3시간 · ₩30,960", "3시간 0분" in dd_stat() and "30,960" in dd_stat(), dd_stat())

        pg.click("[data-ses-open='rA']")
        pg.wait_for_timeout(300)
        pg.select_option("[data-se='sid']", "s2")
        pg.wait_for_timeout(150)
        pg.click("[data-ses-save]")
        pg.wait_for_timeout(700)
        check("L4 라이브에서 과목 변경 → 수어 3시간",
              pg.evaluate("document.querySelector('#ddSubj').innerText.replace(/\\n/g,' ').trim()").startswith("수어 3시간"),
              pg.evaluate("document.querySelector('#ddSubj').innerText"))

        # 주간 PDF 에 반영
        pg.evaluate("""() => {
            window.__blob = null;
            const orig = URL.createObjectURL;
            URL.createObjectURL = (b) => { window.__blob = b; return orig(b); };
            window.open = () => ({});
        }""")
        pg.click("#menu [data-nav='settings']")
        pg.wait_for_timeout(600)
        pg.evaluate("""() => {
            const sec = document.querySelector("#sheet-settings .set-fold[data-fold-sec='record']");
            const body = sec && sec.querySelector('.set-fold-body');
            if (body && body.hidden) sec.querySelector('.set-fold-head').click();
        }""")
        pg.wait_for_timeout(300)
        pg.click("[data-report='week']")
        pg.wait_for_timeout(3000)
        report = pg.evaluate("window.__blob ? window.__blob.text() : ''")
        check("L5 라이브 주간 PDF 가 고친 값(3시간·수어)",
              "3시간 0분" in report and "청소년문제론" not in report, len(report))
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(400)

        # 삭제
        pg.click("[data-date='2026-12-07']")
        pg.wait_for_timeout(400)
        pg.click("[data-ses-open='rB']")
        pg.wait_for_timeout(300)
        pg.click("[data-ses-del='rB']")
        pg.wait_for_timeout(700)
        check("L6 라이브에서 삭제 → 1시간 · ₩10,320", len(rows()) == 1 and "1시간 0분" in dd_stat() and "10,320" in dd_stat(),
              dd_stat())

        pg.reload(wait_until="load")
        pg.wait_for_timeout(1600)
        pg.click("[data-date='2026-12-07']")
        pg.wait_for_timeout(500)
        check("L7 새로고침 뒤에도 지운 기록 그대로", len(rows()) == 1, rows())
        pg.screenshot(path=str(OUT / "v154-live-2-after.png"))

        # 폰 화면에서도 같은 화면
        ctx2, pg2 = open_state(qa.base_state(), width=390, height=844, touch=True)
        pg2.click("[data-date='2026-12-07']")
        pg2.wait_for_timeout(500)
        box = pg2.evaluate("(() => { const b = document.querySelector('.ses-row').getBoundingClientRect(); return { h: b.height }; })()")
        check("L8 라이브 폰 화면에 기록 줄(높이 32px 이상)", box["h"] >= 32, box)
        pg2.screenshot(path=str(OUT / "v154-live-3-mobile.png"))
        ctx2.close()
        ctx.close()

        check("L9 콘솔 오류 0건", not errors, errors[:5])
        browser.close()

    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    return 0 if ok else 1


sys.exit(main())
