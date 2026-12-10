"""Compare two isolated storefronts with paired, cold Android shop interactions."""

import argparse
import asyncio
import importlib.util
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.async_api import async_playwright

lab_path = Path(__file__).with_name("storefront-vitals.py")
spec = importlib.util.spec_from_file_location("storefront_vitals", lab_path)
lab = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lab)


async def compare(args):
    origins = {"baseline": args.baseline.rstrip("/"), "candidate": args.candidate.rstrip("/")}
    rows = {stage: {"menu": [], "catalog": []} for stage in origins}
    args.output.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"))
        try:
            for run in range(1, args.runs + 1):
                # Reverse each successive pair to distribute warm-host and scheduling effects.
                stages = list(origins) if run % 2 else list(reversed(origins))
                actions = ("menu", "catalog") if run % 2 else ("catalog", "menu")
                for action in actions:
                    for stage in stages:
                        result = await lab.navigate(
                            browser, "android-chromium", pw.devices["Pixel 7"], origins[stage], "/shop", action
                        )
                        if result["interaction_ms"] is None:
                            raise AssertionError(f"{stage} {action}: browser supplied no Event Timing observation")
                        samples = rows[stage][action]
                        samples.append(dict(profile="android-chromium", path="/shop", run=run, **result))
                        output = {
                            "origin": origins[stage],
                            "interaction": action,
                            "browser_versions": {"android-chromium": browser.version},
                            "runs": samples,
                            "summary": lab.summarize(samples),
                        }
                        path = args.output / f"{stage}-paired-{action}.json"
                        path.write_text(json.dumps(output, indent=2) + "\n")
                        print(run, stage, action, result["interaction_ms"], flush=True)
        finally:
            await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline")
    parser.add_argument("candidate")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--runs", type=int, default=10, choices=range(1, 21), metavar="1..20")
    args = parser.parse_args()
    if any(urlsplit(url).hostname not in ("127.0.0.1", "localhost", "::1") for url in (args.baseline, args.candidate)):
        parser.error("Use the isolated baseline and candidate storefronts for a paired comparison")
    asyncio.run(compare(args))
