#!/usr/bin/env python3
"""공부메이트 v1.4.1 — '동기화 연결 뒤 < 설정 으로 홈 복귀' 핫픽스 검수

지민 님이 .exe(Electron) 창에서 겪은 증상: 설정에서 기기 간 동기화를 연결한 뒤
머리줄의 `‹` 를 눌러도 홈으로 안 돌아가고 F5(새로고침)를 눌러야 했다.

검수 항목
 1. 버전 표시 data-app-version · window.STUDYMATE_VERSION = 1.4.1, 서비스워커 캐시 studymate-v9
 2. 머리줄 클릭 영역 — `‹` 가 38x34px 이상이고, 그 상자 안 어디를 눌러도(가장자리 2px 포함)
    `‹` 버튼이 잡힌다(예전에는 12x22px · 나머지는 창 드래그 영역).
 3. -webkit-app-region — 머리줄·spacer 는 drag(창 이동), `‹`·제목·`✕` 는 no-drag.
 4. 4개 시트(학기·꾸미기·설정·사용법) 모두 `‹` / 제목 / `✕` 로 닫히고 홈으로 돌아온다.
 5. Escape 키로 닫힌다 (입력칸에 커서가 있어도).
 6. ★ 신고 시나리오 실측 — 설정 열기 → 동기화 코드 입력 → `연결` 클릭 →
    배지 `연결됨` 확인 → 머리줄 `‹` 클릭 → 홈 복귀. 이어서 열었다 닫기를 반복해도 그대로.
 7. 배경 동기화(18초 주기)가 도는 중에도 열린 시트가 저절로 닫히지 않고, `‹` 는 계속 동작.
 8. 폰 390x844(터치) — `‹` 44px, 제목 탭으로도 닫힘.
 9. 콘솔·페이지 오류 0

사용법: python3 tools/qa-v141.py [출력폴더]
"""
import functools
import http.server
import json
import pathlib
import socketserver
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8767
BASE = f"http://127.0.0.1:{PORT}/index.html"

STAMP = time.strftime("%m%d%H%M%S")
SYNC_CODE = "qa141" + STAMP          # 실행마다 새 코드 — 클라우드에 남은 지난 검수 자료와 섞이지 않게

SHEETS = [("term", "학기"), ("deco", "꾸미기"), ("settings", "설정"), ("guide", "사용법")]
NAV_OF = {"term": "termBtn", "deco": "deco", "settings": "settings", "guide": "guide"}

fails = []
errors = []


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
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def open_sheet(pg, key):
    """시트 열기 — 학기는 상단 학기 칩, 나머지는 상단 메뉴 (다른 시트가 열려 있으면 먼저 닫는다)"""
    for k, _ in SHEETS:
        if sheet_open(pg, k):
            pg.click(f"#sheet-{k} .sheet-head .x")
            pg.wait_for_timeout(360)
    if key == "term":
        pg.click("#termBtn")
    else:
        pg.click(f'#menu [data-nav="{key}"]')
    pg.wait_for_timeout(420)


def sheet_open(pg, key):
    return pg.evaluate("k => document.getElementById('sheet-' + k).classList.contains('open')", key)


def home_visible(pg):
    """홈이 실제로 보이고 클릭을 받는 상태인가 (열린 시트가 덮고 있지 않은가)"""
    return pg.evaluate(
        """() => {
            const open = ['deco','settings','guide','term']
              .filter(k => document.getElementById('sheet-' + k).classList.contains('open'));
            if (open.length) return 'still-open:' + open.join(',');
            const hero = document.getElementById('hero').getBoundingClientRect();
            const el = document.elementFromPoint(hero.left + 40, hero.top / 2 + hero.bottom / 2);
            if (!el || !el.closest('#homeView')) return 'home-not-on-top:' + (el ? el.className : 'null');
            const on = document.querySelector('#menu [data-nav="home"]');
            if (!on || !on.classList.contains('on')) return 'menu-tab-not-home';
            return 'ok';
        }"""
    )


def back_box(pg, key):
    return pg.evaluate(
        """k => {
            const b = document.querySelector('#sheet-' + k + ' .sheet-head .back');
            const r = b.getBoundingClientRect();
            return {x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2};
        }""",
        key,
    )


def timer_state(pg):
    """저장된 상태에서 타이머와 오늘(공부일) 초를 읽는다"""
    st = json.loads(pg.evaluate("localStorage.getItem('studymate.v1') || 'null'"))
    t = st.get("timer") or {}
    import datetime
    tz = datetime.timezone(datetime.timedelta(hours=9))
    now = datetime.datetime.now(tz)
    start = int((st.get("settings") or {}).get("dayStart", 7) or 0)
    day = now if now.hour >= start else now - datetime.timedelta(days=1)
    key = day.strftime("%Y-%m-%d")
    term = st["terms"][st["activeTerm"]]
    secs = float(((term.get("days") or {}).get(key) or {}).get("seconds") or 0)
    return {
        "running": bool(t.get("running")),
        "changedAt": int(t.get("runningChangedAt") or 0),
        "owner": t.get("ownerId") or "",
        "seconds": secs,
        "activeSubject": term.get("activeSubject") or "",
        "device": pg.evaluate("localStorage.getItem('studymate.device.v1') || ''"),
    }


def live_seconds(pg):
    """화면 시계(#clock)에 찍힌 오늘 시간(초) — 저장 지연에 가려지지 않는 실제 표시값"""
    txt = pg.evaluate("document.getElementById('clock').textContent")
    nums = [int(x) for x in __import__("re").findall(r"\d+", txt)]
    while len(nums) < 3:
        nums.append(0)
    return nums[0] * 3600 + nums[1] * 60 + nums[2]


def wait_for(fn, timeout, step=0.5):
    end = time.time() + timeout
    while time.time() < end:
        if fn():
            return True
        time.sleep(step)
    return False


srv = serve()
print("로컬 서버:", BASE)

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])

    def new_page(mobile=False, viewport=(400, 740)):
        kw = dict(viewport={"width": viewport[0], "height": viewport[1]},
                  locale="ko-KR", timezone_id="Asia/Seoul")
        if mobile:
            kw.update(is_mobile=True, has_touch=True, device_scale_factor=2,
                      user_agent=("Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 "
                                  "(KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"))
        else:
            kw.update(device_scale_factor=2)
        ctx = b.new_context(**kw)
        ctx.add_init_script("try{localStorage.clear()}catch(e){}")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
        pg.on("dialog", lambda d: d.accept())
        pg.goto(BASE)
        pg.wait_for_timeout(1000)
        return ctx, pg

    # ────────────────────────────── A) 버전·캐시
    ctx, pg = new_page()
    check("버전 표시 = 1.4.1",
          pg.evaluate("document.documentElement.dataset.appVersion") == "1.4.1"
          and pg.evaluate("window.STUDYMATE_VERSION") == "1.4.1",
          pg.evaluate("[document.documentElement.dataset.appVersion, window.STUDYMATE_VERSION]"))
    sw = (APP / "sw.js").read_text(encoding="utf-8")
    check("서비스워커 캐시 = studymate-v9", "studymate-v9" in sw)

    # ────────────────────────────── B) 머리줄 클릭 영역
    open_sheet(pg, "settings")
    box = back_box(pg, "settings")
    check("`‹` 클릭 영역 38x34px 이상", box["w"] >= 38 and box["h"] >= 34,
          f"{box['w']:.1f}x{box['h']:.1f} (예전 12.5x22)")

    hits = pg.evaluate(
        """() => {
            const b = document.querySelector('#sheet-settings .sheet-head .back');
            const r = b.getBoundingClientRect();
            const pts = {
              center: [r.x + r.width/2, r.y + r.height/2],
              left:   [r.x + 2, r.y + r.height/2],
              right:  [r.right - 2, r.y + r.height/2],
              top:    [r.x + r.width/2, r.y + 2],
              bottom: [r.x + r.width/2, r.bottom - 2]
            };
            const out = {};
            for (const [k, [x, y]] of Object.entries(pts)) {
              const el = document.elementFromPoint(x, y);
              out[k] = el ? (el.classList.contains('back') ? 'back' : (el.className || el.tagName)) : 'null';
            }
            return out;
        }"""
    )
    check("`‹` 상자 안 5곳(가운데·좌·우·위·아래 가장자리) 모두 `‹` 가 잡힘",
          all(v == "back" for v in hits.values()), json.dumps(hits, ensure_ascii=False))

    reg = pg.evaluate(
        """() => {
            const g = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).webkitAppRegion : null; };
            return {
              head: g('#sheet-settings .sheet-head'),
              back: g('#sheet-settings .sheet-head .back'),
              title: g('#sheet-settings .sheet-head b'),
              x: g('#sheet-settings .sheet-head .x'),
              spacer: g('#sheet-settings .sheet-head .spacer'),
              body: g('#sheet-settings .sheet-body')
            };
        }"""
    )
    check("창 이동(drag) = 머리줄·spacer / no-drag = `‹`·제목·`✕`",
          reg["head"] == "drag" and reg["spacer"] == "drag" and reg["body"] == "no-drag"
          and reg["back"] == "no-drag" and reg["title"] == "no-drag" and reg["x"] == "no-drag",
          json.dumps(reg, ensure_ascii=False))
    check("머리줄에 닫기(✕) 버튼이 보인다",
          pg.is_visible("#sheet-settings .sheet-head .x"))

    # ────────────────────────────── C) 4개 시트 × 3가지 닫기 방법
    def close_by_back(key):
        r = back_box(pg, key)
        pg.mouse.click(r["cx"], r["cy"])
        pg.wait_for_timeout(420)
        return not sheet_open(pg, key) and home_visible(pg) == "ok"

    # `‹` 상자의 오른쪽 끝(예전에는 드래그 영역이던 자리)을 실제로 눌러도 닫히는지
    open_sheet(pg, "settings")
    edge = pg.evaluate(
        """() => { const r = document.querySelector('#sheet-settings .sheet-head .back').getBoundingClientRect();
                   return {x: r.right - 2, y: r.y + r.height / 2, old: r.x + 12.5 + 3}; }"""
    )
    pg.mouse.click(edge["x"], edge["y"])
    pg.wait_for_timeout(420)
    check("`‹` 상자 오른쪽 끝을 눌러도 닫힘 (예전엔 12.5px 밖 → 창 끌기)", home_visible(pg) == "ok",
          f"click x={edge['x']:.1f} (예전 버튼 오른쪽 끝 {edge['old']:.1f})")

    for cur, label in SHEETS:
        open_sheet(pg, cur)
        opened = sheet_open(pg, cur)
        ok = close_by_back(cur) if opened else False
        check(f"[{label}] 열기 → `‹` 클릭 → 홈 복귀", ok,
              "" if ok else f"opened={opened} state={home_visible(pg)}")

    for cur, label in SHEETS:
        open_sheet(pg, cur)
        pg.click(f"#sheet-{cur} .sheet-head b")
        pg.wait_for_timeout(420)
        ok = (not sheet_open(pg, cur)) and home_visible(pg) == "ok"
        check(f"[{label}] 제목 눌러도 홈 복귀", ok, "" if ok else home_visible(pg))

    for cur, label in SHEETS:
        open_sheet(pg, cur)
        pg.click(f"#sheet-{cur} .sheet-head .x")
        pg.wait_for_timeout(420)
        ok = (not sheet_open(pg, cur)) and home_visible(pg) == "ok"
        check(f"[{label}] `✕` 눌러도 홈 복귀", ok, "" if ok else home_visible(pg))

    # 머리줄 왼쪽 여백(제목 오른쪽 빈 곳) 클릭 — 드래그용 spacer 는 제외
    open_sheet(pg, "settings")
    hb = pg.evaluate(
        """() => { const r = document.getElementById('sheet-settings').querySelector('.sheet-head').getBoundingClientRect();
                   return {x: r.x + 5, y: r.y + r.height / 2}; }"""
    )
    pg.mouse.click(hb["x"], hb["y"])
    pg.wait_for_timeout(420)
    check("머리줄 왼쪽 여백을 눌러도 홈 복귀", home_visible(pg) == "ok", home_visible(pg))

    # 마우스가 머리줄 위에 있을 때(호버) `‹` 가 보이는지 — 스크린샷용
    open_sheet(pg, "settings")
    pg.hover("#sheet-settings .sheet-head .back")
    pg.wait_for_timeout(250)

    # ────────────────────────────── D) Escape
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(420)
    check("Escape 로 닫힘", not sheet_open(pg, "settings") and home_visible(pg) == "ok")

    open_sheet(pg, "settings")
    pg.click("#syncCode")
    pg.wait_for_timeout(120)
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(420)
    check("동기화 코드 입력칸에 커서가 있어도 Escape 로 닫힘",
          not sheet_open(pg, "settings") and home_visible(pg) == "ok")

    # ────────────────────────────── E) ★ 신고 시나리오: 동기화 연결 → `< 설정` → 홈
    open_sheet(pg, "settings")
    pg.screenshot(path=str(OUT / "공부메이트_v1.4.1_설정_머리줄.png"))
    pg.fill("#syncCode", SYNC_CODE)
    pg.click("#syncConnect")
    try:
        pg.wait_for_function(
            "() => { const b = document.getElementById('syncBadge'); return b && b.textContent.trim() === '연결됨'; }",
            timeout=15000,
        )
        connected = True
    except Exception as e:  # noqa: BLE001
        connected = False
        print("   연결 대기 실패:", str(e).splitlines()[0][:160])
    badge = pg.evaluate("document.getElementById('syncBadge').textContent.trim()")
    when = pg.evaluate("(document.getElementById('syncWhen') || {}).textContent || ''")
    check("설정에서 동기화 코드 연결 → 배지 '연결됨'", connected and badge == "연결됨", f"{badge} {when}")

    # 연결 직후 토스트가 떠 있는 그 순간에 `‹` 를 누른다 (지민 님이 겪은 그 장면)
    toast_on = pg.evaluate("document.getElementById('toast').classList.contains('show')")
    pg.screenshot(path=str(OUT / "공부메이트_v1.4.1_동기화_연결됨.png"))
    r = back_box(pg, "settings")
    pg.mouse.click(r["cx"], r["cy"])
    pg.wait_for_timeout(450)
    state_after = home_visible(pg)
    check("★ 동기화 연결 직후 `‹` 클릭 → 홈 복귀", state_after == "ok",
          f"toast={toast_on} state={state_after}")
    pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / "공부메이트_v1.4.1_연결후_홈복귀.png"))

    # 열었다 닫기 반복 (연결된 상태에서 상태가 굳지 않는지)
    repeat_ok = True
    for i in range(4):
        open_sheet(pg, "settings")
        if not sheet_open(pg, "settings"):
            repeat_ok = False
            break
        ok = close_by_back("settings")
        if not ok:
            repeat_ok = False
            break
    check("연결된 상태에서 설정 열기→`‹` 닫기 4회 반복 모두 홈 복귀", repeat_ok, home_visible(pg))

    # ────────────────────────────── F) 배경 동기화(18초)가 도는 중에도 시트가 살아 있는지
    open_sheet(pg, "settings")
    pg.wait_for_timeout(19500)   # SYNC_PULL_EVERY(18초) 한 번 지나가게
    still = sheet_open(pg, "settings")
    ok = close_by_back("settings") if still else False
    check("배경 동기화 1회 지난 뒤에도 시트 유지 + `‹` 로 홈 복귀", still and ok,
          f"still_open={still} state={home_visible(pg)}")

    # ────────────────────────────── G) 폰 390x844 (터치)
    ctx2, phone = new_page(mobile=True, viewport=(390, 844))
    phone.click('#menu [data-nav="settings"]')
    phone.wait_for_timeout(500)
    pbox = back_box(phone, "settings")
    check("폰 `‹` 터치 영역 44x40px 이상", pbox["w"] >= 44 and pbox["h"] >= 40,
          f"{pbox['w']:.1f}x{pbox['h']:.1f}")
    phone.screenshot(path=str(OUT / "공부메이트_v1.4.1_폰_설정_머리줄.png"))
    phone.tap("#sheet-settings .sheet-head .back")
    phone.wait_for_timeout(450)
    check("폰에서 `‹` 탭 → 홈 복귀", home_visible(phone) == "ok", home_visible(phone))
    phone.click('#menu [data-nav="settings"]')
    phone.wait_for_timeout(450)
    phone.tap("#sheet-settings .sheet-head b")
    phone.wait_for_timeout(450)
    check("폰에서 제목 탭 → 홈 복귀", home_visible(phone) == "ok", home_visible(phone))
    phone.screenshot(path=str(OUT / "공부메이트_v1.4.1_폰_홈복귀.png"))

    # ────────────────────────────── H) .exe 내장 화면과 같은 file:// 조건
    ctx3 = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                         locale="ko-KR", timezone_id="Asia/Seoul")
    ctx3.add_init_script("try{localStorage.clear()}catch(e){}")
    fp = ctx3.new_page()
    fp.on("pageerror", lambda e: errors.append("file pageerror: " + str(e)))
    fp.on("console", lambda m: errors.append("file console: " + m.text) if m.type == "error" else None)
    fp.on("dialog", lambda d: d.accept())
    fp.goto((APP / "index.html").as_uri())
    fp.wait_for_timeout(1200)
    fp.click('#menu [data-nav="settings"]')
    fp.wait_for_timeout(450)
    fp.fill("#syncCode", SYNC_CODE + "f")
    fp.click("#syncConnect")
    try:
        fp.wait_for_function(
            "() => { const b = document.getElementById('syncBadge'); return b && b.textContent.trim() === '연결됨'; }",
            timeout=15000,
        )
        fconn = True
    except Exception as e:  # noqa: BLE001
        fconn = False
        print("   file:// 연결 대기 실패:", str(e).splitlines()[0][:160])
    fbadge = fp.evaluate("document.getElementById('syncBadge').textContent.trim()")
    check("file://(=.exe 내장 화면)에서도 동기화 연결", fconn and fbadge == "연결됨", fbadge)
    fr = back_box(fp, "settings")
    fp.mouse.click(fr["cx"], fr["cy"])
    fp.wait_for_timeout(450)
    fstate = fp.evaluate(
        """() => ['deco','settings','guide','term'].filter(k => document.getElementById('sheet-' + k).classList.contains('open')).length
                   ? 'still-open' : 'ok'"""
    )
    check("file:// 에서 연결 직후 `‹` → 시트 닫힘", fstate == "ok", fstate)
    fp.screenshot(path=str(OUT / "공부메이트_v1.4.1_file_연결후_홈복귀.png"))

    # ────────────────────────────── I) 기기 간 타이머 시작/일시정지 연동 (v1.4.1 추가)
    TCODE = "qa141tmr" + STAMP

    def new_device():
        c = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                          locale="ko-KR", timezone_id="Asia/Seoul")
        c.add_init_script("try{localStorage.clear()}catch(e){}")
        p = c.new_page()
        p.on("pageerror", lambda e: errors.append("timer pageerror: " + str(e)))
        p.on("console", lambda m: errors.append("timer console: " + m.text) if m.type == "error" else None)
        p.on("dialog", lambda d: d.accept())
        p.goto(BASE)
        p.wait_for_timeout(1000)
        return c, p

    ctxA, A = new_device()
    ctxB, B = new_device()
    for pgd in (A, B):
        pgd.click('#menu [data-nav="settings"]')
        pgd.wait_for_timeout(350)
        pgd.fill("#syncCode", TCODE)
        pgd.click("#syncConnect")
        try:
            pgd.wait_for_function(
                "() => { const b = document.getElementById('syncBadge'); return b && b.textContent.trim() === '연결됨'; }",
                timeout=20000)
        except Exception as e:  # noqa: BLE001
            print("   타이머 연동 — 연결 대기 실패:", str(e).splitlines()[0][:140])
        pgd.keyboard.press("Escape")
        pgd.wait_for_timeout(400)

    check("두 기기 다른 deviceId", bool(timer_state(A)["device"]) and timer_state(A)["device"] != timer_state(B)["device"],
          f"A={timer_state(A)['device']} B={timer_state(B)['device']}")

    # A에 과목을 만들고 그 과목으로 시작 → B도 같은 과목을 보는지
    A.click('#tabs [data-tab="subject"]')
    A.wait_for_timeout(250)
    A.fill("#subjInput", "타이머연동")
    A.press("#subjInput", "Enter")
    A.wait_for_timeout(500)
    subj_id = A.evaluate(
        """() => { const st = JSON.parse(localStorage.getItem('studymate.v1'));
                   const t = st.terms[st.activeTerm];
                   const s = t.subjects.find(x => x.name === '타이머연동'); return s ? s.id : ''; }"""
    )
    A.click(f'[data-pick-subject="{subj_id}"]')
    A.wait_for_timeout(400)
    check("A에서 과목 선택", bool(subj_id) and timer_state(A)["activeSubject"] == subj_id,
          timer_state(A)["activeSubject"])

    # ★ 1) A 시작 → B도 몇 초 안에 running
    t0 = time.time()
    A.click("#playBtn")
    followed = wait_for(lambda: timer_state(B)["running"], 9)
    follow_sec = time.time() - t0
    check("★ A `시작` → B 자동 시작 (9초 안)", followed, f"{follow_sec:.1f}초")
    check("B가 따라올 때 선택 과목도 A와 같아짐", followed and timer_state(B)["activeSubject"] == subj_id,
          timer_state(B)["activeSubject"])

    # ★ 2) 10초 뒤 양쪽 오늘 시간이 2배(20초)로 뛰지 않는지 (화면 시계 기준)
    time.sleep(10)
    a, bstate = timer_state(A), timer_state(B)
    liveA, liveB = live_seconds(A), live_seconds(B)
    elapsed = time.time() - t0
    no_double = max(liveA, liveB) <= elapsed + 2.0
    similarly = abs(liveA - liveB) <= 6.0
    both_counting = min(liveA, liveB) >= 5.0
    check("★ 10초 뒤 화면 시계가 2배가 아님 (Math.max 병합 · 양쪽 비슷)",
          no_double and both_counting and similarly,
          f"A={liveA}s B={liveB}s 저장값 A={a['seconds']:.1f}s B={bstate['seconds']:.1f}s 경과={elapsed:.1f}s")

    # ★ 3) B 일시정지 → A도 멈춤
    t1 = time.time()
    B.click("#playBtn")
    stopped = wait_for(lambda: not timer_state(A)["running"], 9)
    stop_sec = time.time() - t1
    check("★ B `일시정지` → A 자동 정지 (9초 안)", stopped, f"{stop_sec:.1f}초")
    a2, b2 = timer_state(A), timer_state(B)
    check("정지 후 양쪽 running=false", (not a2["running"]) and (not b2["running"]),
          f"A={a2['running']} B={b2['running']}")
    check("마지막으로 누른 기기(B)가 ownerId", b2["owner"] and b2["owner"] == b2["device"],
          f"owner={b2['owner']}")

    # 정지한 뒤 두 기기의 화면 시간이 같아지는지 (많이 갖고 있던 쪽이 올려서 맞춘다)
    converged = wait_for(lambda: abs(live_seconds(A) - live_seconds(B)) <= 2, 14)
    liveA2, liveB2 = live_seconds(A), live_seconds(B)
    check("정지 뒤 14초 안에 양쪽 화면 시간이 같아짐", converged, f"A={liveA2}s B={liveB2}s")
    check("정지 후에도 화면 시계가 2배가 아님", max(liveA2, liveB2) <= elapsed + stop_sec + 6.0,
          f"A={liveA2}s B={liveB2}s 경과={elapsed + stop_sec:.1f}s")

    # 정지 후에는 시간이 늘지 않는지
    secs_before = live_seconds(A)
    time.sleep(3)
    check("정지 뒤에는 화면 시계가 늘지 않음", abs(live_seconds(A) - secs_before) <= 1,
          f"{secs_before}s → {live_seconds(A)}s")
    A.screenshot(path=str(OUT / "공부메이트_v1.4.1_타이머연동_A.png"))
    B.screenshot(path=str(OUT / "공부메이트_v1.4.1_타이머연동_B.png"))

    ctxA.close()
    ctxB.close()

    check("콘솔·페이지 오류 0", len(errors) == 0, "; ".join(errors[:3]))

    b.close()

srv.shutdown()
print()
print("결과:", "ALL PASS" if not fails else "FAIL — " + ", ".join(fails))
sys.exit(0 if not fails else 1)
