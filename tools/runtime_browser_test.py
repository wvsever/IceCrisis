#!/usr/bin/env python3
"""Browser regression and screenshot evidence for the isolated simulation."""
import argparse
import functools
import http.server
import json
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from transfer_binary import metadata

def run(out):
    site=out/"site"
    report=json.loads((site/"report.json").read_text())
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(site)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    cases=[]
    try:
        with sync_playwright() as pw:
            for browser_type, label, viewport in [(pw.chromium,"desktop",{"width":1440,"height":810}),
                                                   (pw.webkit,"mobile",{"width":390,"height":844})]:
                browser=browser_type.launch()
                try:
                    page=browser.new_page(viewport=viewport,device_scale_factor=1)
                    errors=[]
                    page.on("pageerror",lambda e: errors.append(str(e)))
                    page.goto(f"http://127.0.0.1:{server.server_port}/")
                    page.wait_for_selector("body[data-ready=true]")
                    page.locator("#scale").fill("48" if label=="mobile" else "96")
                    page.locator("#scale").dispatch_event("change")
                    def snapshot(name):
                        path=out/"screenshots"/f"{label}-{name}.png"
                        path.parent.mkdir(parents=True,exist_ok=True)
                        page.locator("#gallery").screenshot(path=str(path))
                        return metadata(path.read_bytes())
                    assert page.locator("#gallery .tile").count()>=8
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.evaluate("({viewport:innerWidth, width:document.documentElement.scrollWidth, overflowing:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,10).map(e=>e.tagName+'#'+e.id)})")
                    page.select_option("#sequence","transition")
                    expected=["idle",*[f"walk{i}" for i in range(6)],"jump","swim0","swim1","sink","dive"]
                    for i,key in enumerate(expected):
                        assert page.locator("#phase").inner_text()==key
                        assert set(page.locator(".tile").evaluate_all("(xs)=>xs.map(x=>x.dataset.frame)"))=={key}
                        if i==0: standing=snapshot("standing")
                        if key=="swim0": swimming=snapshot("swimming")
                        page.click("#step")
                    assert page.locator("#phase").inner_text()=="idle"
                    page.select_option("#sequence","complete")
                    for key in ["idle",*[f"walk{i}" for i in range(6)],"tense","alert0","alert1","cheer","jump","swim0","swim1","sink","dive"]:
                        assert page.locator("#phase").inner_text()==key
                        page.click("#step")
                    page.select_option("#role","developer")
                    assert page.locator(".tile").count() in (1,2)
                    # Exercise the real control, including change-on-blur, and
                    # assert that repeated timer ticks advance the rendered frame.
                    page.select_option("#sequence","walk")
                    page.locator("#timing").fill("100")
                    page.click("#play")
                    expect(page.locator("#play")).to_have_attribute("aria-pressed","true")
                    page.wait_for_function("Number(document.getElementById('phase').dataset.index) >= 2", polling=50, timeout=10000)
                    assert page.locator("#phase").inner_text() in [f"walk{i}" for i in range(6)]
                    page.click("#play")
                    expect(page.locator("#play")).to_have_attribute("aria-pressed","false")
                    paused=int(page.locator("#phase").get_attribute("data-index"))
                    page.wait_for_timeout(350)
                    assert int(page.locator("#phase").get_attribute("data-index"))==paused
                    page.click("#play")
                    expect(page.locator("#play")).to_have_attribute("aria-pressed","true")
                    page.wait_for_function("(previous) => Number(document.getElementById('phase').dataset.index) > previous", arg=paused, polling=50, timeout=10000)
                    page.locator("#timing").fill("200")
                    page.locator("#timing").press("Tab")
                    expect(page.locator("#play")).to_have_attribute("aria-pressed","true")
                    before=int(page.locator("#phase").get_attribute("data-index"))
                    page.wait_for_function("(previous) => Number(document.getElementById('phase').dataset.index) > previous", arg=before, polling=50, timeout=10000)
                    page.click("#play")
                    expect(page.locator("#play")).to_have_attribute("aria-pressed","false")
                    page.select_option("#sequence","idle")
                    page.select_option("#role","all")
                    for bg in ("light","dark","desktop" if label=="desktop" else "mobile","underwater"):
                        page.select_option("#bg",bg)
                        snapshot(bg)
                    page.select_option("#view","ice")
                    page.locator("#probe").evaluate("(el) => { el.value = 10; }")
                    page.locator("#probe").dispatch_event("change")
                    page.select_option("#sequence","A")
                    for i in range(4):
                        snapshot(f"ice-A-{i}")
                        page.click("#step")
                    page.select_option("#sequence","B")
                    for i in range(4):
                        snapshot(f"ice-B-{i}")
                        page.click("#step")
                    page.select_option("#view","ui")
                    assert page.locator(".tile").count()>=1
                    assert not errors,errors
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.evaluate("({viewport:innerWidth, width:document.documentElement.scrollWidth, overflowing:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,10).map(e=>e.tagName+'#'+e.id)})")
                    cases.append({"viewport":viewport,"browser":label,"status":"PASS","standing":standing,"swimming":swimming})
                finally:
                    browser.close()
    finally:
        server.shutdown()
        server.server_close()
        (out/"browser-report.json").write_text(json.dumps({"mode":"SIMULATION_ONLY","commit":report["commit"],"cases":cases},indent=2)+"\n")

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--out",type=Path,required=True)
    run(p.parse_args().out)
