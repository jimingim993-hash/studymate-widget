#!/usr/bin/env python3
"""공부메이트 v1.5.0 라이브 검수 — 배포된 GitHub Pages 에서 6개 모드 화면·상호작용·PDF·콘솔 오류

실행: python3 tools/qa-live-v150.py [출력폴더]
"""
import importlib.util
import json
import pathlib
import sys
import time

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("qa_local", HERE / "qa-v150-local.py")
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
FIXED = "2026-12-07T14:10:00"
FONT = pathlib.Path("/workspace/NanumGothic-Regular.ttf")
errors, ok = [], True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def photos():
    out = []
    for i, col in enumerate([(240, 200, 170), (200, 220, 205)]):
        img = Image.new("RGB", (500, 500), (255, 255, 255))
        d = ImageDraw.Draw(img)
        d.ellipse((90, 60, 410, 440), fill=col, outline=(70, 62, 55), width=10)
        d.ellipse((175, 190, 235, 250), fill=(60, 52, 48))
        d.ellipse((265, 190, 325, 250), fill=(60, 52, 48))
        d.arc((190, 270, 310, 360), 20, 160, fill=(150, 95, 88), width=10)
        p = OUT / f"v150-live-char-{i + 1}.png"
        img.save(p)
        out.append(p)
    return out


def main():
    ph = photos()
    stamp = int(time.time())
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])

        def open_state(st, width=400, height=740, touch=False):
            ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                      locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch,
                                      is_mobile=touch, service_workers="block")
            if st is not None:
                js = "try{localStorage.setItem('studymate.v1', %s)}catch(e){}" % json.dumps(json.dumps(st))
                ctx.add_init_script(js)
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            pg.clock.install(time=FIXED)
            pg.goto(URL + f"?cb={stamp}", wait_until="load")
            pg.wait_for_timeout(2200)
            return ctx, pg

        # 모드 고르기 시트 (처음 켤 때)
        ctx, pg = open_state(None)
        check("라이브 버전 1.5.x", str(pg.evaluate("document.documentElement.dataset.appVersion")).startswith("1.5."),
              pg.evaluate("document.documentElement.dataset.appVersion"))
        check("첫 실행 — 모드 고르기 시트", pg.evaluate("document.querySelector('#sheet-mode').classList.contains('open')"))
        pg.screenshot(path=str(OUT / "v150-live-mode-picker.png"))
        ctx.close()

        for mode in ["general", "college", "high", "job", "exam", "worker"]:
            ctx, pg = open_state(qa.state(mode))
            check(f"{mode} — 라이브 모드 적용", pg.evaluate("document.documentElement.dataset.mode") == mode)
            pg.screenshot(path=str(OUT / f"v150-live-{mode}-desktop.png"))
            ctx.close()
            c2, p2 = open_state(qa.state(mode), 390, 844, touch=True)
            p2.screenshot(path=str(OUT / f"v150-live-{mode}-mobile.png"))
            c2.close()

        # 대학생 — 수업 추가·학점·리포트
        ctx, pg = open_state(qa.state("college"))
        check("라이브 대학생 — 지금 수업 카운트다운", "끝까지" in pg.inner_text("#modeNowMain"), pg.inner_text("#modeNowMain"))
        pg.fill('[data-form="class"] input[name="name"]', "야간상담실습")
        pg.fill('[data-form="class"] input[name="start"]', "19:00")
        pg.fill('[data-form="class"] input[name="end"]', "21:00")
        pg.click('[data-form="class"] button[type="submit"]')
        pg.wait_for_timeout(800)
        check("라이브 대학생 — 수업 추가", "야간상담실습" in pg.inner_text("#panel-school"))
        check("라이브 대학생 — 학점 평균", "4.00" in pg.inner_text(".gpa-sum"), pg.inner_text(".gpa-sum"))
        pg.click("#menu [data-nav='settings']")
        pg.wait_for_timeout(500)
        pg.click('.set-fold-head[data-fold="record"]')
        pg.wait_for_timeout(400)
        popups = []
        pg.on("popup", lambda pp: popups.append(pp))
        pg.click('[data-report="week"]')
        pg.wait_for_timeout(2600)
        check("라이브 — 주간 리포트 PDF 열림", len(popups) > 0)
        if popups:
            check("라이브 — 리포트 내용", "공부메이트" in popups[0].content())
            popups[0].close()
        ctx.close()

        # 고등학생 — 계획·급식 안내
        ctx, pg = open_state(qa.state("high"))
        check("라이브 고등학생 — 교시 카운트다운", "5교시" in pg.inner_text("#modeNowMain"), pg.inner_text("#modeNowMain"))
        check("라이브 고등학생 — 급식 키 안내", "나이스 인증키" in pg.inner_text("#panel-school"))
        ctx.close()

        # 취준생 — 단계·결과 토글
        ctx, pg = open_state(qa.state("job"))
        pg.click('[data-act="app-stage"][data-id="j1"]')
        pg.wait_for_timeout(600)
        check("라이브 취준생 — 단계 토글", "2차" in pg.inner_text('[data-act="app-stage"][data-id="j1"]'))
        ctx.close()

        # 공시생 — 등락·약점
        ctx, pg = open_state(qa.state("exam"))
        ip = pg.inner_text("#panel-exam")
        check("라이브 공시생 — 등락·약점", "+23" in ip and "가장 약한 과목" in ip)
        ctx.close()

        # 직장인 — 퇴근 카운트다운·미니
        ctx, pg = open_state(qa.state("worker"))
        check("라이브 직장인 — 퇴근까지", "퇴근까지" in pg.inner_text("#modeNowMain"))
        pg.evaluate("document.body.classList.add('collapsed')")
        pg.wait_for_timeout(500)
        check("라이브 미니 탭 — 집중 시간", "집중" in pg.inner_text("#miniInfo"), pg.inner_text("#miniInfo"))
        pg.screenshot(path=str(OUT / "v150-live-mini-worker.png"))
        ctx.close()

        # 사진 두 장 + 내 글꼴
        ctx, pg = open_state(qa.state("general"))
        pg.click("#menu [data-nav='deco']")
        pg.wait_for_timeout(500)
        pg.set_input_files("#charFile", str(ph[0]))
        pg.wait_for_timeout(1800)
        pg.set_input_files("#charFile2", str(ph[1]))
        pg.wait_for_timeout(2000)
        check("라이브 사진 두 장 — 번갈아 움직임", pg.evaluate("!!document.querySelector('.walker .char2 img:nth-child(2)')"))
        pg.screenshot(path=str(OUT / "v150-live-two-photos.png"))
        if FONT.exists():
            pg.set_input_files("#fontFile", str(FONT))
            pg.wait_for_timeout(2200)
            check("라이브 내 글꼴 — 적용", pg.evaluate("document.documentElement.classList.contains('has-custom-font')"))
        ctx.close()

        # 다크 모드(대학생)
        st = qa.state("college")
        st["settings"]["theme"] = "dark"
        ctx, pg = open_state(st)
        pg.screenshot(path=str(OUT / "v150-live-college-dark.png"))
        ctx.close()

        check("라이브 콘솔 오류 0건", len(errors) == 0, "; ".join(errors[:8]))
        browser.close()
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
