"""Runs the Node.js host test for the dashboard's browser simulation (test_sim_engine.js)."""
import pathlib
import shutil
import subprocess
import unittest

HERE = pathlib.Path(__file__).resolve().parent


class SimEngineTest(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "node missing")
    def test_sim_engine_js(self):
        r = subprocess.run(["node", str(HERE / "test_sim_engine.js")], capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("checks passed", r.stdout)


if __name__ == "__main__":
    unittest.main()
