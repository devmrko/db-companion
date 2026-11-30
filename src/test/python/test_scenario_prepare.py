"""Private-file fixtures only. No SQLcl, real credentials or database connections."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'scripts' / 'scenario'))
import prepare
from sqlcl import credential_paths, Refused


class PrepareTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home = Path(self.tmp.name)
        self.config = {'version': 1, 'username': 'PRACTICE_USER', 'walletPath': str(self.home / 'wallet'), 'tnsAlias': 'fixture_high'}
        self.file = self.home / 'config.json'
        self.file.write_text(json.dumps(self.config))

    def test_connection_identity_separates_scopes_and_ignores_unrelated_criteria(self):
        with patch.object(Path, 'home', return_value=self.home):
            original = credential_paths(self.config)
            for key, value in [('username', 'OTHER_USER'), ('walletPath', str(self.home / 'other')), ('tnsAlias', 'fixture_low')]:
                self.assertNotEqual(original, credential_paths({**self.config, key: value}))
            self.assertEqual(original, credential_paths({**self.config, 'prefix': 'OTHER_', 'rows': 999}))

    def test_new_password_is_private_and_never_overwrites_or_reads_old_owner(self):
        output = io.StringIO()
        with patch.object(Path, 'home', return_value=self.home), patch.object(prepare, 'private_values') as reader, contextlib.redirect_stdout(output):
            first = prepare.run(self.file, new_account=True)
            owner = Path(first['ownerFile']); contents = owner.read_text()
            second = prepare.run(self.file, new_account=True)
            self.assertEqual(owner.read_text(), contents)
            self.assertFalse(second['ownerCreated'])
            self.assertEqual(owner.stat().st_mode & 0o777, 0o600)
            self.assertEqual(owner.parent.stat().st_mode & 0o777, 0o700)
            password = next(line[9:] for line in contents.splitlines() if line.startswith('PASSWORD='))
            self.assertGreaterEqual(len(password), 24)
            self.assertNotIn(password, output.getvalue())
            reader.assert_not_called()

    def test_reuse_admin_must_match_and_preserves_legacy_inputs(self):
        source = {'USERNAME': 'ADMIN', 'PASSWORD': 'Only-a-synthetic-test-9', 'WALLET_PATH': self.config['walletPath'], 'TNS_ALIAS': self.config['tnsAlias']}
        with patch.object(Path, 'home', return_value=self.home), patch.object(prepare, 'private_values', return_value=source) as reader, contextlib.redirect_stdout(io.StringIO()):
            report = prepare.run(self.file, new_account=True, reuse_admin=True)
            reader.assert_called_once_with(self.home / '.dbcompanion' / 'scenario-admin.env')
            self.assertFalse(report['adminPasswordEntryRequired'])
            self.assertIn('PASSWORD='+source['PASSWORD'], Path(report['adminFile']).read_text())
        with patch.object(Path, 'home', return_value=self.home), patch.object(prepare, 'private_values', return_value={**source, 'TNS_ALIAS': 'wrong'}):
            self.file.write_text(json.dumps({**self.config, 'username': 'NEW_USER'}))
            with self.assertRaises(Refused): prepare.run(self.file, True, True)

    def test_symlink_directory_is_rejected(self):
        with patch.object(Path, 'home', return_value=self.home):
            (self.home / '.dbcompanion').symlink_to(self.home, target_is_directory=True)
            with self.assertRaises(Refused): prepare.run(self.file, True)


if __name__ == '__main__':
    unittest.main()
