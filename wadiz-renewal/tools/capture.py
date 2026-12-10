# 공부메이트 v1.6.0 실제 화면 캡처 (로컬 app/ 를 Chromium 으로 열어 찍음) — 상세페이지 ④용
import json, sys, threading, pathlib, importlib.util
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

REPO = pathlib.Path(r"C:\Users\infj-\studymate-widget")
APP = REPO / "app"
OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
spec = importlib.util.spec_from_file_location("qa", REPO / "tools" / "qa-v150-local.py")
qa = importlib.util.module_from_spec(spec)
sys.modules["PIL"] = type(sys)("PIL"); sys.modules["PIL.Image"] = sys.modules["PIL.ImageDraw"] = type(sys)("x")
sys.modules["PIL"].Image = None; sys.modules["PIL"].ImageDraw = None
spec.loader.exec_module(qa)

# 판매 페이지용 — 실제 학교·회사·개인 전공 이름 대신 일반적인 예시로 바꾼다
SWAP = {"청소년문제론": "경영학원론", "평생교육방법론": "회계원리", "청소년상담": "마케팅원론",
        "평생교육실습": "조직행동론", "청소년상담사 3급": "컴활 1급", "수어통역사": "토익 900",
        "수어": "통계학", "카카오엔터테인먼트": "A 콘텐츠", "네이버웹툰": "B 플랫폼",
        "대구사회복지관": "C 재단", "대구대학교사범대학부설고등학교": "온도고등학교",
        "공학관": "본관", "인문관": "인문관", "특수교육관 B1": "B동 101"}
def state(mode, **settings):
    s = json.dumps(qa.state(mode), ensure_ascii=False)
    for a, b in SWAP.items(): s = s.replace(a, b)
    st = json.loads(s)
    st["settings"].update(settings)
    st["goals"] = [{"id": "g1", "title": "새 무선 이어폰", "amount": 150000, "created": 1}]
    return st

PORT = 8797
h = lambda *a, **k: SimpleHTTPRequestHandler(*a, directory=str(APP), **k)
srv = ThreadingHTTPServer(("127.0.0.1", PORT), h); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{PORT}/index.html"

with sync_playwright() as p:
    br = p.chromium.launch(args=["--no-sandbox"])
    def open_(st, w=400, hgt=740, touch=False, extra=None):
        ctx = br.new_context(viewport={"width": w, "height": hgt}, device_scale_factor=3, locale="ko-KR",
                             timezone_id="Asia/Seoul", has_touch=touch, is_mobile=touch, service_workers="block")
        if st is not None:
            ctx.add_init_script("try{localStorage.setItem('studymate.v1', %s)}catch(e){}" % json.dumps(json.dumps(st)))
        if extra: ctx.add_init_script(extra)
        pg = ctx.new_page(); pg.clock.install(time=qa.FIXED)
        pg.goto(URL, wait_until="load"); pg.wait_for_timeout(1500)
        return ctx, pg
    def snap(pg, name): pg.screenshot(path=str(OUT / name)); print("saved", name)

    for m in ["general", "college", "high", "job", "exam", "worker"]:
        ctx, pg = open_(state(m)); snap(pg, f"mode-{m}.png"); ctx.close()
    # 포모도로
    ctx, pg = open_(state("general")); pg.click("#timerSeg [data-timer-type='pomodoro']"); pg.wait_for_timeout(600)
    snap(pg, "pomodoro.png"); ctx.close()
    # 대학생 주간 시간표 (학교 탭)
    ctx, pg = open_(state("college"), hgt=1200); pg.click("[data-tab=school]"); pg.wait_for_timeout(700)
    pg.locator("#panel-school").screenshot(path=str(OUT / "college-timetable.png")); print("saved college-timetable.png"); ctx.close()
    # 목표(셀프 보상) 탭
    ctx, pg = open_(state("general"), hgt=1100); pg.click("[data-tab=goal]"); pg.wait_for_timeout(600)
    pg.locator("#panel-goal").screenshot(path=str(OUT / "goal.png")); print("saved goal.png"); ctx.close()
    # 접힌 미니 탭
    ctx, pg = open_(state("general")); pg.evaluate("document.body.classList.add('collapsed')"); pg.wait_for_timeout(500)
    snap(pg, "mini.png"); ctx.close()
    # 모드 고르기 시트 (첫 실행)
    ctx, pg = open_(None); snap(pg, "mode-sheet.png"); ctx.close()
    # 꾸미기 시트
    ctx, pg = open_(state("general"), hgt=1100); pg.click("[data-nav=deco]"); pg.wait_for_timeout(800)
    snap(pg, "deco.png"); ctx.close()
    # 다크 모드
    ctx, pg = open_(state("general", theme="dark")); snap(pg, "dark.png"); ctx.close()
    # 모바일(PWA)
    ctx, pg = open_(state("general"), 390, 844, touch=True); snap(pg, "mobile.png"); ctx.close()
    br.close()
