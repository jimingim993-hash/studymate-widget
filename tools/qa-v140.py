#!/usr/bin/env python3
"""공부메이트 v1.4.0 — 모바일 앱(PWA) · 기기 간 자동 동기화 검수

검수 항목
 1. 버전 표시 data-app-version · window.STUDYMATE_VERSION = 1.4.0, 서비스워커 캐시 studymate-v8
 2. manifest: name/short_name 공부메이트 · display standalone · 아이콘 192/512
 3. 데스크톱(400x740, 마우스) — 상단 메뉴 한 줄, PC 전용 버튼(고정·접기·×·📌) 숨김, 가로 넘침 없음
 4. 폰(390x844, 터치) — 카드가 화면을 꽉 채움, 상단 메뉴 한 줄, 입력 16px, 터치 영역 36~46px
 5. 설정 시트 맨 위 '☁️ 기기 간 자동 동기화' — 미연결 배지 · 코드 입력 · 지금 동기화 비활성
 6. 같은 동기화 코드를 넣은 두 브라우저(로컬스토리지 분리)
    A) A에서 과목 추가 → B가 연결하면 A 자료를 받음
    B) B에서 과목 추가 → A가 '지금 동기화'로 받음 (양쪽 동기화)
    C) A가 타이머를 돌리는 중에 B의 새 자료를 받아도 A의 오늘 공부 시간은 줄지 않음
    D) 다른 코드를 쓴 C는 A/B 자료를 보지 못함
 7. 콘솔/페이지 오류 0
사용법: python3 tools/qa-v140.py [출력폴더]
"""
import functools
import http.server
import json
import pathlib
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8765
BASE = f"http://127.0.0.1:{PORT}/index.html"

import time
STAMP = time.strftime("%m%d%H%M%S")
CODE_A = "qa140main" + STAMP      # 실행마다 새 코드 — 클라우드에 남은 지난 검수 자료와 섞이지 않게
CODE_B = "qa140other" + STAMP

errors = []
fails = []


def check(name, cond, detail=""):
    print(("PASS  " if cond else "FAIL  ") + name + (("  " + str(detail)) if detail != "" else ""))
    if not cond:
        fails.append(name)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(APP))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), handler)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv


def state(pg):
    raw = pg.evaluate("localStorage.getItem('studymate.v1') || 'null'")
    return json.loads(raw) if raw and raw != "null" else None


def subjects(pg):
    st = state(pg)
    if not st:
        return []
    return [s["name"] for s in st["terms"][st["activeTerm"]]["subjects"]]


def today_secs(pg):
    """오늘(공부일) 초 — 앱의 하루 경계(dayStart)를 파이썬에서 그대로 계산한다"""
    st = state(pg)
    if not st:
        return 0.0
    import datetime
    tz = datetime.timezone(datetime.timedelta(hours=9))
    now = datetime.datetime.now(tz)
    start = int((st.get("settings") or {}).get("dayStart", 7) or 0)
    day = now if now.hour >= start else now - datetime.timedelta(days=1)
    key = day.strftime("%Y-%m-%d")
    days = st["terms"][st["activeTerm"]]["days"]
    return float((days.get(key) or {}).get("seconds") or 0)


def open_ctx(browser, mobile=False, viewport=(400, 740)):
    kw = dict(viewport={"width": viewport[0], "height": viewport[1]},
              locale="ko-KR", timezone_id="Asia/Seoul")
    if mobile:
        kw.update(is_mobile=True, has_touch=True, device_scale_factor=2,
                  user_agent=("Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 "
                              "(KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"))
    else:
        kw.update(device_scale_factor=2)
    ctx = browser.new_context(**kw)
    ctx.add_init_script("try{localStorage.clear()}catch(e){}")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())
    pg.goto(BASE)
    pg.wait_for_timeout(900)
    return ctx, pg


def add_subject(pg, name):
    pg.click('#tabs [data-tab="subject"]')
    pg.wait_for_timeout(200)
    pg.fill("#subjInput", name)
    pg.press("#subjInput", "Enter")
    pg.wait_for_timeout(300)


def open_settings(pg):
    pg.click('#menu [data-nav="settings"]')
    pg.wait_for_timeout(350)


srv = serve()
print("로컬 서버:", BASE)

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])

    # ── A) 데스크톱 400x740 (마우스, PC 앱·브라우저 위젯)
    print("\n=== A) 데스크톱 400x740 ===")
    ctx, pg = open_ctx(b, mobile=False, viewport=(400, 740))
    check("data-app-version = 1.4.0", pg.evaluate("document.documentElement.dataset.appVersion") == "1.4.0",
          pg.evaluate("document.documentElement.dataset.appVersion"))
    check("window.STUDYMATE_VERSION = 1.4.0", pg.evaluate("window.STUDYMATE_VERSION") == "1.4.0",
          pg.evaluate("window.STUDYMATE_VERSION"))
    sw = pg.evaluate("fetch('sw.js').then(r => r.text())")
    check("서비스워커 캐시 = studymate-v8", "studymate-v8" in sw)
    mf = pg.evaluate("fetch('manifest.webmanifest').then(r => r.json())")
    check("manifest name = 공부메이트", mf.get("name") == "공부메이트", mf.get("name"))
    check("manifest short_name = 공부메이트", mf.get("short_name") == "공부메이트", mf.get("short_name"))
    check("manifest display = standalone", mf.get("display") == "standalone", mf.get("display"))
    icons = {i.get("sizes") for i in mf.get("icons", [])}
    check("manifest 아이콘 192·512", "192x192" in icons and "512x512" in icons, icons)
    over = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check("데스크톱 가로 넘침 없음", over <= 0, over)
    check("PC 전용 버튼(고정) 숨김", not pg.is_visible("#pinBtn"))
    check("PC 전용 버튼(접기) 숨김", not pg.is_visible("#foldBtn"))
    check("PC 전용 버튼(×) 숨김", not pg.is_visible("#closeBtn"))
    check("PC 전용 버튼(📌) 숨김", not pg.is_visible("#pinBtnHome"))
    top_h = pg.evaluate("document.querySelector('.topbar').getBoundingClientRect().height")
    check("상단 메뉴 한 줄 (높이 ≤ 44)", top_h <= 44, top_h)
    card = pg.evaluate("(() => { const r = document.getElementById('card').getBoundingClientRect(); return [r.width, r.height]; })()")
    check("위젯 카드 400 폭 유지", abs(card[0] - 388) < 20, card)
    pg.screenshot(path=str(OUT / "공부메이트_v1.4.0_데스크톱_400x740.png"))

    # 설정 시트 — 동기화 칸
    open_settings(pg)
    check("설정에 '기기 간 자동 동기화' 있음", pg.is_visible("#syncBox"))
    check("동기화 배지 = 미연결", pg.inner_text("#syncBadge").strip() == "미연결", pg.inner_text("#syncBadge"))
    check("지금 동기화 버튼 미연결 시 비활성", pg.eval_on_selector("#syncNow", "el => el.disabled"))
    ph = pg.eval_on_selector("#syncCode", "el => el.placeholder")
    check("코드 입력 안내(예: jimin-0809)", "jimin-0809" in ph, ph)
    check("데스크톱(마우스)에서는 설치 안내 숨김", not pg.is_visible("#installBox"))
    pg.screenshot(path=str(OUT / "공부메이트_v1.4.0_설정_동기화.png"))
    ctx.close()

    # ── B) 폰 390x844 (터치)
    print("\n=== B) 폰 390x844 ===")
    ctx, pg = open_ctx(b, mobile=True, viewport=(390, 844))
    over = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check("폰 가로 넘침 없음", over <= 0, over)
    box = pg.evaluate("(() => { const r = document.getElementById('card').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.left), Math.round(r.top)]; })()")
    check("카드가 화면 꽉 채움 (≈390 폭, 좌우 여백 0)", box[0] >= 388 and box[2] == 0, box)
    top_h = pg.evaluate("document.querySelector('.topbar').getBoundingClientRect().height")
    check("폰 상단 메뉴 한 줄 (높이 ≤ 64)", top_h <= 64, top_h)
    mb = pg.evaluate("Array.from(document.querySelectorAll('.menu button')).filter(b => b.offsetParent !== null).length")
    check("폰 상단 메뉴 버튼 5개만 (PC 전용 3개 숨김)", mb == 5, mb)
    size = pg.eval_on_selector("#subjInput", "el => getComputedStyle(el).fontSize")
    check("과목 입력 글자 16px (확대 방지)", size == "16px", size)
    h_play = pg.evaluate("document.getElementById('playBtn').getBoundingClientRect().height")
    check("시작 버튼 높이 ≥ 44px", h_play >= 44, h_play)
    h_tab = pg.evaluate("document.querySelector('#tabs button').getBoundingClientRect().height")
    check("탭 높이 ≥ 40px", h_tab >= 40, h_tab)
    h_menu = pg.evaluate("document.querySelector('.menu button').getBoundingClientRect().height")
    check("상단 메뉴 버튼 높이 ≥ 36px", h_menu >= 36, h_menu)
    pg.screenshot(path=str(OUT / "공부메이트_v1.4.0_폰_홈_390x844.png"))
    open_settings(pg)
    pg.screenshot(path=str(OUT / "공부메이트_v1.4.0_폰_설정.png"))
    check("폰 설정 — 동기화 칸 보임", pg.is_visible("#syncBox"))
    ctx.close()

    # ── C) 두 기기 동기화
    print("\n=== C) 기기 간 자동 동기화 ===")
    ctxA, pgA = open_ctx(b)
    add_subject(pgA, "동기화과목A")
    open_settings(pgA)
    pgA.fill("#syncCode", CODE_A)
    pgA.click("#syncConnect")
    pgA.wait_for_timeout(2500)
    check("A: 연결됨 배지", pgA.inner_text("#syncBadge").strip() == "연결됨", pgA.inner_text("#syncBadge"))
    when = pgA.inner_text("#syncWhen")
    check("A: 방금 동기화됨 표시", "방금 동기화됨" in when or "초 전" in when, when)
    stA = state(pgA)
    check("A: updatedAt 기록됨", (stA or {}).get("updatedAt", 0) > 0, (stA or {}).get("updatedAt"))

    ctxB, pgB = open_ctx(b)
    check("B: 처음엔 과목 시드만", subjects(pgB) == ["청소년문제론", "평생교육방법론", "수어"], subjects(pgB))
    open_settings(pgB)
    pgB.fill("#syncCode", CODE_A)
    pgB.click("#syncConnect")
    pgB.wait_for_timeout(2500)
    check("B: A의 과목을 받음", "동기화과목A" in subjects(pgB), subjects(pgB))
    check("B: 배지 연결됨", pgB.inner_text("#syncBadge").strip() == "연결됨", pgB.inner_text("#syncBadge"))
    pgB.screenshot(path=str(OUT / "공부메이트_v1.4.0_동기화_B수신.png"))

    # B 에서 새 과목 추가 → 2초 디바운스 push → A 가 '지금 동기화' 로 pull
    pgB.click('#sheet-settings .back')
    pgB.click('#menu [data-nav="home"]')
    add_subject(pgB, "폰에서추가B")
    pgB.wait_for_timeout(3500)          # 디바운스 2초 + 전송
    pgA.click("#syncNow")
    pgA.wait_for_timeout(2500)
    subsA = subjects(pgA)
    check("A: B가 추가한 과목을 받음", "폰에서추가B" in subsA, subsA)
    pgB.screenshot(path=str(OUT / "공부메이트_v1.4.0_폰_동기화_연결됨.png"))

    # ── D) 타이머 도는 중에는 시간이 뒤로 가지 않는다
    print("\n=== D) 타이머 실행 중 시간 역행 방지 ===")
    pgA.click('#sheet-settings .back')
    pgA.click('#menu [data-nav="home"]')
    pgA.click("#playBtn")
    pgA.wait_for_timeout(6000)
    before = today_secs(pgA)
    check("A: 타이머로 오늘 시간이 쌓임", before >= 4, before)
    # B 에서 다른 과목을 추가해 B 를 더 새롭게 만든다
    open_settings(pgB)
    pgB.click("#syncNow")
    pgB.wait_for_timeout(1500)
    pgB.click('#sheet-settings .back')
    pgB.click('#menu [data-nav="home"]')
    add_subject(pgB, "폰최신B")
    pgB.wait_for_timeout(4000)
    if not pgA.is_visible("#syncNow"):
        open_settings(pgA)
    pgA.click("#syncNow")               # A 가 더 새 B 자료를 받아들인다
    pgA.wait_for_timeout(3000)
    after = today_secs(pgA)
    check("A: 받은 뒤에도 오늘 시간이 줄지 않음", after + 0.5 >= before, (before, after))
    check("A: 타이머는 계속 실행 중", state(pgA)["timer"]["running"] is True)
    check("A: B의 새 과목도 받음", "폰최신B" in subjects(pgA), subjects(pgA))
    if pgA.is_visible("#syncNow"):
        pgA.click('#sheet-settings .back')
    pgA.click('#menu [data-nav="home"]')
    pgA.click("#playBtn")               # 정지

    # ── E) 다른 코드는 섞이지 않는다
    print("\n=== E) 다른 코드 격리 ===")
    ctxC, pgC = open_ctx(b)
    open_settings(pgC)
    pgC.fill("#syncCode", CODE_B)
    pgC.click("#syncConnect")
    pgC.wait_for_timeout(2500)
    check("C: 다른 코드라 A/B 과목이 안 보임", "동기화과목A" not in subjects(pgC), subjects(pgC))
    ctxC.close()

    ctxA.close()
    ctxB.close()
    b.close()

srv.shutdown()

print()
if errors:
    print("콘솔/페이지 오류:", *errors, sep="\n  ")
print(f"결과: {'ALL PASS' if not fails and not errors else f'실패 {len(fails)}건 / 오류 {len(errors)}건'}")
sys.exit(0 if not fails and not errors else 1)
