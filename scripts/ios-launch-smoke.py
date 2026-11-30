#!/usr/bin/env python3
"""Launch the built PURE app in an anonymous CI iPhone simulator.

No sign-in, credentials, taps, form submissions or business mutations. The
result proves installation/process launch and provides a login screenshot;
it does not establish authenticated workflow or physical-iPhone acceptance.
"""

import argparse
import base64
import json
import os
from pathlib import Path
import plistlib
import re
import signal
import subprocess
import sys
import time


ROOT = Path(__file__).resolve().parent.parent
APP = Path(os.environ.get("PURE_IOS_APP", str(ROOT / "build/ios/Build/Products/Debug-iphonesimulator/PureStudio.app"))).resolve()
OUTPUT = Path(os.environ.get("PURE_UI_OUTPUT", str(ROOT / "build/mobile-review"))).resolve()
BUNDLE = "com.getpurelabs.Pure"
LOG_PREFIX = "launch"
COMMAND_NUMBER = 0


def log(message):
    print("PURE_IOS_SMOKE:" + message, flush=True)


def run(arguments, timeout=30, check=True, label=None):
    """One bounded process, polled every 15s, with retained command output.

    Files avoid an inherited stdout pipe keeping timeout cleanup blocked. A
    cold boot gets one continuous readiness check, rather than killing and
    restarting bootstatus every minute and losing its migration diagnostics.
    """
    global COMMAND_NUMBER
    if not 0 < timeout <= 300:
        raise ValueError("Native smoke commands need a deadline of at most 300 seconds.")
    COMMAND_NUMBER += 1
    label = label or "-".join(arguments[:3])
    stem = f"{LOG_PREFIX}-{COMMAND_NUMBER:02d}-" + re.sub(r"[^a-zA-Z0-9_-]", "-", label)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    stdout_path, stderr_path = OUTPUT / (stem + ".out.log"), OUTPUT / (stem + ".err.log")
    start = time.monotonic()
    timed_out = False
    with stdout_path.open("wb") as stdout, stderr_path.open("wb") as stderr:
        process = subprocess.Popen(arguments, stdout=stdout, stderr=stderr, start_new_session=True)
        previous_tail = ""
        while process.poll() is None:
            remaining = timeout - (time.monotonic() - start)
            if remaining <= 0:
                timed_out = True
                # Only this command's process group; never reset CoreSimulator
                # or terminate other applications on the runner.
                for sent_signal, grace in ((signal.SIGTERM, 2), (signal.SIGKILL, 3)):
                    try:
                        os.killpg(process.pid, sent_signal)
                    except ProcessLookupError:
                        pass
                    try:
                        process.wait(timeout=grace)
                    except subprocess.TimeoutExpired:
                        pass
                break
            try:
                process.wait(timeout=min(15, remaining))
            except subprocess.TimeoutExpired:
                tail = stdout_path.read_text(errors="replace")[-1200:].strip()
                log(f"{label}: waiting ({int(time.monotonic() - start)}s/{timeout}s)")
                if tail and tail != previous_tail:
                    log(tail)
                    previous_tail = tail
    out, err = stdout_path.read_text(errors="replace"), stderr_path.read_text(errors="replace")
    log(f"{label}: {'timed out' if timed_out else 'exit ' + str(process.returncode)} after {time.monotonic() - start:.1f}s")
    if timed_out:
        log((err or out)[-1600:].strip() or "No command output before the deadline.")
        raise subprocess.TimeoutExpired(arguments, timeout, output=out, stderr=err)
    result = subprocess.CompletedProcess(arguments, process.returncode, out, err)
    if check and result.returncode:
        detail = (result.stderr or result.stdout).strip()[-1200:]
        raise RuntimeError(f"{label} failed ({result.returncode}): {detail}")
    return result


def version_pair(value):
    parts = tuple(int(part) for part in re.findall(r"\d+", value))
    return (parts + (0, 0))[:2]


def choose_iphone(inventory, sdk, preferred_udid=None):
    """Match the selected Xcode SDK, never the newest unrelated runtime."""
    runtimes = [runtime for runtime in inventory.get("runtimes", [])
                if runtime.get("isAvailable") and ".iOS-" in runtime.get("identifier", "")]
    matched = [runtime for runtime in runtimes if version_pair(runtime.get("version", "")) == version_pair(sdk)]
    if version_pair(sdk)[0] < 17 or not matched:
        available = ", ".join(runtime.get("version", "unknown") for runtime in runtimes) or "none"
        raise RuntimeError(f"No available iOS runtime matching the selected Xcode Simulator SDK {sdk}; available: {available}.")
    candidates = []
    for runtime in matched:
        for device in inventory.get("devices", {}).get(runtime["identifier"], []):
            if device.get("isAvailable") and device.get("name", "").startswith("iPhone"):
                if preferred_udid and device.get("udid") != preferred_udid:
                    continue
                candidates.append({**device, "runtime": runtime["identifier"], "runtime_version": runtime["version"], "sdk": sdk})
    if not candidates:
        raise RuntimeError(f"No available {'prepared ' if preferred_udid else ''}iPhone for Simulator SDK {sdk}.")
    # Prefer a current full-size phone; any fallback stays in the same SDK runtime.
    return min(candidates, key=lambda device: (device["name"] != "iPhone 16", device.get("state") != "Booted", device["name"], device["udid"]))


def wait_for_boot(udid, timeout=300):
    run(["xcrun", "simctl", "bootstatus", udid, "-b"], timeout=timeout, label="simulator-readiness")


def diagnostics(device):
    """Bounded, anonymous runner diagnostics; no credential/environment dump."""
    commands = [
        ("device-inventory", ["xcrun", "simctl", "list", "devices", "available", "--json"]),
        ("memory", ["/usr/bin/vm_stat"]),
    ]
    if device:
        commands.append(("springboard", ["xcrun", "simctl", "spawn", device["udid"], "launchctl", "print", "system/com.apple.SpringBoard"]))
    for label, command in commands:
        try:
            result = run(command, timeout=10, check=False, label="diagnostic-" + label)
            log((result.stdout or result.stderr)[-2000:].strip())
        except Exception as error:
            log(f"Diagnostic {label} unavailable: {error}")


def confirm_running(pid, executable):
    result = run(["ps", "-p", str(pid), "-o", "stat=", "-o", "comm="], check=False)
    value = result.stdout.strip()
    if result.returncode or not value:
        raise RuntimeError("PURE exited after launch; inspect the simulator crash report.")
    fields = value.split(maxsplit=1)
    if len(fields) != 2 or fields[0].startswith(("Z", "X")) or Path(fields[1]).name != executable:
        raise RuntimeError("The launched PURE process is no longer running.")


def main(argv=None):
    global LOG_PREFIX
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepare", action="store_true", help="Boot the SDK-matched simulator before compilation; retain its identity for launch.")
    args = parser.parse_args(argv)
    LOG_PREFIX = "prepare" if args.prepare else "launch"
    if sys.platform != "darwin":
        raise RuntimeError("This launch smoke check requires macOS and Xcode.")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    device = None
    try:
        log(run(["xcodebuild", "-version"], label="selected-xcode").stdout.strip())
        sdk = run(["xcrun", "--sdk", "iphonesimulator", "--show-sdk-version"], label="selected-sdk").stdout.strip()
        # The first simctl call mounts the image's runtime disks on a cold VM.
        inventory = json.loads(run(["xcrun", "simctl", "list", "--json"], timeout=180, label="simulator-inventory").stdout)
        selected_path = OUTPUT / "native-simulator.json"
        prepared = json.loads(selected_path.read_text()) if not args.prepare and selected_path.exists() else None
        if prepared and prepared.get("sdk") != sdk:
            raise RuntimeError("Selected Xcode SDK changed after Simulator preparation.")
        device = choose_iphone(inventory, sdk, prepared.get("udid") if prepared else None)
        selected_path.write_text(json.dumps(device, indent=2) + "\n")
        log(f"Selected {device['name']} / iOS {device['runtime_version']} / SDK {sdk} / {device['udid']}")
        wait_for_boot(device["udid"], timeout=60 if prepared else 300)
        if args.prepare:
            log("Prepared Simulator is ready; compilation can begin without competing with cold boot.")
            return
        launch(device)
    except Exception:
        diagnostics(device)
        raise


def launch(device):
    if not APP.is_dir():
        raise RuntimeError(f"Built simulator app not found at {APP}.")
    with (APP / "Info.plist").open("rb") as stream:
        info = plistlib.load(stream)
    if info.get("CFBundleIdentifier") != BUNDLE:
        raise RuntimeError("Built app bundle identifier does not match the PURE smoke target.")
    executable = info.get("CFBundleExecutable")
    if not isinstance(executable, str) or not executable:
        raise RuntimeError("Built app has no executable name.")

    udid = device["udid"]
    run(["xcrun", "simctl", "install", udid, str(APP)], timeout=120, label="install-built-app")
    launched = run(["xcrun", "simctl", "launch", "--terminate-running-process", udid, BUNDLE], timeout=60, label="launch-built-app")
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
    print("PURE_UI_RESULT:" + json.dumps({"name": "native-launch", "installed": True, "process_alive": True, "credentials_entered": False, "authenticated_workflow_tested": False, "simulator": device["name"], "runtime": device["runtime_version"], "sdk": device["sdk"], "screenshot": str(png), "scope": "Anonymous simulator launch only; login-screen content requires visual review."}), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("PURE_UI_RESULT:" + json.dumps({"name": "native-launch", "failure": str(error)}), flush=True)
        sys.exit(1)
