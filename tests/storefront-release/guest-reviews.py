"""Check the printed QR journey on a compiled loopback storefront without sending any customer data."""
import argparse
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def exercise(browser, base, width):
    context = browser.new_context(
        viewport={"width": width, "height": 844}, reduced_motion="reduce", service_workers="block"
    )
    actions, errors = [], []
    code = "f" * 32

    def local_only(route):
        request = route.request
        if not request.url.startswith(base + "/") or code in request.url:
            return route.abort()
        if request.url == base + "/api/customer-config?reviews=guest":
            assert request.method == "POST" and "cookie" not in request.all_headers()
            fields = request.post_data_json
            assert fields["code"] == code
            actions.append(fields["action"])
            if fields["action"] == "items":
                return route.fulfill(json={"items": [{"id": "bpc-157", "name": "BPC-157"}]})
            if fields["action"] == "stop":
                return route.fulfill(json={"stopped": True})
            assert fields["product_id"] == "bpc-157" and fields["rating"] == 1 and fields["consent"]
            return route.fulfill(json={"status": "pending"})
        if request.method != "GET":
            return route.abort()
        return route.continue_()

    context.route("**/*", local_only)
    try:
        page = context.new_page()
        page.set_default_timeout(10000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base + "/shop#write-review")
        panel = page.locator("#write-review")
        panel.locator("[name=code]").fill(code)
        panel.locator("button[type=submit]").click()
        panel.locator("input[type=radio]").first.check()
        panel.locator("[name=nickname]").fill("Fixture reviewer")
        panel.locator("[name=headline]").fill("Packaging")
        panel.locator("[name=feedback]").fill("Synthetic test")
        panel.locator("[type=checkbox]").check()
        assert panel.evaluate("(el) => el.scrollWidth <= el.clientWidth")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        panel.locator("button[type=submit]").click()
        expect(panel.locator("[role=status]")).to_contain_text("awaiting moderation")
        assert code not in page.url
        page.reload()
        panel.locator("[name=code]").fill(code)
        panel.locator("[data-stop]").click()
        expect(panel.locator("[role=status]")).to_contain_text("are off")
        assert code not in page.url
        assert actions == ["items", "submit", "stop"] and not errors, (actions, errors)
        print(f"PASS guest feedback, opt-out and overflow at {width}px")
    finally:
        context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin", help="http://127.0.0.1:43911 from tests/storefront-release/serve.cjs")
    parser.add_argument("--engine", choices=["webkit", "chromium"], default="webkit")
    parser.add_argument("--executable")
    args = parser.parse_args()
    origin = args.origin.rstrip("/")
    target = urlsplit(origin)
    if target.hostname != "127.0.0.1" or origin != f"http://127.0.0.1:{target.port}":
        parser.error("Supply the loopback fixture origin only")
    with sync_playwright() as playwright:
        instance = getattr(playwright, args.engine).launch(headless=True, executable_path=args.executable)
        try:
            for viewport in (320, 375, 1440):
                exercise(instance, origin, viewport)
        finally:
            instance.close()
