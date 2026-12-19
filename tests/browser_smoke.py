"""Run with both local servers running (see README). Requires playwright and Chromium."""
import os
from playwright.sync_api import sync_playwright

URL = os.getenv("RACE_TEST_URL","http://127.0.0.1:5173/")
def check(page, name):
    dimensions = page.evaluate("({w:document.documentElement.clientWidth, sw:document.documentElement.scrollWidth, h:document.documentElement.clientHeight, sh:document.documentElement.scrollHeight})")
    assert dimensions["sw"] <= dimensions["w"]+1, (name, dimensions)
    assert page.locator("img").evaluate_all("(imgs)=>imgs.filter(i=>i.complete&&!i.naturalWidth).map(i=>i.src)") == [], name
    print(name, dimensions, flush=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--no-sandbox"])
    page=browser.new_page(viewport={"width":1366,"height":768}, reduced_motion="reduce")
    errors=[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.set_viewport_size({"width":320,"height":568})
    check(page,"landing 320x568")
    page.get_by_role("button", name="PLAY GAME", exact=False).click()
    check(page,"setup 320x568")
    page.get_by_role("button", name="LEARN FIRST").click()
    check(page,"tutorial 320x568")
    page.set_viewport_size({"width":1366,"height":768})
    for i in range(7):
        page.get_by_role("button", name="Next →").click()
    page.get_by_role("button", name="Start game").click()
    page.get_by_role("button", name="Run real-data backtest",exact=False).wait_for()
    page.get_by_role("button", name="Run real-data backtest",exact=False).click(timeout=15000)
    page.get_by_text("250 identical held-out targets",exact=False).wait_for(timeout=240000)
    assert page.locator(".score-panel tbody tr").count()==8
    for width,height in [(1920,1080),(1366,768),(1024,600),(768,1024),(390,844),(320,568)]:
        page.set_viewport_size({"width":width,"height":height})
        check(page, f"arena {width}x{height}")
        page.locator(".score-panel").scroll_into_view_if_needed()
        assert page.evaluate("window.scrollY") > 0
    table=page.locator(".score-panel .table-scroll").first
    assert table.evaluate("(e)=>e.scrollWidth>e.clientWidth")
    table.evaluate("(e)=>e.scrollLeft=e.scrollWidth")
    assert table.evaluate("(e)=>e.scrollLeft")>0
    table.evaluate("(e)=>e.scrollLeft=0")
    page.screenshot(path="/tmp/horse-mobile.png",full_page=True)
    page.set_viewport_size({"width":1366,"height":768})
    page.screenshot(path="/tmp/horse-desktop.png",full_page=True)
    page.get_by_role("button",name="START FOUR-HORSE RACE",exact=False).click()
    page.get_by_text("Observed return:",exact=False).wait_for()
    page.get_by_role("button",name="Next held-out round",exact=False).click()
    page.get_by_role("button",name="Results / Leaderboard",exact=False).click()
    assert page.get_by_text("Played rounds").is_visible()
    for width,height in [(1366,768),(390,844),(320,568)]:
        page.set_viewport_size({"width":width,"height":height})
        for name in ["Forecast Lab","Model Arena","Daily Market Stats","Model Explainers","ESG Centre","Results / Leaderboard","My Profile","Race Arena"]:
            page.get_by_role("button",name=name,exact=False).first.click()
            check(page,f"{name} {width}x{height}")
    page.get_by_role("button",name="Forecast Lab",exact=False).first.click()
    page.get_by_role("button",name="Fit latest forecast").click()
    page.get_by_text("Forecast issued after",exact=False).wait_for(timeout=60000)
    page.get_by_role("button",name="Race Arena",exact=False).first.click()
    with page.expect_download() as downloaded:
        page.get_by_role("button",name="Download all forecast rows",exact=False).click()
    assert downloaded.value.suggested_filename.endswith(".csv")
    page.get_by_label("Forecast target").select_option("5")
    assert page.get_by_text("Run the Python backtest to calculate these scores",exact=False).is_visible()
    assert not errors, errors
    print("BROWSER SMOKE PASSED",flush=True)
    browser.close()
