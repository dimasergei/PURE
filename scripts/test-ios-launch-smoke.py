#!/usr/bin/env python3
"""Host-independent regressions for the native CI supervisor and launch gates."""

import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import plistlib
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location("ios_smoke", Path(__file__).with_name("ios-launch-smoke.py"))
smoke = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(smoke)
R18 = "com.apple.CoreSimulator.SimRuntime.iOS-18-5"
R26 = "com.apple.CoreSimulator.SimRuntime.iOS-26-2"


def inventory():
    return {
        "runtimes": [
            {"identifier": R18, "version": "18.5", "isAvailable": True},
            {"identifier": R26, "version": "26.2", "isAvailable": True},
        ],
        "devices": {
            R18: [
                {"name": "iPhone SE (3rd generation)", "udid": "small-phone", "state": "Booted", "isAvailable": True},
                {"name": "iPhone 16", "udid": "matching-phone", "state": "Shutdown", "isAvailable": True},
            ],
            R26: [{"name": "iPhone 17", "udid": "newer-runtime", "state": "Booted", "isAvailable": True}],
        },
    }


def completed(arguments, stdout="", code=0):
    return subprocess.CompletedProcess(arguments, code, stdout, "")


class NativeSmokeTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.output = self.root / "output"
        self.output.mkdir()
        self.addCleanup(patch.stopall)
        patch.object(smoke, "OUTPUT", self.output).start()
        patch.object(smoke, "log").start()

    def app(self):
        app = self.root / "PureStudio.app"
        app.mkdir()
        (app / "Info.plist").write_bytes(plistlib.dumps({"CFBundleIdentifier": smoke.BUNDLE, "CFBundleExecutable": "PureStudio"}))
        patch.object(smoke, "APP", app).start()

    def test_selects_sdk_runtime_even_when_newer_or_small_phone_is_booted(self):
        selected = smoke.choose_iphone(inventory(), "18.5.0")
        self.assertEqual(selected["udid"], "matching-phone")
        self.assertEqual(selected["runtime"], R18)

    def test_missing_matching_runtime_fails_with_available_versions(self):
        with self.assertRaisesRegex(RuntimeError, "SDK 18.6; available: 18.5, 26.2"):
            smoke.choose_iphone(inventory(), "18.6")

    def test_unavailable_matching_runtime_is_not_used(self):
        devices = inventory()
        devices["runtimes"][0]["isAvailable"] = False
        with self.assertRaisesRegex(RuntimeError, "No available iOS runtime"):
            smoke.choose_iphone(devices, "18.5")

    def test_prepared_device_disappearing_does_not_silently_switch_phone(self):
        with self.assertRaisesRegex(RuntimeError, "No available prepared iPhone"):
            smoke.choose_iphone(inventory(), "18.5", "removed-device")

    def native_commands(self, arguments, **kwargs):
        if arguments == ["xcodebuild", "-version"]:
            return completed(arguments, "Xcode 16.4\nBuild version 16F6\n")
        if "--show-sdk-version" in arguments:
            return completed(arguments, "18.5\n")
        if arguments == ["xcrun", "simctl", "list", "--json"]:
            return completed(arguments, json.dumps(inventory()))
        return completed(arguments)

    def test_preparation_and_launch_reuse_the_same_device(self):
        patch.object(smoke.sys, "platform", "darwin").start()
        with patch.object(smoke, "run", side_effect=self.native_commands) as run, patch.object(smoke, "launch") as launch:
            smoke.main(["--prepare"])
            launch.assert_not_called()
            saved = json.loads((self.output / "native-simulator.json").read_text())
            self.assertEqual(saved["udid"], "matching-phone")
            smoke.main([])
            self.assertEqual(launch.call_args.args[0]["udid"], saved["udid"])
            readiness = [call for call in run.call_args_list if "bootstatus" in call.args[0]]
            self.assertEqual([call.args[0][3] for call in readiness], [saved["udid"], saved["udid"]])
            self.assertEqual([call.kwargs["timeout"] for call in readiness], [300, 60])

    def test_changed_sdk_after_preparation_fails_before_launch(self):
        patch.object(smoke.sys, "platform", "darwin").start()
        (self.output / "native-simulator.json").write_text(json.dumps({"sdk": "26.2", "udid": "newer-runtime"}))
        with patch.object(smoke, "run", side_effect=self.native_commands), patch.object(smoke, "launch") as launch:
            with self.assertRaisesRegex(RuntimeError, "SDK changed"):
                smoke.main([])
            launch.assert_not_called()

    def test_readiness_timeout_cannot_advance_to_install_or_be_masked_by_diagnostics(self):
        patch.object(smoke.sys, "platform", "darwin").start()
        def commands(arguments, **kwargs):
            if "bootstatus" in arguments:
                raise subprocess.TimeoutExpired(arguments, 300, output="Waiting on System App")
            if kwargs.get("label", "").startswith("diagnostic-"):
                raise RuntimeError("diagnostics unavailable")
            return self.native_commands(arguments, **kwargs)
        with patch.object(smoke, "run", side_effect=commands), patch.object(smoke, "launch") as launch:
            with self.assertRaises(subprocess.TimeoutExpired):
                smoke.main([])
            launch.assert_not_called()

    def test_install_timeout_never_reaches_launch(self):
        self.app()
        device = smoke.choose_iphone(inventory(), "18.5")
        with patch.object(smoke, "run", side_effect=subprocess.TimeoutExpired("simctl install", 120)) as run:
            with self.assertRaises(subprocess.TimeoutExpired):
                smoke.launch(device)
            self.assertEqual(run.call_count, 1)
            self.assertEqual(run.call_args.args[0][2], "install")

    def test_nonzero_readiness_exit_is_not_treated_as_ready(self):
        with self.assertRaisesRegex(RuntimeError, "failed \\(7\\)"):
            smoke.run([sys.executable, "-c", "import sys; print('boot failed', file=sys.stderr); sys.exit(7)"], timeout=5, label="readiness")
        self.assertTrue(any("boot failed" in path.read_text() for path in self.output.glob("*.err.log")))

    def test_supervisor_deadline_kills_children_and_preserves_output(self):
        child_code = "import signal,time; signal.signal(signal.SIGTERM, signal.SIG_IGN); time.sleep(30)"
        parent_code = "import subprocess,sys,time; p=subprocess.Popen([sys.executable,'-c',sys.argv[1]]); print(p.pid,flush=True); time.sleep(30)"
        start = time.monotonic()
        with self.assertRaises(subprocess.TimeoutExpired) as failed:
            smoke.run([sys.executable, "-c", parent_code, child_code], timeout=0.5, label="bounded-child")
        self.assertLess(time.monotonic() - start, 4)
        pid = int(failed.exception.output.strip())
        try:
            status = subprocess.run(["ps", "-p", str(pid), "-o", "stat="], capture_output=True, text=True, timeout=2)
            self.assertTrue(status.returncode or not status.stdout.strip() or status.stdout.strip().startswith("Z"), status.stdout)
        finally:
            try:
                os.kill(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass

    def test_success_requires_install_launch_two_live_process_checks_and_image(self):
        self.app()
        device = smoke.choose_iphone(inventory(), "18.5")
        def commands(arguments, **kwargs):
            if arguments[:3] == ["xcrun", "simctl", "launch"]:
                return completed(arguments, smoke.BUNDLE + ": 456\n")
            if arguments[0] == "ps":
                return completed(arguments, "S /simulated/PureStudio.app/PureStudio\n")
            if arguments[0] == "sips":
                Path(arguments[-1]).write_bytes(b"synthetic-image-for-control-flow-test")
            return completed(arguments)
        output = io.StringIO()
        with patch.object(smoke, "run", side_effect=commands) as run, patch.object(smoke.time, "sleep"), contextlib.redirect_stdout(output):
            smoke.launch(device)
        commands = [call.args[0] for call in run.call_args_list]
        self.assertEqual(commands[0][2], "install")
        self.assertEqual(commands[1][2], "launch")
        self.assertEqual(sum(command[0] == "ps" for command in commands), 2)
        self.assertTrue(any("screenshot" in command for command in commands))
        result = json.loads(next(line.split("PURE_UI_RESULT:", 1)[1] for line in output.getvalue().splitlines() if line.startswith("PURE_UI_RESULT:")))
        self.assertTrue(result["installed"] and result["process_alive"])
        self.assertFalse(result["authenticated_workflow_tested"])

    def test_exited_or_wrong_process_fails_acceptance(self):
        for process_status in ("", "Z /simulated/PureStudio", "S /simulated/DifferentApp"):
            with self.subTest(status=process_status), patch.object(smoke, "run", return_value=completed(["ps"], process_status)):
                with self.assertRaises(RuntimeError):
                    smoke.confirm_running(456, "PureStudio")


if __name__ == "__main__":
    unittest.main(verbosity=2)
