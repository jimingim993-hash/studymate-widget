#!/usr/bin/env python3
"""공부메이트 v1.4.20 검수 — 내 이미지가 기기 간 동기화에서 살아남는지 (가짜 서버로 안전하게)

실제 Supabase 에는 쓰지 않고, 페이지 안의 fetch 만 가로채 '다른 기기'의 자료를 돌려준다.
 A) 폰에서 테마만 바꾼 자료(사진 없음)를 받아도 PC 가 올린 내 사진이 남는지
 B) 사진을 지운 쪽이 더 나중이면, 다른 기기의 사진이 되살아나지 않는지

사용법: python3 tools/qa-v1420-sync.py
"""
import base64
import io
import json
import pathlib
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent / "app"


def photo_data_url():
    img = Image.new("RGB", (120, 120), (246, 214, 178))
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=80)
    return "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode()


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def log_message(self, *a):
        pass


def serve():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/index.html"


def make_term():
    return {
        "id": "t1", "name": "2026-2학기", "subjects": [], "freeTodos": [], "days": {},
        "total": {"seconds": 0, "earned": 0}, "activeSubject": "all", "created": 1, "deleted": {}
    }


def base_state(photo, at, theme="light", character="custom", settings_at=1000):
    return {
        "version": 2, "updatedAt": at, "settingsAt": settings_at,
        "settings": {
            "wage": 10320, "goalHours": 0, "ddayName": "기말", "ddayDate": "2026-12-08",
            "theme": theme, "character": character, "badge": "오늘도 화이팅", "accent": "sage",
            "dayStart": 7, "quotePick": None,
            **({"customChar": photo, "customCharAt": at} if photo else {}),
        },
        "terms": {"t1": make_term()}, "activeTerm": "t1",
        "memos": [], "todos": [], "goals": [],
        "timer": {"running": False, "lastAt": None, "runningChangedAt": 0, "ownerId": ""},
    }


INIT = """
window.__qa = { pulls: 0, pushes: 0 };
const origFetch = window.fetch.bind(window);
window.fetch = async (url, opts) => {
  const u = String(url);
  if (u.includes('/rpc/studymate_pull')) {
    window.__qa.pulls++;
    return new Response(JSON.stringify(window.__qaRemote || null), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (u.includes('/rpc/studymate_push')) {
    window.__qa.pushes++;
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return origFetch(url, opts);
};
try {
  localStorage.setItem('studymate.sync.v1', JSON.stringify({ code: 'qa1420-sync', lastOkAt: Date.now() }));
  localStorage.setItem('studymate.v1', %s);
} catch (e) {}
"""


def run_case(browser, url, local, remote):
    ctx = browser.new_context(viewport={"width": 400, "height": 740}, locale="ko-KR", timezone_id="Asia/Seoul")
    ctx.add_init_script(INIT % json.dumps(json.dumps(local)))
    ctx.add_init_script("window.__qaRemote = %s;" % json.dumps(remote))
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url, wait_until="load")
    pg.wait_for_timeout(2200)      # 시작 syncPull + 합치기
    state = pg.evaluate("() => JSON.parse(localStorage.getItem('studymate.v1') || '{}')")
    hero = pg.locator("#walker img.char-photo").count()
    qa = pg.evaluate("() => window.__qa")
    ctx.close()
    return state, hero, qa, errs


def main():
    photo = photo_data_url()
    srv, url = serve()
    ok = True

    def check(name, cond, detail=""):
        nonlocal ok
        ok = ok and bool(cond)
        print(("PASS" if cond else "FAIL"), "—", name, detail)

    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])

        # A) 내 사진은 있는데, 다른 기기가 테마만 바꿔 올림 (사진 정보 없음)
        local_a = base_state(photo, at=1000, theme="light", character="custom", settings_at=1000)
        remote_a = base_state(None, at=9000, theme="dark", character="doodleDog", settings_at=9000)
        state, hero, qa, errs = run_case(b, url, local_a, remote_a)
        st = state.get("settings", {})
        check("동기화 확인(pull 1회 이상)", qa and qa.get("pulls", 0) >= 1, f"({qa})")
        check("다른 기기의 최신 설정(다크 테마) 반영", st.get("theme") == "dark", f"({st.get('theme')})")
        check("A) 테마만 바꾼 기기와 합쳐도 내 사진 유지", str(st.get("customChar", "")).startswith("data:image/"))
        check("A) 사진은 남고 캐릭터 선택은 최신 설정(멍뭉이)을 따름", st.get("character") == "doodleDog", f"({st.get('character')})")
        check("A) 콘솔 오류 없음", not errs, f"({errs[:2]})")

        # B) 이 기기에서 사진을 지운 게 더 나중 — 다른 기기의 사진이 되살아나면 안 됨
        local_b = base_state(None, at=9000, theme="light", character="doodleDog", settings_at=9000)
        local_b["settings"]["customCharAt"] = 9500      # 지운 시각
        remote_b = base_state(photo, at=9000, theme="light", character="custom", settings_at=8000)
        state, hero, qa, errs = run_case(b, url, local_b, remote_b)
        st = state.get("settings", {})
        check("B) 지운 쪽이 더 나중이면 사진이 되살아나지 않음", not st.get("customChar"), f"({str(st.get('customChar'))[:24]})")
        check("B) 캐릭터도 기본(멍뭉이)", st.get("character") == "doodleDog" and hero == 0, f"({st.get('character')}, hero img {hero})")
        check("B) 콘솔 오류 없음", not errs, f"({errs[:2]})")

        b.close()
    srv.shutdown()
    print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
