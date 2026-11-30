#!/usr/bin/env python3
"""공부메이트 v1.3.2 — 입력 포커스 · 과목 입력 · 1분 갱신 중 입력 유지 검수
(Playwright, 로컬 http 서버)

검수 항목
 1. 버전 표시가 1.3.2 (data-app-version · window.STUDYMATE_VERSION)
 2. 입력칸이 drag 영역에 먹히지 않음 (-webkit-app-region: no-drag, 패널 z-index)
 3. 과목 입력칸 클릭 → 커서, '심리학개론' 입력 → ＋ 클릭 → 카드 생성, 입력칸 비고 포커스 유지
 4. 새 과목 카드 하위 할 일 입력칸 클릭·입력 → Enter → 할 일 생성, 같은 칸에 포커스 유지
 5. 타이머 실행 중(250ms 갱신)에도 입력 중이던 할 일 글자·커서 유지
 6. 입력 중 다른 과목을 골라 화면 갱신이 일어나도 입력 중 글자 유지
 7. 한글 IME 조합 중 Enter 는 추가하지 않고, 조합이 끝난 Enter 만 추가
 8. 콘솔/페이지 오류 0, 스크린샷
사용법: python3 tools/qa-v132.py [출력폴더]
"""
import functools
import http.server
import json
import pathlib
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "browser"
OUT.mkdir(parents=True, exist_ok=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(APP))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


SRV, PORT = serve()
URL = f"http://127.0.0.1:{PORT}/index.html"

errors = []
fails = []


def check(name, cond, detail=""):
    print(("PASS  " if cond else "FAIL  ") + name + (("  " + detail) if detail else ""))
    if not cond:
        fails.append(name)


def state(pg):
    return json.loads(pg.evaluate("localStorage.getItem('studymate.v1') || 'null'"))


def active(pg):
    return pg.evaluate("document.activeElement && (document.activeElement.id || document.activeElement.tagName)")


with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                        locale="ko-KR", timezone_id="Asia/Seoul")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())

    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(900)

    # 1 ─ 버전
    v = pg.evaluate("document.documentElement.dataset.appVersion")
    check("버전 data-app-version = 1.3.2", v == "1.3.2", str(v))
    check("window.STUDYMATE_VERSION = 1.3.2", pg.evaluate("window.STUDYMATE_VERSION") == "1.3.2",
          str(pg.evaluate("window.STUDYMATE_VERSION")))

    pg.locator('#tabs [data-tab="subject"]').click()
    pg.wait_for_timeout(400)

    # 2 ─ 입력칸이 drag 영역에 먹히지 않는지
    region = pg.evaluate("getComputedStyle(document.getElementById('subjInput')).webkitAppRegion")
    check("과목 입력칸 -webkit-app-region = no-drag", region == "no-drag", str(region))
    pzone = pg.evaluate("(() => { const s = getComputedStyle(document.getElementById('panel-subject'));"
                        " return s.position + '/z' + s.zIndex; })()")
    check("과목 패널 position:relative · z-index 3", pzone == "relative/z3", pzone)
    hit = pg.evaluate("""(() => {
        const el = document.getElementById('subjInput');
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return top === el || el.contains(top) || (top && top.id === 'subjInput');
    })()""")
    check("입력칸 위를 가리는 요소 없음", hit is True, str(hit))

    # 3 ─ 과목 추가
    pg.click("#subjInput")
    check("과목 입력칸 클릭 → 커서", active(pg) == "subjInput", active(pg))
    pg.type("#subjInput", "심리학개론", delay=60)
    check("입력한 글자가 그대로", pg.input_value("#subjInput") == "심리학개론", pg.input_value("#subjInput"))
    pg.click("#subjForm button.send")
    pg.wait_for_timeout(500)
    titles = pg.locator("#scardList .sc-title b").all_inner_texts()
    check("＋ 클릭으로 과목 카드 생성", "심리학개론" in titles, str(titles))
    check("추가 후 입력칸 비움", pg.input_value("#subjInput") == "", pg.input_value("#subjInput"))
    check("추가 후에도 과목 입력칸에 커서", active(pg) == "subjInput", active(pg))

    card = pg.locator("#scardList .scard").filter(has=pg.locator(".sc-title b", has_text="심리학개론")).first

    # 4 ─ 하위 할 일
    todo_in = card.locator("[data-add-stodo] input")
    todo_in.click()
    check("할 일 입력칸 클릭 → 커서", pg.evaluate("document.activeElement.tagName") == "INPUT",
          pg.evaluate("document.activeElement.id || document.activeElement.tagName"))
    todo_in.type("5장 요약 읽기", delay=50)
    pg.keyboard.press("Enter")
    pg.wait_for_timeout(400)
    check("Enter 로 할 일 추가", card.locator(".stodos .st").count() == 1,
          card.locator(".stodos").inner_text())
    check("할 일 추가 후 같은 칸에 커서",
          pg.evaluate("document.activeElement.closest && !!document.activeElement.closest('[data-add-stodo]')") is True)

    pg.screenshot(path=str(OUT / "studymate-v132-subject.png"))

    # 5 ─ 타이머 실행 중 입력 유지
    pg.click("#playBtn")
    pg.wait_for_timeout(300)
    todo_in = card.locator("[data-add-stodo] input")
    todo_in.click()
    todo_in.type("타이머 도는 중에 쓰는 글", delay=40)
    pg.wait_for_timeout(4000)   # renderHero 250ms × 16회 (예전엔 여기서 입력칸이 사라졌음)
    check("타이머 중에도 입력 글자 유지", todo_in.input_value() == "타이머 도는 중에 쓰는 글",
          todo_in.input_value())
    check("타이머 중에도 커서 유지",
          pg.evaluate("document.activeElement.closest && !!document.activeElement.closest('[data-add-stodo]')") is True)

    # 6 ─ 입력 중 다른 과목 선택(화면 갱신)에도 글자 유지
    other = pg.locator("#scardList .scard").filter(has=pg.locator(".sc-title b", has_text="청소년문제론")).first
    other.locator(".sc-pick").click()
    pg.wait_for_timeout(500)
    check("다른 과목 선택 뒤에도 입력 글자 유지", todo_in.input_value() == "타이머 도는 중에 쓰는 글",
          todo_in.input_value())

    # 입력을 마저 넣어 두고 타이머 정지
    pg.keyboard.press("Enter")
    pg.wait_for_timeout(300)
    check("입력한 두 번째 할 일 저장", card.locator(".stodos .st").count() == 2,
          card.locator(".stodos").inner_text())
    pg.click("#playBtn")

    # 7 ─ 한글 IME 조합 중 Enter
    before = len(state(pg)["terms"][state(pg)["activeTerm"]]["subjects"])
    pg.click("#subjInput")
    pg.type("#subjInput", "수어통역", delay=40)
    pg.evaluate("document.getElementById('subjInput').dispatchEvent(new CompositionEvent('compositionstart', {bubbles:true}))")
    pg.keyboard.press("Enter")
    pg.wait_for_timeout(300)
    after_mid = len(state(pg)["terms"][state(pg)["activeTerm"]]["subjects"])
    check("조합 중 Enter 는 과목을 추가하지 않음", after_mid == before, f"{before} → {after_mid}")
    pg.evaluate("document.getElementById('subjInput').dispatchEvent(new CompositionEvent('compositionend', {bubbles:true}))")
    pg.keyboard.press("Enter")
    pg.wait_for_timeout(400)
    after_end = len(state(pg)["terms"][state(pg)["activeTerm"]]["subjects"])
    check("조합이 끝난 Enter 는 과목 추가", after_end == before + 1, f"{before} → {after_end}")

    # 8 ─ 새로고침 후 유지
    pg.reload(wait_until="load")
    pg.wait_for_timeout(900)
    pg.locator('#tabs [data-tab="subject"]').click()
    pg.wait_for_timeout(400)
    again = pg.locator("#scardList .scard").filter(has=pg.locator(".sc-title b", has_text="심리학개론")).first
    check("새로고침 후 과목·할 일 유지", again.locator(".stodos .st").count() == 2,
          again.locator(".stodos").inner_text())

    pg.screenshot(path=str(OUT / "studymate-v132-subject-after-reload.png"))

    b.close()

SRV.shutdown()

print()
if errors:
    print("콘솔/페이지 오류:", *errors, sep="\n  ")
print("결과:", "ALL PASS" if not fails and not errors else f"실패 {len(fails)}건 / 오류 {len(errors)}건")
sys.exit(0 if not fails and not errors else 1)
