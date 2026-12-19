"""The Update button installs the built-in model agent's tools (Sculta + texture canvas) after the update."""
import importlib.util
import io
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1] / "road_texture"
spec = importlib.util.spec_from_file_location("updater_under_test", PROJECT / "app" / "updater.py")
updater = importlib.util.module_from_spec(spec)
spec.loader.exec_module(updater)


class InstallModelTools(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / "program"
        self.bin = Path(self.tmp.name) / "bin"
        self.bin.mkdir()
        self.called = Path(self.tmp.name) / "npm-called.txt"
        self.old_path = os.environ["PATH"]
        os.environ["PATH"] = str(self.bin) + os.pathsep + os.environ["PATH"]
        # a PATH that has no npm at all (Node.js not installed)
        self.empty = Path(self.tmp.name) / "empty"
        self.empty.mkdir()

    def tearDown(self):
        os.environ["PATH"] = self.old_path
        self.tmp.cleanup()

    def tools_folder(self):
        d = self.root / "tools" / "model_agent"
        d.mkdir(parents=True)
        (d / "package.json").write_text("{}")
        return d

    def fake_npm(self, code=0, text="added 4 packages"):
        if os.name == "nt":
            p = self.bin / "npm.cmd"
            p.write_text(f'@echo off\r\necho %CD% %* > "{self.called}"\r\necho {text}\r\nexit /b {code}\r\n')
        else:
            p = self.bin / "npm"
            p.write_text(f'#!/bin/sh\necho "$PWD $@" > "{self.called}"\necho "{text}"\nexit {code}\n')
            p.chmod(p.stat().st_mode | stat.S_IEXEC)

    def run_it(self):
        log = io.StringIO()
        return updater.install_model_tools(self.root, log), log.getvalue()

    def test_a_version_without_model_tools_is_left_alone(self):
        self.root.mkdir()
        self.fake_npm()
        r, log = self.run_it()
        self.assertEqual((r["ok"], bool(r["skipped"])), (True, True))
        self.assertFalse(self.called.exists())

    def test_npm_install_runs_in_the_tools_folder(self):
        folder = self.tools_folder()
        self.fake_npm()
        r, log = self.run_it()
        self.assertEqual(r, {"ok": True, "skipped": None})
        said = self.called.read_text()
        self.assertIn("install --no-audit --no-fund", said)
        self.assertIn(os.path.realpath(folder).replace("\\", "/").lower(), os.path.realpath(said.split(" install")[0].strip()).replace("\\", "/").lower())
        self.assertIn("added 4 packages", log)
        self.assertIn("Model tools: ready.", log)

    def test_without_node_it_says_how_to_get_it_and_the_update_still_counts(self):
        self.tools_folder()
        os.environ["PATH"] = str(self.empty)
        r, log = self.run_it()
        self.assertEqual((r["ok"], r["skipped"]), (False, "npm not found"))
        self.assertIn("nodejs.org", log)
        self.assertIn("Install tools", log)

    def test_a_failed_install_warns_and_never_raises(self):
        self.tools_folder()
        self.fake_npm(code=1, text="npm ERR! network")
        r, log = self.run_it()
        self.assertEqual(r["ok"], False)
        self.assertIn("npm ERR! network", log)
        self.assertIn("The update itself worked", log)


if __name__ == "__main__":
    unittest.main()
