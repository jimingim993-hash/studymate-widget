import sys, json, importlib.util, pathlib
sys.argv = [sys.argv[0], sys.argv[1]]
spec = importlib.util.spec_from_file_location("cap", pathlib.Path(__file__).with_name("capture.py"))
src = pathlib.Path(__file__).with_name("capture.py").read_text(encoding="utf-8")
head = src.split("with sync_playwright() as p:")[0]
exec(head)
with sync_playwright() as p:
    br = p.chromium.launch()
    for w, h, name in [(1280, 820, "web-desktop.png"), (1440, 900, "web-desktop-wide.png")]:
        ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, locale="ko-KR", timezone_id="Asia/Seoul", service_workers="block")
        ctx.add_init_script("try{localStorage.setItem('studymate.v1', %s)}catch(e){}" % json.dumps(json.dumps(state("general"))))
        pg = ctx.new_page(); pg.clock.install(time=qa.FIXED); pg.goto(URL, wait_until="load"); pg.wait_for_timeout(1500)
        pg.screenshot(path=str(OUT / name)); print("saved", name); ctx.close()
    br.close()
