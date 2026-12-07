#!/usr/bin/env python3
"""공부메이트 v1.5.0 추가 검수 — 예전 자료 보존 · 새로고침 저장 · 공시 목표 달성 알림 (라이브)
실행: python3 tools/qa-v150-extra.py
"""
import importlib.util
import json
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("qa_local", HERE / "qa-v150-local.py")
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)

URL = "https://jimingimash-hash.github.io/"  # placeholder (아래에서 실제 주소로 바꾼다)
URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path("/workspace/downloads")
errors, ok = [], True
stamp = int(time.time())


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])

        def open_state(st):
            ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                                locale="ko-KR", timezone_id="Asia/Seoul", service_workers="block")
            if st is not None:
                ctx.add_init_script("try{localStorage.setItem('studymate.v1', %s)}catch(e){}" % json.dumps(json.dumps(st)))
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
            pg.clock.install(time="2026-12-07T14:10:00")
            pg.goto(URL + f"?cb={stamp}", wait_until="load")
            pg.wait_for_timeout(2200)
            return ctx, pg

        # 1) 예전(v1.4) 저장 — 모드·modeData 없음 → 일반 모드로 이어받고 기록 보존
        legacy = qa.state("general")
        for k in ["mode", "modeChosen", "accentPreset"]:
            legacy["settings"].pop(k, None)
        legacy.pop("modeData", None)
        legacy["settings"]["accent"] = "sage"
        ctx, pg = open_state(legacy)
        check("예전 자료 — 일반 모드로 시작", pg.evaluate("document.documentElement.dataset.mode") == "general")
        check("예전 자료 — 공부 기록 그대로", "1시간30분" in pg.evaluate("document.getElementById('clock').textContent"), pg.evaluate("document.getElementById('clock').textContent"))
        check("예전 자료 — 첫 실행 모드 안내", pg.evaluate("document.querySelector('#sheet-mode').classList.contains('open')"))
        ctx.close()

        # 2) 수업 추가 → 새로고침해도 남아 있음 (한 번만 심는 init script — 새로고침 때 다시 심지 않는다)
        ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                            locale="ko-KR", timezone_id="Asia/Seoul", service_workers="block")
        seed_js = ("try{if(!sessionStorage.getItem('sm-seeded')){localStorage.setItem('studymate.v1', %s);"
                   "sessionStorage.setItem('sm-seeded','1')}}catch(e){}") % json.dumps(json.dumps(qa.state("college")))
        ctx.add_init_script(seed_js)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
        pg.clock.install(time="2026-12-07T14:10:00")
        pg.goto(URL + f"?cb={stamp}", wait_until="load")
        pg.wait_for_timeout(2000)
        pg.fill('[data-form="class"] input[name="name"]', "저장테스트수업")
        pg.fill('[data-form="class"] input[name="start"]', "18:00")
        pg.fill('[data-form="class"] input[name="end"]', "19:00")
        pg.click('[data-form="class"] button[type="submit"]')
        pg.wait_for_timeout(900)
        pg.reload(wait_until="load")
        pg.wait_for_timeout(2200)
        check("수업 추가 — 새로고침 뒤에도 저장", "저장테스트수업" in pg.inner_text("#panel-school"))
        ctx.close()

        # 3) 공시 과목 목표 달성 알림 (오늘 1시간, 목표 0.5시간)
        st = qa.state("exam")
        st["modeData"]["exam"]["goals"] = {"청소년문제론": 0.5}
        ctx, pg = open_state(st)
        pg.wait_for_timeout(1800)
        check("공시 과목 목표 달성 알림", "목표 달성" in pg.inner_text("#toast"), pg.inner_text("#toast"))
        ctx.close()

        check("추가 검수 콘솔 오류 0건", len(errors) == 0, "; ".join(errors[:6]))
        b.close()
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
