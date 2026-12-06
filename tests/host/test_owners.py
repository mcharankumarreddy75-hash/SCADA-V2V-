"""Runs the Node.js host test for the owner accounts / Family SOS module (test_owners.js)."""
import pathlib
import shutil
import subprocess
import unittest

HERE = pathlib.Path(__file__).resolve().parent
NODE_MODULES = HERE.parent.parent / "scada" / "node-red" / "node_modules"


class OwnersModuleTest(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node") and NODE_MODULES.is_dir(), "node or scada/node-red/node_modules missing")
    def test_owners_js(self):
        r = subprocess.run(["node", str(HERE / "test_owners.js")], capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("checks passed", r.stdout)


if __name__ == "__main__":
    unittest.main()
