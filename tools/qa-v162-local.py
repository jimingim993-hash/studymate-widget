#!/usr/bin/env python3
"""공부메이트 v1.6.2 검수 — 칸 접기(아코디언) · 알림(매일/한 번) · 말풍선

   · 다섯 칸(타이머 · 오늘 번 돈 · 명언 · 알림 · 탭 내용)을 제목으로 접고 펼친다
   · 접힌 칸은 한 줄 요약(오늘 시간·번 돈·명언·알림 개수·탭 요약)을 보여 준다
   · 접힘 상태는 새로고침 뒤에도 그대로 (localStorage studymate.fold.v1)
   · 알림 추가(매일/한 번) · 수정 · 활성/완료 체크 · 삭제 · 새로고침 유지
   · 정한 분에 말풍선이 뜨고(같은 분에 두 번 안 울림) 닫기 → 다음 말풍선 순서대로
   · 매일 알림은 다음 날 같은 시각에 다시, 한 번 알림은 울린 뒤 완료(다시 안 울림)
   · PC(Electron 브리지 흉내) · 폰 터치 화면에서도 레이아웃 이상 없음 · 콘솔 오류 0건

실제 Chromium(Playwright)으로 로컬 app/ 를 열어 확인하고 스크린샷을 남긴다.
실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-v162-local.py [출력폴더]
"""
import json
import pathlib
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads/studymate-v162")
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8802
FIXED = "2026-12-22T15:20:00"          # 화요일 오후 — 공부일 2026-12-22
TODAY = "2026-12-22"
WAGE = 10320

errors = []
ok = True


def check(name, cond, detail=""):
    global ok
    ok = ok and bool(cond)
    print(("PASS" if cond else "FAIL"), "—", name, detail)


def day_ms(key, h):
    t = time.strptime(key + " 00:00:00", "%Y-%m-%d %H:%M:%S")
    return int(time.mktime(t)) * 1000 + int(h * 3600000)


def rec(key, h1, h2, sid, name, rid):
    return {"s": day_ms(key, h1), "e": day_ms(key, h2), "sec": int((h2 - h1) * 3600),
            "sid": sid, "n": name, "rid": rid, "at": 0}


def base_state(alerts=None, alerts_del=None, mode="general", theme="light"):
    return {
        "version": 2, "updatedAt": int(time.time() * 1000),
        "settings": {"wage": WAGE, "goalHours": 3, "theme": theme, "character": "doodleDog",
                     "badge": "오늘도 화이팅", "accent": "sage", "dayStart": 7, "mode": mode,
                     "modeChosen": True, "accentPreset": True, "fontPreset": "default",
                     "ddays": {"general": {"name": "기말", "date": "2027-01-15"}},
                     "timerType": "stopwatch", "pomoFocusMin": 25, "pomoBreakMin": 5,
                     "pomoSound": False, "pomoAuto": True},
        "terms": {"t1": {
            "id": "t1", "name": "2026-2학기", "activeSubject": "all", "created": 1, "renamedAt": 0,
            "total": {"seconds": 7200, "earned": 20640},
            "subjects": [{"id": "s1", "name": "청소년문제론", "created": 1, "todos": []},
                         {"id": "s2", "name": "수어", "created": 1, "todos": []}],
            "freeTodos": [],
            "days": {TODAY: {"seconds": 7200, "earned": 20640, "memo": "", "events": [], "firstStart": "09:00",
                             "subjects": {"s1": {"name": "청소년문제론", "seconds": 3600, "earned": 10320}},
                             "sessions": [rec(TODAY, 9, 10, "s1", "청소년문제론", "rA")]}},
        }},
        "activeTerm": "t1", "memos": [], "goals": [],
        "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""},
        "pomo": {"day": TODAY, "phase": "focus", "left": 1500, "sets": 0, "at": 1},
        "alerts": alerts or [],
        "alertsDel": alerts_del or {},
    }


DESKTOP_STUB = """
  window.studymate = {
    isDesktop: true, platform: 'win32',
    load: async () => null, save: () => {}, dataPath: async () => '',
    exportPdf: async () => ({ ok: false }),
    loadSync: async () => null, saveSync: () => {},
    setCollapsed: () => {}, isCollapsed: async () => false, onCollapsed: () => {},
    dragStart: () => {}, dragEnd: () => {}, onRegionsRefresh: () => {},
    getMiniDock: async () => 'right', onMiniDock: () => {},
    togglePin: async () => true, isPinned: async () => false, onPinChanged: () => {},
    getMiniOnTop: async () => false, setMiniOnTop: async () => false,
    getAutoStart: async () => ({ openAtLogin: false }), setAutoStart: async () => ({ openAtLogin: true }),
    onAutoStartChanged: () => {}, hideToTray: () => {}, quit: () => {}
  };
"""


def static_checks():
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    app_js = (APP / "app.js").read_text(encoding="utf-8")
    html = (APP / "index.html").read_text(encoding="utf-8")
    css = (APP / "styles.css").read_text(encoding="utf-8")
    main_js = (ROOT / "electron" / "main.js").read_text(encoding="utf-8")
    sw = (APP / "sw.js").read_text(encoding="utf-8")
    check("1a 버전 1.6.2 (package/app.js/index.html/electron/test-main-load)",
          pkg["version"] == "1.6.2" and "const APP_VERSION = '1.6.2';" in app_js
          and 'data-app-version="1.6.2"' in html and "const APP_VERSION = '1.6.2';" in main_js
          and "const APP_VERSION = '1.6.2';" in (ROOT / "tools" / "test-main-load.mjs").read_text(encoding="utf-8"))
    check("1b 서비스워커 캐시 v50", "studymate-v50" in sw)
    check("1c 상태 기본값에 알림(alerts · alertsDel)", "alerts: []," in app_js and "alertsDel: {}" in app_js)
    check("1d 합치기에 알림(mergeAlerts · mergeAlertDel)", "out.alerts = mergeAlerts(" in app_js
          and "out.alertsDel = mergeAlertDel(" in app_js and "function normAlert(" in app_js)
    check("1e 알림 칸·말풍선·접기 요소", all(f'id="{i}"' in html for i in
          ["alertCard", "alForm", "alTime", "alText", "alRepSeg", "alList", "alEmpty", "alNote",
           "alAddBtn", "alSum", "alToggle", "alertBubble", "bubChar", "bubTime", "bubMsg", "bubClose",
           "heroFold", "heroBody", "heroSum", "heroSumMain", "moneyFold", "moneyBody", "moneySum",
           "quoteFold", "quoteBody", "quoteSum", "panelFoldBtn", "panelSumBar", "panelSum"]))
    check("1f 접기·알림·말풍선 스타일", all(s in css for s in
          [".sec-head{", ".sec-sum{", ".alerts{", ".al-item{", ".al-check{", ".bubble-wrap{",
           ".bubble::before{", ".panel-sum{", "html.panel-folded #tabs{display:none}", ".bub-close{"]))
    check("1g 5개 칸 접기 상태(localStorage studymate.fold.v1)", "studymate.fold.v1" in app_js
          and "FOLD_KEYS = ['hero', 'money', 'quote', 'alerts', 'panel']" in app_js)
    check("1h 말풍선은 권한과 무관하게 뜬다 · OS 알림은 보조(sendAlertOS)",
          "function sendAlertOS(" in app_js and "Notification.permission !== 'granted') return;" in app_js
          and "queueAlertBubble(a); sendAlertOS(a);" in app_js)
    check("1i 사용법에 알림 · 칸 접기 안내", "🔔 알림" in html[html.index("sheet-guide"):]
          and "칸 접기" in html[html.index("sheet-guide"):])


def main(browser=None):
    static_checks()

    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    handler = lambda *a, **k: Quiet(*a, directory=str(APP), **k)
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{PORT}/index.html"

    def open_state(st=None, width=400, height=740, touch=False, desktop=False, at=FIXED):
        ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2,
                                  locale="ko-KR", timezone_id="Asia/Seoul", has_touch=touch,
                                  is_mobile=touch, service_workers="block")
        if desktop:
            ctx.add_init_script(DESKTOP_STUB)
        if st is not None:
            ctx.add_init_script(
                "try{if(!localStorage.getItem('__seeded')){"
                "localStorage.setItem('studymate.v1', %s);"
                "localStorage.setItem('__seeded','1');}}catch(e){}" % json.dumps(json.dumps(st)))
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
        pg.on("dialog", lambda d: d.accept())
        pg.clock.install(time=at)
        pg.goto(url, wait_until="load")
        pg.wait_for_timeout(1200)
        if pg.evaluate("document.querySelectorAll('.sheet.open').length"):
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(250)
        return ctx, pg

    def stored(pg):
        return json.loads(pg.evaluate("localStorage.getItem('studymate.v1')"))

    # ── 1) 기본 화면 — 다섯 칸이 모두 펼쳐져 있고 알림 칸이 새로 보인다 ──
    ctx, pg = open_state(base_state())
    check("2a 새 알림 칸이 명언 아래·탭 위에 있다", pg.evaluate(
        "(()=>{const a=document.querySelector('#alertCard').getBoundingClientRect(),"
        "q=document.querySelector('#quoteCard').getBoundingClientRect(),"
        "t=document.querySelector('#tabs').getBoundingClientRect();"
        "return a.top>=q.bottom-1 && a.bottom<=t.top+1;})()"))
    check("2b 기본은 모두 펼침 · 요약은 숨김", pg.evaluate(
        "document.querySelector('#heroBody').hidden===false && document.querySelector('#heroSum').hidden===true"
        " && document.querySelector('#moneyBody').hidden===false && document.querySelector('#quoteBody').hidden===false"
        " && document.querySelector('#alBody').hidden===false && !document.documentElement.classList.contains('panel-folded')"))
    check("2c 알림 0개 — 빈 안내가 보이고 요약은 '0개'", pg.evaluate(
        "document.querySelector('#alSum').textContent==='0개' && !document.querySelector('#alEmpty').hidden"
        " && document.querySelector('#alNote').hidden"))
    check("2d 가로 넘침 없음(400px)", pg.evaluate(
        "document.documentElement.scrollWidth<=400 && (()=>{"
        "const ids=['hero','moneyCard','quoteCard','alertCard','tabs','panel-cal'];"
        "return ids.every(id=>{const r=document.getElementById(id).getBoundingClientRect();"
        "return r.left>=-1 && r.right<=401;});})()"))
    pg.screenshot(path=str(OUT / "v162-1-home-open.png"))

    # ── 2) 칸 접기 — 하나씩 접어 요약 확인 ──
    pg.click("#heroFold")
    pg.wait_for_timeout(300)
    check("3a 타이머 칸 접힘 — 본문 숨김 · 한 줄 요약", pg.evaluate(
        "document.querySelector('#hero').classList.contains('folded') && document.querySelector('#heroBody').hidden"
        " && !document.querySelector('#heroSum').hidden && document.querySelector('#heroSumMain').textContent.includes('2시간')"))
    check("3b 접으면 타이머 칸이 확 줄어든다", pg.evaluate(
        "document.querySelector('#hero').getBoundingClientRect().height < 60"),
        pg.evaluate("Math.round(document.querySelector('#hero').getBoundingClientRect().height)"))
    pg.click("#moneyFold")
    pg.wait_for_timeout(250)
    check("3c 오늘 번 돈 접힘 — 요약 '₩20,640 · n%'", pg.evaluate(
        "document.querySelector('#moneyBody').hidden && !document.querySelector('#moneySum').hidden"
        " && document.querySelector('#moneySum').textContent.includes('₩20,640')"
        " && document.querySelector('#moneySum').textContent.includes('%')"),
        pg.evaluate("document.querySelector('#moneySum').textContent"))
    pg.click("#quoteFold")
    pg.wait_for_timeout(250)
    check("3d 명언 접힘 — 요약에 명언 한 줄", pg.evaluate(
        "document.querySelector('#quoteBody').hidden && !document.querySelector('#quoteSum').hidden"
        " && document.querySelector('#quoteSum').textContent===document.querySelector('#quoteText').textContent"))
    pg.click("#panelFoldBtn")
    pg.wait_for_timeout(300)
    check("3e 탭 칸 접힘 — 탭·패널 숨김 · 요약 막대에 캘린더 요약", pg.evaluate(
        "document.documentElement.classList.contains('panel-folded')"
        " && getComputedStyle(document.querySelector('#tabs')).display==='none'"
        " && getComputedStyle(document.querySelector('#panel-cal')).display==='none'"
        " && !document.querySelector('#panelSumBar').hidden"
        " && document.querySelector('#panelSumTitle').textContent==='캘린더'"
        " && document.querySelector('#panelSum').textContent.includes('이번 달')"),
        pg.evaluate("document.querySelector('#panelSumBar').innerText"))
    pg.click("#alToggle")
    pg.wait_for_timeout(250)
    check("3f 알림 칸도 접힌다 — 본문만 숨고 요약은 남는다", pg.evaluate(
        "document.querySelector('#alBody').hidden && document.querySelector('#alSum').textContent==='0개'"
        " && !!document.querySelector('#alAddBtn').offsetParent"))
    pg.screenshot(path=str(OUT / "v162-2-folded-all.png"))

    # ── 3) 새로고침 뒤에도 접힘 유지 ──
    ls = pg.evaluate("localStorage.getItem('studymate.fold.v1')")
    check("4a 접힘 상태가 localStorage 에 저장", ls is not None and all(
        json.loads(ls)[k] for k in ["hero", "money", "quote", "alerts", "panel"]), ls)
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1200)
    check("4b 새로고침 뒤에도 다섯 칸 그대로 접힘", pg.evaluate(
        "document.querySelector('#heroBody').hidden && document.querySelector('#moneyBody').hidden"
        " && document.querySelector('#quoteBody').hidden && document.querySelector('#alBody').hidden"
        " && document.documentElement.classList.contains('panel-folded')"
        " && !document.querySelector('#panelSumBar').hidden"))
    # 요약 막대·화살표로 다시 펼친다
    pg.click("#panelSumBar")
    pg.wait_for_timeout(350)
    check("4c 요약 막대를 누르면 탭 칸이 다시 펼쳐진다", pg.evaluate(
        "!document.documentElement.classList.contains('panel-folded')"
        " && getComputedStyle(document.querySelector('#panel-cal')).display!=='none'"
        " && document.querySelector('#panelSumBar').hidden"))
    pg.click("#heroFold")
    pg.wait_for_timeout(250)
    pg.click("#quoteFold")
    pg.wait_for_timeout(250)
    check("4d 타이머·명언 다시 펼침", pg.evaluate(
        "!document.querySelector('#heroBody').hidden && document.querySelector('#heroSum').hidden"
        " && !document.querySelector('#quoteBody').hidden && document.querySelector('#quoteSum').hidden"))
    check("4e 탭 밑줄이 지금 탭을 그대로 가리킨다", pg.evaluate(
        "[document.querySelector('#tabInk').style.width, document.querySelector('#tabInk').style.left]") == ["25%", "0%"])
    # 탭 바꾸기 (접힘과 무관하게 동작)
    pg.click("#tabs [data-tab='memo']")
    pg.wait_for_timeout(300)
    check("4f 탭 전환 그대로 — 메모 칸이 보인다", pg.evaluate(
        "document.querySelector('#panel-memo').classList.contains('on')"
        " && getComputedStyle(document.querySelector('#panel-memo')).display==='block'"))
    pg.click("#tabs [data-tab='cal']")
    pg.wait_for_timeout(300)
    # 펼친 상태로 되돌려 두기 (뒤 검사를 위해 저장값 비움)
    pg.evaluate("localStorage.removeItem('studymate.fold.v1')")
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1200)
    check("4g 저장값이 없으면 기본(모두 펼침)", pg.evaluate(
        "!document.querySelector('#heroBody').hidden && !document.querySelector('#moneyBody').hidden"
        " && !document.querySelector('#quoteBody').hidden && !document.querySelector('#alBody').hidden"
        " && !document.documentElement.classList.contains('panel-folded')"))

    # ── 4) 알림 추가 · 수정 · 체크 · 삭제 ──
    pg.click("#alAddBtn")
    pg.wait_for_timeout(250)
    check("5a ＋ 추가 → 시간·문구·반복 입력 칸", pg.evaluate(
        "!document.querySelector('#alForm').hidden && document.querySelector('#alTime').value==='15:30'"
        " && document.querySelector('#alAddBtn').textContent==='접기'"),
        pg.evaluate("document.querySelector('#alTime').value"))
    check("5b 기본 반복은 '매일'", pg.evaluate(
        "document.querySelector('#alRepSeg [data-al-rep=\\'daily\\']').classList.contains('on')"))
    # 빈 문구는 거절
    pg.fill("#alTime", "15:21")
    pg.click("#alSaveBtn")
    pg.wait_for_timeout(200)
    check("5c 문구가 비면 저장하지 않고 안내", pg.evaluate(
        "JSON.parse(localStorage.getItem('studymate.v1')).alerts.length") == 0
        and "문구" in pg.evaluate("document.querySelector('#toast').textContent"),
        pg.evaluate("document.querySelector('#toast').textContent"))
    pg.fill("#alText", "한국사 40분 시작")
    pg.screenshot(path=str(OUT / "v162-3-alert-form.png"))
    pg.click("#alSaveBtn")
    pg.wait_for_timeout(300)
    al = stored(pg)["alerts"]
    check("5d 매일 알림 저장 — 시간·문구·반복·켜짐", len(al) == 1 and al[0]["time"] == "15:21"
          and al[0]["text"] == "한국사 40분 시작" and al[0]["rep"] == "daily" and al[0]["on"] is True
          and al[0]["done"] is False, al)
    check("5e 목록에 한 줄 · 요약 '1개 · 다음 오후 3:21'", pg.evaluate(
        "document.querySelectorAll('#alList .al-item').length===1"
        " && document.querySelector('#alSum').textContent==='1개 · 다음 오후 3:21'"
        " && document.querySelector('#alEmpty').hidden && !document.querySelector('#alNote').hidden"),
        pg.evaluate("document.querySelector('#alSum').textContent"))
    # 한 번 알림 추가
    pg.click("#alAddBtn")
    pg.wait_for_timeout(200)
    pg.fill("#alTime", "15:21")
    pg.fill("#alText", "약 먹기")
    pg.click("#alRepSeg [data-al-rep='once']")
    pg.click("#alSaveBtn")
    pg.wait_for_timeout(300)
    # 저녁 알림 하나 더
    pg.click("#alAddBtn")
    pg.wait_for_timeout(200)
    pg.fill("#alTime", "18:00")
    pg.fill("#alText", "퇴근 · 저녁 공부 체크")
    pg.click("#alSaveBtn")
    pg.wait_for_timeout(300)
    al = stored(pg)["alerts"]
    check("5f 알림 세 개 — 매일 2 · 한 번 1 (시간 순)", [a["time"] for a in al] == ["15:21", "15:21", "18:00"]
          and [a["rep"] for a in al] == ["daily", "once", "daily"], [(a["time"], a["rep"]) for a in al])
    check("5g 요약은 활성 3개 · 다음 오후 3:21", pg.evaluate("document.querySelector('#alSum').textContent")
          == "3개 · 다음 오후 3:21", pg.evaluate("document.querySelector('#alSum').textContent"))
    pg.screenshot(path=str(OUT / "v162-4-alerts.png"))

    # 수정 — 18:00 알림의 시간·문구를 바꾼다
    row18 = pg.evaluate("""(()=>{const r=[...document.querySelectorAll('#alList .al-item')].find(x=>x.textContent.includes('오후 6:00'));return r?r.dataset.alId:'';})()""")
    pg.click(f"#alList [data-al-id='{row18}'] [data-al-edit]")
    pg.wait_for_timeout(250)
    check("5h ✎ 를 누르면 그 줄이 편집 칸으로 바뀐다", pg.evaluate(
        "!!document.querySelector('#alList .al-item.editing [data-al-edit-time]')"
        " && document.querySelector('#alList [data-al-edit-text]').value==='퇴근 · 저녁 공부 체크'"))
    pg.screenshot(path=str(OUT / "v162-4b-alert-edit.png"))
    pg.fill("#alList [data-al-edit-time]", "18:30")
    pg.fill("#alList [data-al-edit-text]", "저녁 공부 체크")
    pg.click("#alList [data-al-edit-save]")
    pg.wait_for_timeout(300)
    al = stored(pg)["alerts"]
    edited = [a for a in al if a["id"] == row18]
    check("5i 수정 내용이 저장·목록에 반영", len(edited) == 1 and edited[0]["time"] == "18:30"
          and edited[0]["text"] == "저녁 공부 체크" and edited[0]["on"] is True)
    # 편집 취소
    pg.click("#alList .al-item [data-al-edit]")
    pg.wait_for_timeout(200)
    pg.click("#alList [data-al-edit-cancel]")
    pg.wait_for_timeout(200)
    check("5j 편집 취소하면 원래대로", pg.evaluate("document.querySelectorAll('#alList .al-item.editing').length") == 0
          and len(stored(pg)["alerts"]) == 3)

    # 켜기/끄기 체크 — 첫 줄(15:21 매일)
    pg.click("#alList .al-item [data-al-check]")
    pg.wait_for_timeout(200)
    off = [a for a in stored(pg)["alerts"] if not a["on"]]
    check("5k ✓ 를 누르면 알림이 꺼진다 (줄 흐려짐 · 요약 2개)", len(off) == 1
          and pg.evaluate("document.querySelector('#alSum').textContent").startswith("2개")
          and pg.evaluate("document.querySelector('#alList .al-item').classList.contains('off')"),
          pg.evaluate("document.querySelector('#alSum').textContent"))
    pg.click("#alList .al-item [data-al-check]")
    pg.wait_for_timeout(200)
    check("5l 다시 누르면 켜진다", all(a["on"] for a in stored(pg)["alerts"])
          and pg.evaluate("document.querySelector('#alSum').textContent").startswith("3개"))

    # 삭제 — 18:30 저녁 알림
    pg.click(f"#alList [data-al-id='{row18}'] [data-al-del]")
    pg.wait_for_timeout(300)
    st = stored(pg)
    check("5m × 로 지우면 목록·저장에서 빠지고 지움 기록이 남는다", len(st["alerts"]) == 2
          and all(a["id"] != row18 for a in st["alerts"]) and row18 in st["alertsDel"],
          list(st.get("alertsDel", {}).keys()))
    check("5n 요약도 2개로 줄어든다", pg.evaluate("document.querySelector('#alSum').textContent").startswith("2개"))

    # 새로고침 유지
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1200)
    al = stored(pg)["alerts"]
    check("5o 새로고침 뒤에도 알림 목록 그대로 (2개 · 15:21 매일/한 번)", len(al) == 2
          and pg.evaluate("document.querySelectorAll('#alList .al-item').length") == 2
          and [a["time"] for a in al] == ["15:21", "15:21"], [(a["time"], a["rep"]) for a in al])
    check("5p 새로고침 뒤 지운 알림은 되살아나지 않는다", all(a["id"] != row18 for a in al))

    # ── 5) 말풍선 — 15:21 이 되면 ──
    pg.evaluate("localStorage.removeItem('studymate.fold.v1')")
    before = pg.evaluate("document.querySelector('#alertBubble').hidden")
    pg.clock.run_for(65000)
    pg.wait_for_timeout(500)
    check("6a 15:21 이 되면 말풍선이 뜬다 (같은 분에 둘 — 첫 번째 + 다음 대기 +1)", before is True and pg.evaluate(
        "document.querySelector('#alertBubble').hidden===false"
        " && document.querySelector('#bubMsg').textContent==='한국사 40분 시작'"
        " && document.querySelector('#bubTime').textContent==='오후 3:21'"
        " && document.querySelector('#bubMore').textContent==='+1'"
        " && document.querySelector('#bubChar').children.length>0"),
        pg.evaluate("[document.querySelector('#bubTime').textContent, document.querySelector('#bubMsg').textContent, document.querySelector('#bubMore').textContent]"))
    after_fire = stored(pg)["alerts"]
    once = [a for a in after_fire if a["rep"] == "once"][0]
    daily = [a for a in after_fire if a["rep"] == "daily"][0]
    check("6b 매일 알림은 발동 기록만 · 한 번 알림은 완료(꺼짐)", daily["on"] is True and daily["done"] is False
          and daily["lastFired"] == "2026-12-22T15:21" and once["done"] is True and once["on"] is False,
          [(a["rep"], a["on"], a["done"], a["lastFired"]) for a in after_fire])
    check("6c 목록에서 한 번 알림이 '완료'로 보인다", pg.evaluate(
        "[...document.querySelectorAll('#alList .al-item')].some(x=>x.classList.contains('done') && x.textContent.includes('완료'))"))
    pg.screenshot(path=str(OUT / "v162-5-bubble.png"))

    # 닫으면 다음 말풍선이 이어서
    pg.click("#bubClose")
    pg.wait_for_timeout(450)
    check("6d 닫기를 누르면 다음 말풍선(약 먹기)이 이어서 뜬다", pg.evaluate(
        "document.querySelector('#alertBubble').hidden===false"
        " && document.querySelector('#bubMsg').textContent==='약 먹기'"
        " && document.querySelector('#bubMore').hidden===true"),
        pg.evaluate("[document.querySelector('#bubMsg').textContent, document.querySelector('#bubMore').textContent]"))
    pg.click("#bubClose")
    pg.wait_for_timeout(450)
    check("6e 마지막 말풍선을 닫으면 사라진다", pg.evaluate("document.querySelector('#alertBubble').hidden===true"))
    pg.clock.run_for(3000)
    pg.wait_for_timeout(300)
    check("6f 같은 분에는 다시 울리지 않는다 (중복 발동 없음)", pg.evaluate("document.querySelector('#alertBubble').hidden===true"))

    # 지금 이 분으로 새 알림을 넣으면 바로 울린다 · Esc 로 닫기
    pg.click("#alAddBtn")
    pg.wait_for_timeout(200)
    pg.fill("#alTime", "15:21")
    pg.fill("#alText", "Esc 닫기 테스트")
    pg.click("#alSaveBtn")
    pg.wait_for_timeout(800)
    check("6g 지금 이 분으로 추가한 알림은 바로 말풍선이 뜬다", pg.evaluate(
        "document.querySelector('#alertBubble').hidden===false && document.querySelector('#bubMsg').textContent==='Esc 닫기 테스트'"),
        pg.evaluate("document.querySelector('#bubMsg').textContent"))
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(450)
    check("6h Esc 로도 말풍선이 닫힌다", pg.evaluate("document.querySelector('#alertBubble').hidden===true"))

    # ── 6) 다음 날 같은 시각 — 매일만 다시 ──
    ctx.close()

    ctx, pg = open_state(base_state(alerts=[
        {"id": "aDaily", "time": "15:21", "text": "매일 알림", "rep": "daily", "on": True, "done": False,
         "created": 1, "updatedAt": 1, "lastFired": "2026-12-22T15:21"},
        {"id": "aOnce", "time": "15:21", "text": "한 번 알림", "rep": "once", "on": False, "done": True,
         "created": 1, "updatedAt": 1, "lastFired": "2026-12-22T15:21"},
    ], alerts_del={"aGone": 1}), at="2026-12-23T15:20:30")
    pg.clock.run_for(35000)
    pg.wait_for_timeout(500)
    check("7a 다음 날 같은 시각 — 매일 알림만 다시 울린다", pg.evaluate(
        "document.querySelector('#alertBubble').hidden===false && document.querySelector('#bubMsg').textContent==='매일 알림'"),
        pg.evaluate("document.querySelector('#bubMsg').textContent"))
    al = stored(pg)["alerts"]
    d = [a for a in al if a["id"] == "aDaily"][0]
    o = [a for a in al if a["id"] == "aOnce"][0]
    check("7b 매일은 새 날짜로 발동 기록 갱신 · 한 번은 완료 그대로", d["lastFired"] == "2026-12-23T15:21"
          and o["done"] is True and o["on"] is False, [d["lastFired"], o["done"]])
    pg.click("#bubClose")
    pg.wait_for_timeout(400)
    ctx.close()

    # ── 7) PC(Electron 브리지) 화면 ──
    ctx, pg = open_state(base_state(), desktop=True)
    check("9a PC 앱 화면(is-desktop) 에서도 홈 칸 접기 동작", pg.evaluate(
        "document.documentElement.classList.contains('is-desktop')") and True)
    pg.click("#heroFold")
    pg.wait_for_timeout(250)
    pg.click("#alToggle")
    pg.wait_for_timeout(250)
    pg.click("#alAddBtn")   # 접힌 알림 칸에서 ＋ 추가 → 펼쳐지며 입력 칸
    pg.wait_for_timeout(300)
    check("9b 접힌 알림 칸에서 ＋ 추가 → 펼쳐지고 입력 칸", pg.evaluate(
        "!document.querySelector('#alBody').hidden && !document.querySelector('#alForm').hidden"))
    pg.fill("#alTime", "18:00")
    pg.fill("#alText", "퇴근 · 저녁 공부 체크")
    pg.click("#alSaveBtn")
    pg.wait_for_timeout(250)
    pg.click("#alAddBtn")
    pg.wait_for_timeout(200)
    pg.fill("#alTime", "15:21")
    pg.fill("#alText", "한국사 40분 시작")
    pg.click("#alSaveBtn")
    pg.wait_for_timeout(250)
    check("9c PC 화면 가로 넘침 없음 · 타이머 칸 접힘 유지", pg.evaluate(
        "document.documentElement.scrollWidth<=400 && document.querySelector('#hero').classList.contains('folded')"))
    pg.screenshot(path=str(OUT / "v162-6-desktop.png"))
    ctx.close()

    # ── 9) 폰 터치 화면 ──
    ctx, pg = open_state(base_state(), width=390, height=844, touch=True, at=FIXED)
    check("10a 폰 화면 가로 넘침 없음", pg.evaluate(
        "document.documentElement.scrollWidth<=390 && document.body.scrollWidth<=390"))
    pg.tap("#alAddBtn")
    pg.wait_for_timeout(300)
    check("10b 폰에서도 ＋ 추가 → 입력 칸 (터치 크기 키움)", pg.evaluate(
        "!document.querySelector('#alForm').hidden && document.querySelector('#alText').getBoundingClientRect().height>=38"))
    pg.fill("#alTime", "15:21")
    pg.fill("#alText", "한국사 40분 시작")
    pg.tap("#alSaveBtn")
    pg.wait_for_timeout(300)
    check("10c 폰에서 알림 추가 저장", len(stored(pg)["alerts"]) == 1)
    pg.screenshot(path=str(OUT / "v162-7-mobile.png"))
    pg.clock.run_for(65000)
    pg.wait_for_timeout(500)
    check("10d 폰에서도 말풍선이 뜨고 닫힌다", pg.evaluate(
        "document.querySelector('#alertBubble').hidden===false && document.querySelector('#bubClose').getBoundingClientRect().height>=34"))
    pg.screenshot(path=str(OUT / "v162-8-mobile-bubble.png"))
    pg.tap("#bubClose")
    pg.wait_for_timeout(450)
    check("10e 폰 말풍선 닫기", pg.evaluate("document.querySelector('#alertBubble').hidden===true"))
    ctx.close()

    # ── 10) 기존 기능 회귀 — 타이머 · 포모도로 · 모드 · 7시 경계 ──
    ctx, pg = open_state(base_state())
    sec0 = pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).terms.t1.days['%s'].seconds" % TODAY)
    pg.click("#playBtn")
    pg.wait_for_timeout(200)
    pg.clock.run_for(5000)
    pg.wait_for_timeout(200)
    sec1 = pg.evaluate("JSON.parse(localStorage.getItem('studymate.v1')).terms.t1.days['%s'].seconds" % TODAY)
    check("11a 스톱워치 시작 → 공부 시간이 쌓인다", sec1 > sec0, f"{sec0} → {sec1}")
    pg.click("#playBtn")
    pg.wait_for_timeout(200)
    pg.click("#timerSeg [data-timer-type='pomodoro']")
    pg.wait_for_timeout(300)
    check("11b 포모도로 전환 — 남은 시간 시계 25:00", pg.evaluate(
        "!document.querySelector('#pclock').hidden && document.querySelector('#clock').hidden"
        " && document.querySelector('#pMin').textContent==='25'"))
    pg.click("#timerSeg [data-timer-type='stopwatch']")
    pg.wait_for_timeout(200)
    pg.click("#modeChip")
    pg.wait_for_timeout(400)
    pg.click("#modeList [data-mode='exam']")
    pg.wait_for_timeout(500)
    check("11c 모드 전환(공시생) — 탭이 공시·캘린더·메모·과목으로 바뀐다", pg.evaluate(
        "[...document.querySelectorAll('#tabs [data-tab]')].filter(b=>!b.hidden).map(b=>b.dataset.tab).join(',')")
        == "exam,cal,memo,subject")
    pg.click("#tabs [data-tab='memo']")
    pg.wait_for_timeout(300)
    check("11d 모드가 바뀐 뒤에도 탭 밑줄·패널 전환이 맞다", pg.evaluate(
        "document.querySelector('#panel-memo').classList.contains('on') && document.querySelector('#tabInk').style.width==='25%'"))
    pg.click("#modeChip")
    pg.wait_for_timeout(350)
    pg.click("#modeList [data-mode='general']")
    pg.wait_for_timeout(400)
    # 설정 접기 상자(기존) 그대로
    pg.click("[data-nav='settings']")
    pg.wait_for_timeout(450)
    pg.click("[data-fold='pomo']")
    pg.wait_for_timeout(300)
    check("11e 설정 접기 상자(기존) 그대로 — 포모도로 칸 열림", pg.evaluate(
        "!document.querySelector('#foldPomoBody').hidden && document.querySelector('#foldPomoSum').textContent.includes('스톱워치')"))
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(300)
    ctx.close()

    # 7시 경계 — 06:59:50 에 시작하면 7시 넘어 새 공부일
    ctx, pg = open_state(base_state(), at="2026-12-23T06:59:50")
    pg.wait_for_timeout(200)
    pg.click("#playBtn")
    pg.clock.run_for(15000)
    pg.wait_for_timeout(400)
    toast_txt = pg.evaluate("document.querySelector('#toast').textContent")
    check("12a 오전 7시를 넘기면 공부일이 바뀐다(경계 유지)", "공부일이 바뀌었어요" in toast_txt, toast_txt)
    pg.click("#playBtn")
    pg.wait_for_timeout(200)
    ctx.close()

    # ── 11) 다크 테마에서 알림 칸·말풍선 ──
    ctx, pg = open_state(base_state(theme="dark"), at="2026-12-22T15:20:50")
    pg.click("#alAddBtn")
    pg.wait_for_timeout(200)
    pg.fill("#alTime", "15:21")
    pg.fill("#alText", "다크 화면 알림 확인")
    pg.click("#alSaveBtn")
    pg.wait_for_timeout(200)
    pg.clock.run_for(20000)
    pg.wait_for_timeout(400)
    check("13a 다크 테마에서도 말풍선이 뜬다", pg.evaluate(
        "document.documentElement.dataset.theme==='dark' && document.querySelector('#alertBubble').hidden===false"))
    pg.screenshot(path=str(OUT / "v162-9-dark-bubble.png"))
    ctx.close()

    check("14 콘솔 오류 0건", len(errors) == 0, errors[-5:])
    return ok


if __name__ == "__main__":
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        good = main(b)
        b.close()
    print("\n" + ("ALL PASS" if good else "SOME FAILED"))
    sys.exit(0 if good else 1)
