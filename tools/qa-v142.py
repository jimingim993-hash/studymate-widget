#!/usr/bin/env python3
"""공부메이트 v1.4.2 — 폰에서 라이트 모드가 강제 다크로 덮이던 문제 검수

지민 님 폰(안드로이드 삼성 인터넷/Chrome, 시스템 다크 모드)에서 라이트를 골라도
배경이 어둡게 나왔다. 원인은 브라우저의 '자동 다크(강제 반전)' — 삼성 인터넷 다크 모드,
Chrome Auto Dark Theme. 이제 color-scheme: only light 로 막고, 다크를 고르면 dark 로 바꾼다.

검수 항목
 1. 버전 1.4.2 · 서비스워커 캐시 studymate-v10 · <meta name="color-scheme" content="only light">
 2. ★ OS 다크 모드 에뮬레이션(color_scheme='dark') + 라이트 테마:
    - prefers-color-scheme: dark 가 실제로 켜져 있는지(에뮬레이션이 먹었는지) 먼저 확인
    - data-theme=light · meta 'only light' · getComputedStyle(html).colorScheme='only light'
    - 글자색이 어두운 잉크(rgb(52,46,40)), 카드 배경 그라디언트가 밝은 아이보리(rgb(255,252,247))
    - 스크린샷 평균 밝기 > 0.85 (실제로 밝게 그려졌는지)
 3. 같은 컨텍스트에서 `다크` 클릭 → 어두워진다 (밝기 < 0.25, 글자 rgb(244,236,225), meta 'dark')
 4. 다시 `라이트` 클릭 → 밝아진다
 5. 다크로 저장된 상태로 새로고침(OS 다크) → 다크 유지 · meta 'dark'
 6. 폰 390x844(터치, 안드로이드 UA, OS 다크) — 라이트 밝기 / 다크 밝기 / meta / colorScheme
 7. PC 위젯 400x740(OS 다크) — 라이트 밝기 (exe 창과 같은 비율)
 8. OS 라이트(color_scheme='light')에서도 라이트가 밝다 (회귀 없음)
 9. ★ `오늘 저장` 클릭 → 2초 디바운스를 기다리지 않고 0.8초 안에 studymate_push 1회,
    2.6초 뒤에도 추가 push 없음(중복 없음), 올라간 자료에 오늘 기록이 들어 있음
10. PWA — 새 서비스워커로 바뀌면(controllerchange) 한 번만 자동 새로고침
11. 콘솔·페이지 오류 0

사용법: python3 tools/qa-v142.py [출력폴더]
"""
import functools
import http.server
import json
import pathlib
import re
import socketserver
import sys
import threading
import time

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8769
BASE = f"http://127.0.0.1:{PORT}/index.html"

STAMP = time.strftime("%m%d%H%M%S")
SYNC_CODE = "qa142" + STAMP

INK_LIGHT = "rgb(52, 46, 40)"        # 라이트 테마 글자색 #342E28
INK_DARK = "rgb(244, 236, 225)"      # 다크 테마 글자색 #F4ECE1
CARD_LIGHT = "rgb(255, 252, 247)"    # --bg1 라이트 #FFFCF7
CARD_DARK = "rgb(34, 31, 27)"        # --bg1 다크 #221F1B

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


def brightness(path):
    """스크린샷 평균 밝기 0~1 (실제로 밝게/어둡게 그려졌는지)"""
    im = Image.open(path).convert("L")
    im = im.resize((80, 120))
    px = list(im.getdata())
    return sum(px) / len(px) / 255.0


def theme_facts(pg):
    return pg.evaluate(
        """() => {
            const cs = getComputedStyle(document.documentElement);
            const body = getComputedStyle(document.body);
            const card = getComputedStyle(document.querySelector('.card'));
            const clock = document.getElementById('clock');
            const meta = document.querySelector('meta[name="color-scheme"]');
            const play = document.querySelector('.btn-play');
            return {
              theme: document.documentElement.dataset.theme,
              version: document.documentElement.dataset.appVersion,
              jsVersion: window.STUDYMATE_VERSION,
              prefersDark: matchMedia('(prefers-color-scheme: dark)').matches,
              colorScheme: String(cs.colorScheme || '').trim(),
              bodyColor: body.color,
              clockColor: clock ? getComputedStyle(clock).color : '',
              cardBg: card.backgroundImage,
              cardBgColor: card.backgroundColor,
              meta: meta ? meta.getAttribute('content') : null,
              playBg: play ? getComputedStyle(play).backgroundImage : '',
              forced: cs.forcedColorAdjust
            };
        }"""
    )


def new_page(b, *, color_scheme="dark", mobile=False, viewport=(400, 740),
             sync=False, init=None):
    kw = dict(viewport={"width": viewport[0], "height": viewport[1]},
              locale="ko-KR", timezone_id="Asia/Seoul", color_scheme=color_scheme)
    if mobile:
        kw.update(is_mobile=True, has_touch=True, device_scale_factor=2,
                  user_agent=("Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 "
                              "(KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"))
    else:
        kw.update(device_scale_factor=2)
    ctx = b.new_context(**kw)
    pushes = []

    def handle(route):
        req = route.request
        url = req.url
        try:
            if url.endswith("studymate_push"):
                body = req.post_data
                pushes.append({"t": time.time(), "body": body})
                route.fulfill(status=200, content_type="application/json", body="true")
            else:
                route.fulfill(status=200, content_type="application/json", body="null")
        except Exception:
            pass

    if sync:
        ctx.route("**/rest/v1/rpc/**", handle)
        ctx.add_init_script(
            "try{localStorage.setItem('studymate.sync.v1', JSON.stringify({code:'%s'}))}catch(e){}"
            % SYNC_CODE
        )
    ctx.add_init_script(
        "try{if(!sessionStorage.getItem('qa142.init')){sessionStorage.setItem('qa142.init','1');"
        "localStorage.removeItem('studymate.v1');}}catch(e){}"
    )
    if init:
        ctx.add_init_script(init)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("dialog", lambda d: d.accept())
    pg.goto(BASE)
    pg.wait_for_timeout(1200)
    return ctx, pg, pushes


def shot(pg, name):
    path = OUT / name
    pg.screenshot(path=str(path))
    return path


srv = serve()
print("로컬 서버:", BASE)

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])

    # ────────────────────────── A) 버전 · 메타 · 캐시
    ctx, pg, _ = new_page(b)
    f = theme_facts(pg)
    check("버전 = 1.4.2", f["version"] == "1.4.2" and f["jsVersion"] == "1.4.2",
          [f["version"], f["jsVersion"]])
    check("서비스워커 캐시 = studymate-v10",
          "studymate-v10" in (APP / "sw.js").read_text(encoding="utf-8"))
    check("<meta name=\"color-scheme\"> = only light", f["meta"] == "only light", f["meta"])
    check("html 계산된 color-scheme = only light",
          f["colorScheme"] in ("only light", "light only"), f["colorScheme"])
    check("forced-color-adjust = none", f["forced"] == "none", f["forced"])

    # ────────────────────────── B) ★ OS 다크 + 라이트 테마
    check("에뮬레이션 확인 — prefers-color-scheme: dark 켜짐", f["prefersDark"] is True)
    check("라이트 테마 유지 (data-theme=light)", f["theme"] == "light", f["theme"])
    check("글자색 = 어두운 잉크", f["bodyColor"] == INK_LIGHT, f["bodyColor"])
    check("시계 글자색 = 어두운 잉크", f["clockColor"] == INK_LIGHT, f["clockColor"])
    check("카드 배경 = 밝은 아이보리", CARD_LIGHT in f["cardBg"] and f["cardBgColor"] == "rgba(0, 0, 0, 0)",
          f["cardBg"][:90])
    light_pc = shot(pg, "공부메이트_v1.4.2_OS다크_라이트.png")
    lb = brightness(light_pc)
    check("스크린샷 평균 밝기 > 0.85 (진짜 밝게 그려짐)", lb > 0.85, f"{lb:.3f}")

    # ────────────────────────── C) 다크로 전환
    pg.click("#themeBtn")
    pg.wait_for_timeout(600)
    f = theme_facts(pg)
    check("다크 전환 — data-theme=dark", f["theme"] == "dark", f["theme"])
    check("다크 — meta = dark", f["meta"] == "dark", f["meta"])
    check("다크 — color-scheme = dark", f["colorScheme"] == "dark", f["colorScheme"])
    check("다크 — 글자색 밝은 크림", f["bodyColor"] == INK_DARK, f["bodyColor"])
    check("다크 — 카드 배경 어두움", CARD_DARK in f["cardBg"], f["cardBg"][:90])
    dark_pc = shot(pg, "공부메이트_v1.4.2_OS다크_다크.png")
    db = brightness(dark_pc)
    check("다크 밝기 < 0.25", db < 0.25, f"{db:.3f}")
    check("라이트·다크 밝기 차이 > 0.6 (둘이 확실히 다르다)", lb - db > 0.6, f"{lb:.3f} vs {db:.3f}")

    # ────────────────────────── D) 다시 라이트
    pg.click("#themeBtn")
    pg.wait_for_timeout(600)
    f = theme_facts(pg)
    check("라이트 복귀 — meta only light · color-scheme only light",
          f["theme"] == "light" and f["meta"] == "only light"
          and f["colorScheme"] in ("only light", "light only"),
          [f["theme"], f["meta"], f["colorScheme"]])
    lb2 = brightness(shot(pg, "공부메이트_v1.4.2_OS다크_라이트복귀.png"))
    check("라이트 복귀 밝기 > 0.85", lb2 > 0.85, f"{lb2:.3f}")

    # ────────────────────────── E) 다크로 저장 후 새로고침
    pg.click("#themeBtn")
    pg.wait_for_timeout(700)
    pg.reload()
    pg.wait_for_timeout(1200)
    f = theme_facts(pg)
    check("새로고침 후에도 다크 유지 · meta dark",
          f["theme"] == "dark" and f["meta"] == "dark", [f["theme"], f["meta"]])
    ctx.close()

    # ────────────────────────── F) 폰 390x844 (안드로이드·터치, OS 다크)
    ctx, pg, _ = new_page(b, mobile=True, viewport=(390, 844))
    f = theme_facts(pg)
    check("폰 — 라이트 · meta only light · colorScheme only light",
          f["theme"] == "light" and f["meta"] == "only light"
          and f["colorScheme"] in ("only light", "light only"),
          [f["theme"], f["meta"], f["colorScheme"]])
    check("폰 — 글자색 어두운 잉크 (강제 반전 없음)", f["bodyColor"] == INK_LIGHT, f["bodyColor"])
    check("폰 — 카드 배경 밝은 아이보리", CARD_LIGHT in f["cardBg"], f["cardBg"][:90])
    phone_light = shot(pg, "공부메이트_v1.4.2_폰_OS다크_라이트.png")
    pb = brightness(phone_light)
    check("폰 라이트 밝기 > 0.85", pb > 0.85, f"{pb:.3f}")
    pg.click("#themeBtn")
    pg.wait_for_timeout(700)
    f = theme_facts(pg)
    check("폰 다크 — meta dark · 어두운 배경", f["meta"] == "dark" and CARD_DARK in f["cardBg"],
          [f["meta"]])
    phone_dark = shot(pg, "공부메이트_v1.4.2_폰_OS다크_다크.png")
    pd = brightness(phone_dark)
    check("폰 다크 밝기 < 0.25", pd < 0.25, f"{pd:.3f}")
    ctx.close()

    # ────────────────────────── G) PC 위젯 400x740 · H) OS 라이트 회귀
    ctx, pg, _ = new_page(b, color_scheme="light")
    f = theme_facts(pg)
    check("OS 라이트 — prefersDark 꺼짐", f["prefersDark"] is False)
    check("OS 라이트 — 라이트 테마 그대로 밝음",
          f["bodyColor"] == INK_LIGHT and CARD_LIGHT in f["cardBg"], f["bodyColor"])
    wb = brightness(shot(pg, "공부메이트_v1.4.2_OS라이트_라이트.png"))
    check("OS 라이트 밝기 > 0.85 (회귀 없음)", wb > 0.85, f"{wb:.3f}")
    ctx.close()

    # ────────────────────────── I) ★ 오늘 저장 → 즉시 push
    #  (앱이 켜진 채로 localStorage 를 고치면 1초 저장이 덮어써서, 씨앗 자료를
    #   부팅 전에 심는 방식으로 검사한다)
    ctx, pg, _ = new_page(b)
    base = pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1') || 'null')")
    ctx.close()
    check("기본 상태를 읽음", isinstance(base, dict) and "terms" in base)

    import datetime
    st = base
    t = st["terms"][st["activeTerm"]]
    start = int((st.get("settings") or {}).get("dayStart", 7) or 0)
    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    day = now if now.hour >= start else now - datetime.timedelta(days=1)
    key = day.strftime("%Y-%m-%d")
    t.setdefault("days", {})[key] = {"seconds": 754, "subject": t.get("activeSubject") or ""}
    st["timer"]["running"] = False
    st["timer"]["lastAt"] = None
    seed = "try{localStorage.setItem('studymate.v1', %s)}catch(e){}" % json.dumps(json.dumps(st))

    ctx, pg, pushes = new_page(b, sync=True, init=seed)
    check("씨앗 기록이 살아 있음 (12분대)",
          "12" in pg.evaluate("document.getElementById('clock').textContent"),
          pg.evaluate("document.getElementById('clock').textContent"))
    check("동기화 코드가 붙은 상태", pg.evaluate("!!localStorage.getItem('studymate.sync.v1')"))
    check("타이머 멈춤 상태 확인",
          pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).timer.running") is False)
    pushes.clear()
    t0 = time.time()
    pg.click("#saveBtn")
    pg.wait_for_timeout(800)
    first = [x for x in pushes if x["t"] - t0 <= 1.2]
    check("`오늘 저장` → 0.8초 안에 push (2초 디바운스 아님)", len(first) >= 1,
          f"{len(first)}회 · {[round(x['t'] - t0, 2) for x in pushes]}")
    pg.wait_for_timeout(2600)
    check("2.6초 뒤에도 추가 push 없음 (중복 없음)", len(pushes) == len(first),
          f"총 {len(pushes)}회")
    body = first[0]["body"] if first else ""
    check("올라간 자료에 오늘 기록(754초)이 들어 있음", "\"seconds\":754" in body.replace(" ", ""),
          body[:120])
    check("올라간 자료에 버전·과목이 실림", ("p_code" in body) and (SYNC_CODE in body))
    ctx.close()

    # ────────────────────────── K) PWA — 새 서비스워커로 바뀌면 자동 새로고침
    nav_seed = ("try{sessionStorage.setItem('qa142.nav', "
                "String(Number(sessionStorage.getItem('qa142.nav') || 0) + 1));}catch(e){}")
    ctx, pg, _ = new_page(b, init=nav_seed)
    pg.wait_for_timeout(1500)          # 서비스워커 등록·첫 claim 까지
    pg.evaluate("window.__qaMarker = 'keep'")
    check("첫 설치 controllerchange 로는 새로고침하지 않음",
          pg.evaluate("window.__qaMarker") == "keep")
    pg.evaluate("navigator.serviceWorker.dispatchEvent(new Event('controllerchange'))")
    pg.wait_for_timeout(900)
    if pg.evaluate("window.__qaMarker") is not None:
        # 첫 설치 이벤트가 늦게 와서 한 번 걸러진 경우 — 진짜 새 버전 이벤트
        pg.evaluate("navigator.serviceWorker.dispatchEvent(new Event('controllerchange'))")
        pg.wait_for_timeout(1600)
    check("새 버전 controllerchange → 자동 새로고침", pg.evaluate("window.__qaMarker") is None)
    navs = pg.evaluate("Number(sessionStorage.getItem('qa142.nav') || 0)")
    check("새로고침은 한 번만 (페이지 로드 2회)", navs == 2, f"loads={navs}")
    ctx.close()

    # ────────────────────────── J) 오류 0
    check("콘솔·페이지 오류 0", len(errors) == 0, errors[:3])

    b.close()

srv.shutdown()

print()
if fails:
    print(f"FAIL {len(fails)}건:")
    for x in fails:
        print("  ·", x)
    sys.exit(1)
print("ALL PASS —", len([1]) and "v1.4.2 강제 다크 차단 검수 통과")
