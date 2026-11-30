#!/usr/bin/env python3
"""Launch the built PURE app in an anonymous CI iPhone simulator.

No sign-in, credentials, taps, form submissions or business mutations. The
result proves installation/process launch and provides a login screenshot;
it does not establish authenticated workflow or physical-iPhone acceptance.
"""

import base64
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import sys
import time


ROOT = Path(__file__).resolve().parent.parent
APP = Path(os.environ.get("PURE_IOS_APP", str(ROOT / "build/ios/Build/Products/Debug-iphonesimulator/PureStudio.app"))).resolve()
OUTPUT = Path(os.environ.get("PURE_UI_OUTPUT", str(ROOT / "build/mobile-review"))).resolve()
BUNDLE = "com.getpurelabs.Pure"


def log(message):
    print("PURE_IOS_SMOKE:" + message, flush=True)


def run(arguments, timeout=30, check=True):
    """Every subprocess has a timeout of at most 60 seconds."""
    result = subprocess.run(arguments, text=True, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, timeout=min(timeout, 60))
    if check and result.returncode:
        detail = (result.stderr or result.stdout).strip()[-1200:]
        raise RuntimeError(f"{arguments[0]} operation failed ({result.returncode}): {detail}")
    return result


def choose_iphone():
    inventory = json.loads(run(["xcrun", "simctl", "list", "devices", "available", "--json"]).stdout)
    candidates = []
    for runtime, devices in inventory.get("devices", {}).items():
        if ".iOS-" not in runtime:
            continue
        version = tuple(int(value) for value in re.findall(r"\d+", runtime.rsplit(".iOS-", 1)[-1]))
        if not version or version[0] < 17:
            continue
        for device in devices:
            if device.get("isAvailable") and device.get("name", "").startswith("iPhone"):
                candidates.append((device.get("state") == "Booted", version, device.get("name", ""), device))
    if not candidates:
        raise RuntimeError("No available iPhone simulator with iOS 17 or later.")
    return max(candidates, key=lambda value: value[:3])[3]


def wait_for_boot(udid):
    # Fresh CI simulators sometimes need more than a minute. Each bounded
    # bootstatus invocation waits at most 60 seconds and can safely be retried.
    for attempt in range(1, 4):
        log(f"Waiting for simulator boot ({attempt}/3)")
        try:
            run(["xcrun", "simctl", "bootstatus", udid, "-b"], timeout=60)
            return
        except subprocess.TimeoutExpired:
            if attempt == 3:
                raise RuntimeError("Simulator did not become ready within three bounded boot waits.") from None


def confirm_running(pid, executable):
    result = run(["ps", "-p", str(pid), "-o", "stat=", "-o", "comm="], check=False)
    value = result.stdout.strip()
    if result.returncode or not value:
        raise RuntimeError("PURE exited after launch; inspect the simulator crash report.")
    fields = value.split(maxsplit=1)
    if len(fields) != 2 or fields[0].startswith(("Z", "X")) or Path(fields[1]).name != executable:
        raise RuntimeError("The launched PURE process is no longer running.")


def main():
    if sys.platform != "darwin":
        raise RuntimeError("This launch smoke check requires macOS and Xcode.")
    if not APP.is_dir():
        raise RuntimeError(f"Built simulator app not found at {APP}.")
    with (APP / "Info.plist").open("rb") as stream:
        info = plistlib.load(stream)
    if info.get("CFBundleIdentifier") != BUNDLE:
        raise RuntimeError("Built app bundle identifier does not match the PURE smoke target.")
    executable = info.get("CFBundleExecutable")
    if not isinstance(executable, str) or not executable:
        raise RuntimeError("Built app has no executable name.")

    OUTPUT.mkdir(parents=True, exist_ok=True)
    device = choose_iphone()
    udid = device["udid"]
    log("Selected " + device["name"])
    if device.get("state") != "Booted":
        boot = run(["xcrun", "simctl", "boot", udid], check=False)
        if boot.returncode and "Booted" not in (boot.stderr + boot.stdout):
            raise RuntimeError("Could not boot selected iPhone simulator: " + boot.stderr.strip()[-800:])
    wait_for_boot(udid)
    run(["xcrun", "simctl", "install", udid, str(APP)], timeout=60)
    launched = run(["xcrun", "simctl", "launch", "--terminate-running-process", udid, BUNDLE], timeout=45)
    match = re.search(re.escape(BUNDLE) + r":\s*(\d+)\b", launched.stdout)
    if not match:
        raise RuntimeError("Simulator launch returned no PURE process ID.")
    pid = int(match.group(1))
    log("Installed and launched PURE; waiting for its anonymous login screen")
    time.sleep(8)
    confirm_running(pid, executable)
    png = OUTPUT / "native-launch.png"
    jpeg = OUTPUT / "native-launch.jpg"
    run(["xcrun", "simctl", "io", udid, "screenshot", "--type=png", str(png)], timeout=30)
    run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "45", "--resampleHeightWidthMax", "900", str(png), "--out", str(jpeg)], timeout=30)
    confirm_running(pid, executable)
    print("PURE_UI_IMAGE:native-launch:" + base64.b64encode(jpeg.read_bytes()).decode("ascii"), flush=True)
    print("PURE_UI_RESULT:" + json.dumps({"name": "native-launch", "installed": True, "process_alive": True, "credentials_entered": False, "authenticated_workflow_tested": False, "simulator": device["name"], "screenshot": str(png), "scope": "Anonymous simulator launch only; login-screen content requires visual review."}), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("PURE_UI_RESULT:" + json.dumps({"name": "native-launch", "failure": str(error)}), flush=True)
        sys.exit(1)
