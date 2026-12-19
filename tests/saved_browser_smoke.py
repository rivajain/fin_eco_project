"""Test production Vite output with no backend. Run npm run preview first."""
import os
from playwright.sync_api import sync_playwright

URL = os.getenv("RACE_TEST_URL", "http://127.0.0.1:4173/")
def check(page, name):
    dims = page.evaluate("({w:document.documentElement.clientWidth, sw:document.documentElement.scrollWidth, h:document.documentElement.clientHeight, sh:document.documentElement.scrollHeight})")
    assert dims["sw"] <= dims["w"]+1, (name, dims)
    assert page.locator("img").evaluate_all("(imgs)=>imgs.filter(i=>i.complete&&!i.naturalWidth).map(i=>i.src)") == [], name
    print(name, dims, flush=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=["--no-sandbox","--disable-dev-shm-usage"])
    page = browser.new_page(viewport={"width":1366,"height":768}, reduced_motion="reduce")
    errors=[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    for width,height in [(1366,768),(1024,600),(768,1024),(390,844),(320,568)]:
        page.set_viewport_size({"width":width,"height":height})
        check(page, f"landing {width}x{height}")
    page.screenshot(path="/tmp/new-landing-mobile.png",full_page=True)
    page.set_viewport_size({"width":1366,"height":768})
    page.screenshot(path="/tmp/new-landing.png",full_page=True)
    page.get_by_role("button", name="PLAY GAME", exact=False).click()
    page.get_by_label("MODEL TO LEARN FIRST").select_option("ols")
    page.get_by_role("button",name="START RACE",exact=False).click()
    assert page.locator(".staging-field").is_visible()
    assert page.locator(".lanes").count()==0
    assert page.get_by_label("Contender",exact=True).input_value()=="OLS"
    page.get_by_text("1246 aligned observations",exact=False).wait_for(timeout=15000)
    page.screenshot(path="/tmp/new-staging.png",full_page=True)
    page.get_by_role("button",name="Run real-data backtest",exact=False).click()
    page.get_by_text("250 identical held-out targets",exact=False).wait_for(timeout=15000)
    assert page.locator(".staging-field").is_visible()
    assert page.locator(".lanes").count()==0
    assert page.locator(".score-panel tbody tr").count()==8
    for width,height in [(1920,1080),(1366,768),(1024,600),(768,1024),(390,844),(320,568)]:
        page.set_viewport_size({"width":width,"height":height})
        check(page, f"arena {width}x{height}")
        page.locator(".score-panel").scroll_into_view_if_needed()
        assert page.evaluate("window.scrollY")>0
    table = page.locator(".score-panel .table-scroll").first
    table.evaluate("(e)=>e.scrollLeft=e.scrollWidth")
    assert table.evaluate("(e)=>e.scrollLeft")>0
    page.screenshot(path="/tmp/new-arena-mobile.png",full_page=True)
    page.set_viewport_size({"width":1366,"height":768})
    page.get_by_role("button",name="START FOUR-HORSE RACE",exact=False).click()
    page.locator(".lanes").wait_for()
    assert page.locator(".lane").count()==4
    page.get_by_text("Observed return:",exact=False).wait_for()
    page.screenshot(path="/tmp/new-race.png",full_page=True)
    page.get_by_label("Contender for next race").select_option("ARIMA_GARCH_mean")
    page.get_by_role("button",name="Next held-out round",exact=False).click()
    assert page.locator(".staging-field").is_visible()
    assert page.get_by_label("Contender",exact=True).input_value()=="ARIMA_GARCH_mean"
    page.get_by_label("Forecast target").select_option("5")
    page.get_by_label("Published backtest preset").select_option("expanding311")
    page.get_by_role("button",name="Run real-data backtest",exact=False).click()
    page.get_by_text("311 identical held-out targets",exact=False).wait_for(timeout=15000)
    page.get_by_text("Source: published historical Python backtest",exact=False).wait_for()
    with page.expect_download() as downloaded:
        page.get_by_role("button",name="Download all forecast rows",exact=False).click()
    assert downloaded.value.suggested_filename=="wti-h5-forecasts.csv"
    for width,height in [(1366,768),(390,844),(320,568)]:
        page.set_viewport_size({"width":width,"height":height})
        for name in ["Forecast Lab","Model Arena","Daily Market Stats","Model Explainers","ESG Centre","Results / Leaderboard","My Profile","Race Arena"]:
            page.get_by_role("button",name=name,exact=False).first.click()
            check(page,f"{name} {width}x{height}")
    assert not errors, errors
    print("SAVED BROWSER SMOKE PASSED",flush=True)
    browser.close()
