# html/NN_*.html → NN_*.png (가로 860px, 2배 해상도 = 1720px)
import sys, pathlib
from playwright.sync_api import sync_playwright
W = pathlib.Path(__file__).resolve().parent.parent
names = sys.argv[1:] or sorted(p.stem for p in (W / "html").glob("[0-9][0-9]_*.html"))
with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport={"width": 860, "height": 800}, device_scale_factor=2)
    for n in names:
        pg.goto((W / "html" / f"{n}.html").as_uri()); pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(400)
        over = pg.evaluate("""() => [...document.querySelectorAll('h1,h2,h3,b,p,span,div,td,th,li')].filter(e =>
            e.children.length===0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow!=='visible').map(e=>e.textContent.slice(0,30))""")
        wide = pg.evaluate("document.documentElement.scrollWidth")
        out = W / f"{n}.png"; pg.screenshot(path=str(out), full_page=True)
        h = pg.evaluate("document.documentElement.scrollHeight")
        print(f"{n}.png  860x{h} (x2)  scrollWidth={wide}  clipped={over}")
    br.close()
