#!/usr/bin/env python3
"""공부메이트 Android 브릿지 훅 검수 (2026-12-26) — 로컬 app/ 을 띄우고 window.StudyMateAndroid 를 흉내 내 확인한다.

   · APK 안(is-android)에서만 설정에 "다른 앱 위에 미니 타이머 띄우기" 줄이 보인다
   · 플로팅 켬 → 권한 요청 · 알림 켬 → 네이티브 알림 권한 요청 · 1초마다 상태(JSON) 전송
   · 뒤로가기 훅(__smHandleBack) · 네이티브 → 웹 플로팅 끔(__smAndroidFloating) · 테마 전달
   · 브릿지가 없는 일반 웹에서는 아무 변화 없음 · 콘솔 오류 0

실행: LD_LIBRARY_PATH=/workspace/.libs python3 tools/qa-android-hooks.py
"""
import functools
import http.server
import json
import pathlib
import sys
import threading

from playwright.sync_api import sync_playwright

APP = str(pathlib.Path(__file__).resolve().parent.parent / 'app')
PORT = 8765

INIT = r"""
(() => {
  const st = { overlay: false, noti: false, floatpref: '' };
  window.__mock = st;
  window.__calls = [];
  window.StudyMateAndroid = {
    isNative: () => true,
    getAppVersion: () => '1.6.2',
    hasOverlayPermission: () => st.overlay,
    requestOverlayPermission: () => { window.__calls.push('reqOverlay'); if (!st.overlay) { st.overlay = true; } return false; },
    hasNotificationPermission: () => st.noti,
    requestNotificationPermission: () => { window.__calls.push('reqNoti'); setTimeout(() => { st.noti = true; }, 300); return false; },
    openNotificationSettings: () => { window.__calls.push('openNotiSettings'); },
    getFloatingPref: () => st.floatpref,
    showFloating: (j) => true,
    hideFloating: () => {},
    isFloatingShowing: () => false,
    updateStudyState: (j) => { try { window.__last = JSON.parse(j); window.__pushes = (window.__pushes||0)+1; } catch(e) {} },
    setTheme: (t) => { window.__calls.push('setTheme:' + t); }
  };
})();
"""

ok = True
def check(name, cond, detail=''):
    global ok
    ok = ok and bool(cond)
    print(('PASS' if cond else 'FAIL'), '—', name, detail)

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=APP)
class Quiet(http.server.ThreadingHTTPServer):
    pass
srv = Quiet(('127.0.0.1', PORT), functools.partial(http.server.SimpleHTTPRequestHandler, directory=APP))
threading.Thread(target=srv.serve_forever, daemon=True).start()

with sync_playwright() as p:
    browser = p.chromium.launch()
    # ── 1) Android 앱 모드 ──
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    page = ctx.new_page()
    errs = []
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.add_init_script(INIT)
    page.goto(f'http://127.0.0.1:{PORT}/', wait_until='load')
    page.wait_for_timeout(1800)

    check('is-android 클래스', page.evaluate("document.documentElement.classList.contains('is-android')"))
    check('is-web 클래스 유지', page.evaluate("document.documentElement.classList.contains('is-web')"))
    check('is-android로 인한 콘솔 오류 0', len(errs) == 0, str(errs[:3]))

    # 설정 열기
    page.click('#menu [data-nav="settings"]')
    page.wait_for_timeout(500)
    check('설정 시트 열림', page.evaluate("document.getElementById('sheet-settings').classList.contains('open')"))
    check('알림 줄 보임(네이티브)', page.evaluate("!document.getElementById('notiRow').hidden"))
    check('플로팅 줄 보임', page.evaluate("getComputedStyle(document.getElementById('floatRow')).display !== 'none'"))
    check('권한 버튼 보임(권한 없음)', page.evaluate("!document.getElementById('floatPermBtn').hidden"))
    check('플로팅 힌트 첫 문구', '미니 타이머' in page.evaluate("document.getElementById('floatHint').textContent"))

    # 플로팅 켬 (권한 없음 → 권한 요청)
    page.click('#floatRow [data-float="on"]')
    page.wait_for_timeout(300)
    calls = page.evaluate("window.__calls")
    check('플로팅 켬 → requestOverlayPermission 호출', 'reqOverlay' in calls, str(calls))
    check('pref on', page.evaluate("localStorage.getItem('studymate.android.float.v1')") == 'on')
    check('floating:true 전송', page.evaluate("window.__last && window.__last.floating") is True)
    page.evaluate("window.__smAndroidRefresh()")
    page.wait_for_timeout(200)
    check('권한 허용 후 힌트가 켬 안내', '켬 —' in page.evaluate("document.getElementById('floatHint').textContent"))
    check('권한 허용 후 버튼 숨김', page.evaluate("document.getElementById('floatPermBtn').hidden"))

    # 알림 켬
    page.click('#notiRow [data-noti="on"]')
    page.wait_for_timeout(1200)
    check('알림 켬 → requestNotificationPermission 호출', 'reqNoti' in page.evaluate("window.__calls"))
    check('알림 pref on', page.evaluate("localStorage.getItem('studymate.noti.v1')") == 'on')
    check('notiOn:true 전송', page.evaluate("window.__last && window.__last.notiOn") is True)
    check('알림 힌트 켬', page.evaluate("document.getElementById('notiHint').textContent").startswith('켬'))

    # 뒤로가기 훅: 설정 시트 닫기
    back = page.evaluate("window.__smHandleBack()")
    check('__smHandleBack → 시트 닫음', back is True and not page.evaluate("document.getElementById('sheet-settings').classList.contains('open')"))
    check('__smHandleBack 두 번째는 false', page.evaluate("window.__smHandleBack()") is False)

    # 타이머 시작 → 상태 전송
    page.click('#playBtn')
    page.wait_for_timeout(2600)
    last = page.evaluate("window.__last")
    check('타이머 시작 → running:true 전송', last and last['running'] is True, str(last))
    check('stateAt·todaySeconds·subject 포함', all(k in (last or {}) for k in ('stateAt', 'todaySeconds', 'subject', 'earned', 'startAt', 'notiOn', 'floating', 'theme')))
    check('todaySeconds >= 2', (last or {}).get('todaySeconds', 0) >= 2, str((last or {}).get('todaySeconds')))
    check('floating:true 실제 상태', (last or {}).get('floating') is True)
    pushes1 = page.evaluate("window.__pushes")
    page.wait_for_timeout(2200)
    check('1초마다 상태 갱신', page.evaluate("window.__pushes") > pushes1)

    # 네이티브 → 웹: 알림창 버튼으로 플로팅 끔
    page.evaluate("window.__smAndroidFloating(false)")
    page.wait_for_timeout(300)
    check('네이티브 off → pref off', page.evaluate("localStorage.getItem('studymate.android.float.v1')") == 'off')
    check('floating:false 전송', page.evaluate("window.__last.floating") is False)

    # 알림 끔
    page.click('#menu [data-nav="settings"]')
    page.wait_for_timeout(400)
    page.click('#notiRow [data-noti="off"]')
    page.wait_for_timeout(300)
    check('알림 끔 → notiOn:false 전송', page.evaluate("window.__last.notiOn") is False)

    # 테마 바꿈 → setTheme 호출
    page.evaluate("window.__smAndroidRefresh && (document.getElementById('themeBtn') && document.getElementById('themeBtn').click())")
    page.wait_for_timeout(800)
    check('테마 바뀌면 setTheme 호출', any(c.startswith('setTheme:') for c in page.evaluate("window.__calls")), str(page.evaluate("window.__calls")))

    # 알림 점검(네이티브)
    diag = page.evaluate("(function(){ try { document.getElementById('notiDiagBtn').click(); return document.getElementById('notiDiag').textContent; } catch(e) { return 'ERR ' + e; } })()")
    page.wait_for_timeout(400)
    diag = page.evaluate("document.getElementById('notiDiag').textContent")
    check('알림 점검 네이티브 요약', '안드로이드 앱' in diag and '다른 앱 위에 표시' in diag, diag[:80])

    check('Android 모드 콘솔 오류 0', len(errs) == 0, str(errs[:3]))
    ctx.close()

    # ── 2) 일반 웹 모드 (브릿지 없음) — 기존 동작 그대로 ──
    ctx2 = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    p2 = ctx2.new_page()
    errs2 = []
    p2.on('console', lambda m: errs2.append(m.text) if m.type == 'error' else None)
    p2.on('pageerror', lambda e: errs2.append('pageerror: ' + str(e)))
    p2.goto(f'http://127.0.0.1:{PORT}/', wait_until='load')
    p2.wait_for_timeout(1500)
    check('웹: is-android 없음', p2.evaluate("!document.documentElement.classList.contains('is-android')"))
    p2.click('#menu [data-nav="settings"]')
    p2.wait_for_timeout(400)
    check('웹: 플로팅 줄 숨김', p2.evaluate("getComputedStyle(document.getElementById('floatRow')).display === 'none'"))
    check('웹: 권한 버튼 숨김', p2.evaluate("getComputedStyle(document.getElementById('floatPermBtn')).display === 'none'"))
    check('웹: 알림 줄은 기존대로 보임', p2.evaluate("!document.getElementById('notiRow').hidden"))
    check('웹: 콘솔 오류 0', len(errs2) == 0, str(errs2[:3]))
    ctx2.close()
    browser.close()

srv.shutdown()
print('RESULT:', 'ALL PASS' if ok else 'FAIL')
sys.exit(0 if ok else 1)
