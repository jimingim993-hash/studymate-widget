#!/usr/bin/env python3
"""공부메이트 v1.4.10 — 설정 창 정리 검수

지민 님 피드백: "설정 창에 기능이 많아져서 한눈에 복잡해 보인다".
→ 기본 설정(테마·알림·목표·시급·D-day)만 펼쳐 두고,
  '기록 · 부가 기능' / '동기화 · 백업' 은 한 줄 요약이 붙은 접기 상자로 묶었다.
  항목(id·동작)은 하나도 지우지 않았다.

검수 항목
 1. 버전 1.4.10 · 서비스워커 캐시 studymate-v18 · package/main/app 일치
 2. 설정을 열면: 기본 설정 펼침 · 두 상자 접힘 · 요약 한 줄(타임랩스/동기화 상태·버전)
 3. 예전 설정 항목 25개 id 가 모두 살아 있다 (지운 기능 없음)
 4. 접기 상자: 누르면 펼쳐지고(aria-expanded=true) 다시 누르면 접힌다
 5. 기록 상자 안: 타임랩스 · 리포트 PDF 버튼이 보이고, 타임랩스를 '타임라인'으로 바꾸면
    요약 줄이 '타임랩스 타임라인' 으로 바뀐다
 6. 동기화 상자 안: 동기화 칸·백업·복원·오늘 비우기·전체 초기화·오류 제보가 그대로 있다
 7. 기본 설정 조작 회귀 없음: 테마(다크/라이트) · 공부 목표(없음/목표)
 8. 리포트 [이번 주] → 리포트 창이 열린다 (기능 유지)
 9. 오류 제보 → 제보 시트가 열린다
10. 시트를 닫았다 다시 열어도 펼쳐 둔 상자는 그대로 (같은 화면을 쓰는 동안 기억)
11. PC 400x740 · 폰 390x844(터치) 둘 다 가로 넘침 없음 · 콘솔 오류 0
12. 폰에서 접기 제목 줄 높이 44px 이상 · 글자 12px 이상 (손가락으로 누를 수 있게)
13. 스크린샷: PC(접힘·기록 펼침·동기화 펼침·다크), 폰(접힘·동기화 펼침)

사용법: python3 tools/qa-v1410.py [출력폴더]
"""
import functools
import http.server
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
PORT = 8785
BASE = f"http://127.0.0.1:{PORT}/index.html"
STAMP = time.strftime("%m%d%H%M%S")

fails = []
errors = []


def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (f" — {detail}" if detail else ""))
    if not cond:
        fails.append(name)


def note_errors(page, where):
    def on_err(e):
        errors.append(f"{where}: {e}")

    def on_console(m):
        if m.type == "error":
            errors.append(f"{where} console: {m.text}")

    page.on("pageerror", on_err)
    page.on("console", on_console)


# ── 예전 설정 창에 있던 항목 (하나도 사라지면 안 된다) ─────────────────
LEGACY_IDS = [
    "syncBox", "syncCode", "syncConnect", "syncBadge", "syncWhen", "syncNow",
    "syncWarn", "syncRekey", "syncRandom", "syncOff", "syncHint",
    "installBox", "installBtn2", "installHint",
    "goalSeg", "goalRow", "setGoal", "goalModeHint", "setDayStart",
    "setWage", "setDdayName", "setDdayDate", "wageHint",
    "backupBtn", "restoreBtn", "restoreFile", "clearTodayBtn", "resetAllBtn", "savePath",
    "themeSeg", "miniTopSeg", "miniTopHint", "notiRow", "notiHint",
    "tlSeg", "tlHint",
]

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(APP))
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", PORT), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

# ── 1. 파일 정적 검사 ───────────────────────────────────────────────
pkg = (ROOT / "package.json").read_text(encoding="utf-8")
main_js = (ROOT / "electron" / "main.js").read_text(encoding="utf-8")
app_js = (ROOT / "app" / "app.js").read_text(encoding="utf-8")
html = (ROOT / "app" / "index.html").read_text(encoding="utf-8")
sw = (ROOT / "app" / "sw.js").read_text(encoding="utf-8")
check("1a 버전 1.4.10 (package/main/app.html/app.js)",
      '"version": "1.4.10"' in pkg and "const APP_VERSION = '1.4.10';" in main_js
      and 'data-app-version="1.4.10"' in html and "const APP_VERSION = '1.4.10';" in app_js)
check("1b 서비스워커 캐시 studymate-v18", "const CACHE = 'studymate-v18';" in sw)
check("1c 설정 접기 상자 두 개가 HTML 에 있다", html.count('class="set-fold"') == 2)

with sync_playwright() as p:
    browser = p.chromium.launch()

    # ── 2. PC 위젯 창(400x740) ─────────────────────────────────────
    ctx = browser.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2)
    page = ctx.new_page()
    note_errors(page, "PC")
    page.goto(BASE)
    page.wait_for_timeout(900)
    page.click('button[data-nav="settings"]')
    page.wait_for_timeout(600)

    check("2a 기본 설정이 펼쳐 보인다", page.is_visible("#themeSeg") and page.is_visible("#goalSeg")
          and page.is_visible("#setWage") and page.is_visible("#setDayStart"))
    check("2b 두 상자는 처음엔 접혀 있다",
          (not page.is_visible("#foldRecordBody")) and (not page.is_visible("#foldSyncBody")))
    rec_sum = page.inner_text("#foldRecordSum")
    syn_sum = page.inner_text("#foldSyncSum")
    check("2c 요약 한 줄 — 기록 상자", "타임랩스" in rec_sum and "리포트" in rec_sum, rec_sum)
    check("2d 요약 한 줄 — 동기화 상자", "미연결" in syn_sum and "1.4.10" in syn_sum, syn_sum)
    check("2e 제목 줄 aria-expanded=false",
          page.get_attribute('.set-fold-head[data-fold="record"]', "aria-expanded") == "false")

    body_h = page.evaluate("""() => {
        const b = document.querySelector('#sheet-settings .sheet-body');
        return { scroll: b.scrollHeight, client: b.clientHeight, w: b.scrollWidth, cw: b.clientWidth };
    }""")
    check("2f 접힌 상태는 스크롤 없이 한 화면", body_h["scroll"] <= body_h["client"] + 2,
          f"{body_h['scroll']}px / {body_h['client']}px")
    check("2g 가로 넘침 없음", body_h["w"] <= body_h["cw"] + 1)

    missing = page.evaluate("""(ids) => ids.filter((id) => !document.getElementById(id))""", LEGACY_IDS)
    check("3 예전 설정 항목 id 35개 모두 존재", not missing, ",".join(missing))
    page.screenshot(path=str(OUT / f"v1410-pc-closed-{STAMP}.png"))

    # 4. 접기/펼치기
    page.click('.set-fold-head[data-fold="record"]')
    page.wait_for_timeout(350)
    check("4a 기록 상자 펼침", page.is_visible("#foldRecordBody")
          and page.get_attribute('.set-fold-head[data-fold="record"]', "aria-expanded") == "true")
    page.click('.set-fold-head[data-fold="record"]')
    page.wait_for_timeout(350)
    check("4b 다시 누르면 접힘", not page.is_visible("#foldRecordBody")
          and page.get_attribute('.set-fold-head[data-fold="record"]', "aria-expanded") == "false")

    # 5. 기록 상자 내용
    page.click('.set-fold-head[data-fold="record"]')
    page.wait_for_timeout(350)
    check("5a 타임랩스·리포트 버튼이 보인다", page.is_visible("#tlSeg")
          and page.is_visible('[data-report="week"]') and page.is_visible('[data-report="lastmonth"]'))
    page.screenshot(path=str(OUT / f"v1410-pc-record-{STAMP}.png"))
    page.click('#tlSeg [data-tl="timeline"]')
    page.wait_for_timeout(300)
    rec_sum2 = page.inner_text("#foldRecordSum")
    check("5b 타임랩스 타임라인 → 요약 줄도 바뀐다", "타임라인" in rec_sum2, rec_sum2)
    check("5c 타임랩스 힌트도 그대로 동작", "타임라인" in page.inner_text("#tlHint"))
    page.click('#tlSeg [data-tl="off"]')
    page.wait_for_timeout(200)

    # 6. 동기화 상자 내용
    page.click('.set-fold-head[data-fold="sync"]')
    page.wait_for_timeout(350)
    check("6a 동기화 칸·연결·백업·복원이 보인다", page.is_visible("#syncCode")
          and page.is_visible("#syncConnect") and page.is_visible("#backupBtn")
          and page.is_visible("#restoreBtn"))
    check("6b 지우기·오류 제보도 그대로", page.is_visible("#clearTodayBtn")
          and page.is_visible("#resetAllBtn") and page.is_visible('[data-open-bug="1"]'))
    check("6c 상자 안에서도 스크롤된다",
          page.evaluate("() => { const b = document.querySelector('#sheet-settings .sheet-body');"
                        " return b.scrollHeight > b.clientHeight; }"))
    page.screenshot(path=str(OUT / f"v1410-pc-sync-{STAMP}.png"))

    # 7. 기본 설정 조작 회귀
    page.evaluate("() => document.querySelector('#sheet-settings .sheet-body').scrollTo(0,0)")
    page.click('#themeSeg [data-theme-set="dark"]')
    page.wait_for_timeout(400)
    check("7a 다크 테마로 바뀐다", page.get_attribute("html", "data-theme") == "dark")
    page.screenshot(path=str(OUT / f"v1410-pc-dark-{STAMP}.png"))
    page.click('#themeSeg [data-theme-set="light"]')
    page.wait_for_timeout(300)
    check("7b 라이트로 되돌아온다", page.get_attribute("html", "data-theme") == "light")
    page.click('#goalSeg [data-goal-mode="goal"]')
    page.wait_for_timeout(300)
    check("7c 공부 목표 '목표' → 시간 칸이 보인다", page.is_visible("#setGoal"))
    page.click('#goalSeg [data-goal-mode="free"]')
    page.wait_for_timeout(300)
    check("7d '없음' → 시간 칸이 숨는다", not page.is_visible("#goalRow"))

    # 8. 리포트 [이번 주] → 리포트 창
    page.evaluate("() => document.querySelector('#sheet-settings .sheet-body').scrollTo(0,900)")
    with ctx.expect_page(timeout=5000) as pop_info:
        page.click('[data-report="week"]')
    rp = pop_info.value
    rp.wait_for_load_state("domcontentloaded")
    rp_text = rp.inner_text("body")
    check("8 리포트 창이 열리고 내용이 있다", "리포트" in rp_text and len(rp_text) > 100,
          f"{len(rp_text)}자")
    rp.close()

    # 9. 오류 제보 시트
    page.click('[data-open-bug="1"]')
    page.wait_for_timeout(450)
    check("9a 오류 제보 시트가 열린다", page.is_visible("#sheet-bug")
          and page.is_visible("#bugSummary"))
    page.click('#sheet-bug .sheet-head .back')
    page.wait_for_timeout(400)
    check("9b ‹ 로 닫힌다", not page.is_visible("#sheet-bug"))

    # 10. 닫았다 다시 열어도 펼친 상자 기억 (9b 에서 설정은 이미 닫힌 상태)
    check("10a 설정이 닫혔다", not page.is_visible("#themeSeg"))
    page.click('button[data-nav="settings"]')
    page.wait_for_timeout(500)
    check("10b 다시 열어도 펼쳐 둔 상자는 그대로",
          page.is_visible("#foldRecordBody") and page.is_visible("#foldSyncBody"))
    page.click('#sheet-settings .sheet-head .x')
    page.wait_for_timeout(400)
    ctx.close()

    # ── 11~12. 폰 390x844 (터치, 시스템 다크) ──────────────────────
    m = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                            is_mobile=True, has_touch=True,
                            user_agent=("Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 "
                                        "(KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36"),
                            color_scheme="dark")
    mp = m.new_page()
    note_errors(mp, "폰")
    mp.goto(BASE)
    mp.wait_for_timeout(900)
    mp.tap('button[data-nav="settings"]')
    mp.wait_for_timeout(600)
    check("11a 폰: 기본 설정 펼침 · 상자 접힘",
          mp.is_visible("#themeSeg") and not mp.is_visible("#foldRecordBody"))
    mh = mp.evaluate("""() => {
        const b = document.querySelector('#sheet-settings .sheet-body');
        return { w: b.scrollWidth, cw: b.clientWidth };
    }""")
    check("11b 폰: 가로 넘침 없음", mh["w"] <= mh["cw"] + 1, f"{mh['w']} / {mh['cw']}")
    mp.screenshot(path=str(OUT / f"v1410-mobile-closed-{STAMP}.png"))

    size = mp.evaluate("""() => {
        const h = document.querySelector('.set-fold-head');
        const r = h.getBoundingClientRect();
        const b = getComputedStyle(h.querySelector('b')).fontSize;
        const i = getComputedStyle(h.querySelector('i')).fontSize;
        return { h: r.height, b: parseFloat(b), i: parseFloat(i) };
    }""")
    check("12a 폰: 접기 제목 줄 높이 44px 이상", size["h"] >= 44, f"{size['h']:.1f}px")
    check("12b 폰: 제목 12px·요약 10px 이상", size["b"] >= 12 and size["i"] >= 10,
          f"{size['b']}px / {size['i']}px")

    mp.tap('.set-fold-head[data-fold="sync"]')
    mp.wait_for_timeout(400)
    check("11c 폰: 손가락으로 눌러 펼쳐진다", mp.is_visible("#foldSyncBody")
          and mp.get_attribute('.set-fold-head[data-fold="sync"]', "aria-expanded") == "true")
    mp.screenshot(path=str(OUT / f"v1410-mobile-sync-{STAMP}.png"))
    m.close()
    browser.close()

srv.shutdown()

check("13 콘솔·페이지 오류 0", not errors, " | ".join(errors[:3]))
print()
if fails:
    print("실패:", len(fails))
    for f in fails:
        print("  ·", f)
    sys.exit(1)
print("ALL PASS — 스크린샷:", OUT)
