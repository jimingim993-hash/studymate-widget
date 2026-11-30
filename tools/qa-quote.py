#!/usr/bin/env python3
"""공부메이트 — 오늘의 공부 명언 검수 (하루 경계 07:00 전환·같은 날 유지·다크 모드).

사용법: python3 tools/qa-quote.py [출력폴더]
"""
import json
import pathlib
import sys
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP = (ROOT / "app" / "index.html").resolve()
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "browser"
OUT.mkdir(parents=True, exist_ok=True)

errors = []


def quote(pg):
    return (pg.inner_text("#quoteText"), pg.inner_text("#quoteAuthor"), pg.inner_text("#quoteSwitch"))


def new_page(browser, iso):
    ctx = browser.new_context(viewport={"width": 400, "height": 740}, device_scale_factor=2,
                              locale="ko-KR", timezone_id="Asia/Seoul")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.clock.install(time=iso)
    pg.goto(APP.as_uri())
    pg.evaluate("localStorage.clear()")
    pg.reload()
    pg.wait_for_timeout(600)
    return ctx, pg


def layout(pg, tag):
    box = pg.evaluate("""() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect();
        return {top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height)}; };
      const panel = document.getElementById('panel-cal');
      const txt = document.querySelector('.q-text');
      return {
        quote: r('#quoteCard'), text: r('.q-text'), author: r('#quoteAuthor'),
        tabs: r('#tabs'), panel: r('#panel-cal'), panelScroll: [panel.scrollHeight, panel.clientHeight],
        textClamp: [txt.scrollHeight, txt.clientHeight],
        bodyScrollX: [document.body.scrollWidth, document.body.clientWidth],
        quoteFontFamily: getComputedStyle(document.querySelector('.q-text')).fontSize
      };
    }""")
    print(f"[{tag}]", json.dumps(box, ensure_ascii=False))
    return box


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox", "--allow-file-access-from-files"])

        # 1) 11/30 밤 — 오늘 몫 / 라이트
        ctx, pg = new_page(browser, "2026-11-30T21:00:00+09:00")
        q1 = quote(pg)
        print("11/30 21:00 ->", q1)
        layout(pg, "light")
        pg.screenshot(path=str(OUT / "sm-20-quote-light.png"))

        # 2) 같은 날 새로고침 → 같은 문구
        pg.reload(); pg.wait_for_timeout(500)
        q2 = quote(pg)
        print("reload ->", q2, "same:", q1[0] == q2[0])

        # 3) ↻ → 다른 문구, 새로고침해도 유지
        pg.click("#quoteNext"); pg.wait_for_timeout(600)
        q3 = quote(pg)
        print("after ↻ ->", q3, "changed:", q3[0] != q2[0])
        pg.screenshot(path=str(OUT / "sm-21-quote-next.png"))
        pg.reload(); pg.wait_for_timeout(500)
        q4 = quote(pg)
        print("reload after ↻ ->", q4, "kept:", q4[0] == q3[0])

        # 4) 다크
        pg.click("#themeBtn"); pg.wait_for_timeout(500)
        pg.screenshot(path=str(OUT / "sm-22-quote-dark.png"))
        layout(pg, "dark")

        # 5) 사용법 시트
        pg.click('[data-nav="guide"]'); pg.wait_for_timeout(450)
        pg.screenshot(path=str(OUT / "sm-25-guide.png"))
        pg.click('#sheet-guide .back'); pg.wait_for_timeout(300)
        ctx.close()

        # 6) 오전 6:59:50 → 7:00:11 : 날짜 키가 바뀌면 명언 자동 전환
        print("\n=== 07:00 하루 경계 ===")
        ctx, pg = new_page(browser, "2026-12-01T06:59:50+09:00")
        print("06:59:50 ->", quote(pg))
        pg.clock.fast_forward(21_000)
        pg.wait_for_timeout(900)
        print("07:00:11 ->", quote(pg), "| toast:", pg.inner_text("#toast"))
        pg.screenshot(path=str(OUT / "sm-23-quote-0700.png"))
        ctx.close()

        # 7) 접기/펼치기
        ctx, pg = new_page(browser, "2026-11-30T21:00:00+09:00")
        pg.click("#foldBtn"); pg.wait_for_timeout(500)
        pg.screenshot(path=str(OUT / "sm-24-folded.png"))
        pg.click("#miniOpen"); pg.wait_for_timeout(500)
        layout(pg, "unfolded")

        # 8) 100일 순환 중복 0 확인
        seq = pg.evaluate("""() => {
          const out = [];
          for (let i = 0; i < 100; i++) {
            const d = new Date(Date.UTC(2026, 0, 1) + i * 86400000);
            const p = d.toISOString().slice(0, 10).split('-').map(Number);
            const days = Math.floor(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000);
            out.push(((days * 37) % 100 + 100) % 100);
          }
          return out;
        }""")
        print("\n100일 인덱스 중복:", len(seq) - len(set(seq)), "· 앞 7일:", seq[:7])
        ctx.close()

        print("errors:", errors if errors else "none")
        browser.close()


if __name__ == "__main__":
    main()
