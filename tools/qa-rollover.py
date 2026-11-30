#!/usr/bin/env python3
"""공부메이트 — 하루 경계(오전 7시) · 달력 날짜 전환 검수.

A) 06:59:50 → 07:00:02 : 공부일이 12/6 → 12/7 로 넘어가고, 어제 몫이 정산되며
   오늘 공부 시간/번 돈이 0부터 다시 시작하는지 (타이머는 계속)
B) 23:59:50 → 00:00:02 : 달력 날짜만 12/7 → 12/8 로 바뀌고(D-day 갱신),
   공부 시간은 12/7 몫으로 계속 이어지는지
"""
import json
import pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = (ROOT / "app" / "index.html").resolve()
OUT = ROOT / ".." / "browser"


def run(ctx, label, start_iso, seconds, shot):
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.clock.install(time=start_iso)
    pg.goto(APP.as_uri())
    pg.evaluate("localStorage.clear()")
    pg.reload()
    pg.wait_for_timeout(350)
    before_dd = pg.inner_text("#wageLine")
    before_clock = pg.inner_text("#clock").replace("\n", " ")
    pg.click("#playBtn")
    pg.clock.fast_forward(seconds * 1000)
    pg.wait_for_timeout(400)

    st = json.loads(pg.evaluate("localStorage.getItem('studymate.v1')"))
    days = st["days"]
    print(f"\n=== {label} ({start_iso} + {seconds}s) ===")
    print("before:", before_dd, "|", before_clock)
    print("after :", pg.inner_text("#wageLine"), "|", pg.inner_text("#clock").replace("\n", " "))
    print("eyebrow:", pg.inner_text("#eyebrow"), "| earned:", pg.inner_text("#earned"))
    print("cal title:", pg.inner_text("#calTitle"), "| today cell:", pg.inner_text(".cell.today").replace("\n", " "))
    for k in sorted(days):
        d = days[k]
        if d.get("seconds", 0) > 0:
            print(f"  {k}: {d['seconds']:.2f}s · ₩{d['earned']:.1f} · closed={d.get('closed', False)}")
    print("total:", round(st["total"]["seconds"], 2), "s / ₩", round(st["total"]["earned"], 1))
    print("running:", st["timer"]["running"])
    pg.screenshot(path=str(OUT / shot))


with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox", "--allow-file-access-from-files"])
    ctx = b.new_context(viewport={"width": 390, "height": 720}, device_scale_factor=2,
                        locale="ko-KR", timezone_id="Asia/Seoul")
    errors = []

    run(ctx, "A) 아침 7시 경계", "2026-12-07T06:59:50+09:00", 12, "sm-15-rollover-0700.png")
    run(ctx, "B) 자정 달력 전환", "2026-12-07T23:59:50+09:00", 12, "sm-16-midnight.png")

    # C) 새벽 3시에 앱을 열면: 전날(12/7) 몫이 이어서 보여야 함
    pg = ctx.new_page()
    pg.clock.install(time="2026-12-08T03:00:00+09:00")
    pg.goto(APP.as_uri())
    pg.wait_for_timeout(350)
    print("\n=== C) 새벽 3시 재실행 (12/8 00:00~06:59 → 12/7 몫) ===")
    print("clock:", pg.inner_text("#clock").replace("\n", " "), "| earned:", pg.inner_text("#earned"))
    print("eyebrow:", pg.inner_text("#eyebrow"))
    print("errors:", errors or "none")
    b.close()
