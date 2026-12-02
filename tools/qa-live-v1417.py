#!/usr/bin/env python3
"""배포된 라이브 페이지(v1.4.17) 검수 — 실제 GitHub Pages 화면에서 격자선·시간 표시 확인

사용법: python3 tools/qa-live-v1417.py [출력폴더]
"""
import datetime
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

URL = "https://jimingim993-hash.github.io/studymate-widget/"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)
WAGE = 11760


def ms(iso):
    return int(datetime.datetime.fromisoformat(iso).timestamp() * 1000)


today = datetime.datetime.now().strftime("%Y-%m-%d")
yday = (datetime.datetime.now() - datetime.timedelta(days=1)).strftime("%Y-%m-%d")
legacy = {
    "seconds": 240, "earned": 240 * WAGE / 3600, "memo": "", "events": [], "firstStart": "13:03",
    "sessions": [{"s": ms(yday + "T13:03:59"), "e": ms(yday + "T13:08:00"), "sid": "sub1", "n": "평생교육방법론"}],
    "subjects": {"sub1": {"name": "평생교육방법론", "seconds": 240, "earned": 240 * WAGE / 3600}},
}
state = {
    "version": 1,
    "settings": {"wage": WAGE, "goalHours": 0, "dayStart": 7, "ddayName": "기말",
                 "ddayDate": "2026-12-08", "theme": "light", "character": "husky",
                 "badge": "기말 D-8", "accent": "sage"},
    "terms": [{"id": "t1", "name": "2026-2학기", "from": "2026-09-01", "to": "2027-02-28",
               "subjects": [{"id": "sub1", "name": "평생교육방법론", "color": "#C98A5F"}],
               "days": {yday: legacy}, "total": {"seconds": 240, "earned": 240 * WAGE / 3600}}],
    "total": {"seconds": 240, "earned": 240 * WAGE / 3600},
    "memos": [], "todos": [], "goals": [], "timer": {"running": False, "lastAt": None},
}

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                        locale="ko-KR", timezone_id="Asia/Seoul")
    ctx.add_init_script("try{localStorage.setItem('studymate.v1', %s)}catch(e){}" % json.dumps(json.dumps(state)))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(1800)
    pg.reload(wait_until="load")          # 서비스워커가 새 캐시(v25)로 넘어오게 한 번 더
    pg.wait_for_timeout(1500)
    ver = pg.evaluate("() => document.documentElement.dataset.appVersion")
    sw = pg.evaluate("() => navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL")
    print("배포 버전:", ver, "| 서비스워커:", sw)
    pg.click(f'.cell[data-date="{yday}"]')
    pg.wait_for_timeout(400)
    head = pg.inner_text(".dd-head").replace("\n", " | ")
    ses = pg.inner_text("#ddSessions").replace("\n", " | ")
    print("머리:", head)
    print("구간:", ses[:120])
    ok = ver == "1.4.17" and "13:04~13:08" in ses and head.endswith("4분 · ₩784")
    geo = pg.evaluate("""() => {
      const rows = [...document.querySelectorAll('#ddSessions .pl-row')];
      return rows.map(r => [...r.querySelectorAll('.pl-c')].map(c => +c.getBoundingClientRect().left.toFixed(1)));
    }""")
    print("칸 경계:", geo)
    same = len({tuple(g) for g in geo}) == 1
    print("PASS" if ok and same else "FAIL", "— 라이브 화면 표시/정렬")
    pg.locator(".day-detail").screenshot(path=str(OUT / "v1417-live-daydetail.png"))
    pg.screenshot(path=str(OUT / "v1417-live-full.png"))
    pg.click("#themeBtn")
    pg.wait_for_timeout(400)
    pg.locator(".day-detail").screenshot(path=str(OUT / "v1417-live-daydetail-dark.png"))
    print("콘솔 오류:", errors[:3] if errors else "없음")
    ctx.close()
    b.close()
sys.exit(0 if ok and same and not errors else 1)
