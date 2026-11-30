"""Subprocess is mocked: these tests never launch SQLcl or connect to Oracle."""
import contextlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'scripts' / 'scenario'))
import bootstrap


class BootstrapTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.config = {'username': 'PRACTICE_USER', 'tnsAlias': 'fixture_low', 'walletPath': str(self.root / 'wallet'),
                       'prefix': 'TRY_', 'outputDirectory': str(self.root / 'scenario-results' / 'TRY_')}
        self.file = self.root / 'config.json'
        self.file.write_text(json.dumps(self.config))

    def values(self, file):
        admin = file.name == 'scenario-admin.env'
        return {'USERNAME': 'ADMIN' if admin else 'PRACTICE_USER',
                'PASSWORD': 'Admin-synthetic-only' if admin else "Owner's-synthetic-only",
                'WALLET_PATH': self.config['walletPath'], 'TNS_ALIAS': 'fixture_low'}

    def test_preview_cannot_read_credentials_or_launch_sqlcl(self):
        output = io.StringIO()
        with patch.object(bootstrap, 'private_values') as private, patch.object(bootstrap.subprocess, 'run') as launch, contextlib.redirect_stdout(output):
            self.assertEqual(bootstrap.run(self.file), 0)
            private.assert_not_called()
            launch.assert_not_called()
        self.assertIn('CREATE USER "PRACTICE_USER"', output.getvalue())
        self.assertIn('QUOTA 100M ON DATA', output.getvalue())
        self.assertIn('CREATE SESSION, CREATE TABLE, CREATE SEQUENCE', output.getvalue())

    def test_reserved_targets_and_mismatched_private_identities_fail_before_launch(self):
        for name in ['ADMIN', 'SYS', 'PUBLIC', 'BAD;DROP', 'OTHER.SCHEMA']:
            with self.assertRaises(bootstrap.Refused):
                bootstrap.target({**self.config, 'username': name})
        with patch.object(bootstrap, 'private_values', return_value={**self.values(Path('scenario.env')), 'USERNAME': 'WRONG'}), patch.object(bootstrap.subprocess, 'run') as launch:
            with self.assertRaises(bootstrap.Refused):
                bootstrap.run(self.file, True)
            launch.assert_not_called()

    def test_fixed_admin_stdin_redaction_and_oracle_error_detection(self):
        fake_file = self.root / 'scripts' / 'scenario' / 'bootstrap.py'
        for code, text, expected in [(0, "Admin-synthetic-only Owner's-synthetic-only Owner''s-synthetic-only\n", 0),
                                     (0, 'ORA-20002: Target already exists\n', 1)]:
            output = io.StringIO()
            with patch.object(bootstrap, '__file__', str(fake_file)), patch.object(bootstrap, 'private_values', side_effect=self.values), patch.object(bootstrap.subprocess, 'run', return_value=subprocess.CompletedProcess([], code, text)) as launch, contextlib.redirect_stdout(output):
                self.assertEqual(bootstrap.run(self.file, True), expected)
                self.assertEqual(launch.call_count, 1)
                args, options = launch.call_args
                self.assertEqual(args[0], ['sql', '-S', '-L', '-R', '3', '/nolog'])
                self.assertNotIn('synthetic', ' '.join(args[0]))
                self.assertIn('Target already exists; no changes made', options['input'])
                self.assertNotIn('DROP USER', options['input'])
                self.assertNotIn(' ANY ', options['input'])
            self.assertNotIn('synthetic-only', output.getvalue())
            log = Path(self.config['outputDirectory']) / 'bootstrap-output.log'
            self.assertEqual(log.stat().st_mode & 0o777, 0o600)
            self.assertNotIn('synthetic-only', log.read_text())


if __name__ == '__main__':
    unittest.main()
