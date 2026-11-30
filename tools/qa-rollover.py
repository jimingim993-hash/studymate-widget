#!/usr/bin/env python3
"""공부메이트 — 하루 경계(오전 7시) · 달력 날짜 전환 검수 (상황별 독립 컨텍스트).

A) 06:59:50 → 07:00:02 : 공부일이 12/6 → 12/7 로 넘어가고 어제 몫이 정산,
   오늘 공부 시간/번 돈은 0부터 다시 (타이머는 계속)
B) 23:59:50 → 00:00:02 : 달력 날짜만 12/7 → 12/8 (D-day 갱신),
   공부 시간은 12/7 몫으로 계속 이어짐
C) 12/8 새벽 3시에 다시 열기 : 12/7 몫이 이어서 보임
"""
import json
import pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = (ROOT / "app" / "index.html").resolve()
OUT = ROOT / ".." / "browser"


def show(pg, label):
    raw = pg.evaluate("localStorage.getItem('studymate.v1')")
    if not raw:
        print(f"  {label}: (아직 저장 전) 화면 {pg.inner_text('#clock').replace(chr(10), ' ')} | {pg.inner_text('#earned')} | {pg.inner_text('#wageLine')}")
        return
    st = json.loads(raw)
    days = st["days"]
    print(f"  {label}: 화면 {pg.inner_text('#clock').replace(chr(10), ' ')} | {pg.inner_text('#earned')} | {pg.inner_text('#wageLine')}")
    print(f"  {label}: 달력 {pg.inner_text('#calTitle')} · 오늘칸 {pg.inner_text('.cell.today').replace(chr(10), '/')} · running={st['timer']['running']}")
    for k in sorted(days):
        d = days[k]
        if d.get("seconds", 0) > 0:
            print(f"    {k}: {d['seconds']:.2f}s ₩{d['earned']:.0f} closed={d.get('closed', False)}")
    print(f"    total: {st['total']['seconds']:.2f}s")


def scenario(browser, label, start_iso, seconds, shot):
    ctx = browser.new_context(viewport={"width": 390, "height": 720}, device_scale_factor=2,
                              locale="ko-KR", timezone_id="Asia/Seoul")
    ctx.add_init_script("try{localStorage.clear()}catch(e){}")
    pg = ctx.new_page()
    pg.clock.install(time=start_iso)
    pg.goto(APP.as_uri())
    pg.wait_for_timeout(400)
    print(f"\n=== {label} ({start_iso} + {seconds}s) ===")
    show(pg, "시작")
    pg.click("#playBtn")
    pg.clock.fast_forward(seconds * 1000)
    pg.wait_for_timeout(600)
    show(pg, "후  ")
    pg.screenshot(path=str(OUT / shot))
    ctx.close()


with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox", "--allow-file-access-from-files"])
    scenario(b, "A) 아침 7시 경계", "2026-12-07T06:59:50+09:00", 12, "sm-15-rollover-0700.png")
    scenario(b, "B) 자정 달력 전환", "2026-12-07T23:59:50+09:00", 12, "sm-16-midnight.png")
    b.close()
