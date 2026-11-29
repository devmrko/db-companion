"""Offline guard and modal-link regression tests; no database or credentials."""
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

from patch_dds_history import patch, search_asset


class ExportGuards(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.source = Path(self.directory.name) / 'source'
        self.source.mkdir()

    def test_invalid_owner_is_rejected_before_copy(self):
        output = self.source.parent / 'out'
        with self.assertRaises(AssertionError):
            patch(self.source, output, 'OWNER; DROP USER X')
        self.assertFalse(output.exists())

    def test_nested_output_is_rejected_before_recursive_copy(self):
        with self.assertRaisesRegex(AssertionError, 'outside source'):
            patch(self.source, self.source / 'nested', 'DEMO_OWNER')
        self.assertEqual(list(self.source.iterdir()), [])

    def test_unrelated_app_is_not_patched(self):
        output = self.source.parent / 'out'
        with self.assertRaisesRegex(AssertionError, 'existing DDS'):
            patch(self.source, output, 'DEMO_OWNER')
        self.assertFalse(output.exists())


class ModalLinks(unittest.TestCase):
    @unittest.skipUnless(shutil.which('node'), 'Node is needed for the JavaScript regression')
    def test_encoded_modal_target_and_friendly_url(self):
        # Minimal synthetic export with the same public extension points.
        javascript = r"""
function normalizeHref(value) { return String(value || '').replace(/&amp;/gi, '&').trim(); }
function decodeValue(value) { try { return decodeURIComponent(value); } catch { return value; } }
function extractConversationId(href) {
    var normalized = normalizeHref(href);
    var queryMatch = normalized.match(/[?&]P1_CONV_ID=([^&#]*)/i);
    return queryMatch ? decodeValue(queryMatch[1]) : '';
}
function nativeLink(node) { return node.querySelector('a[href*="P1_CONV_ID"]'); }
var titleSelector = ".a-SearchResults-item-title, .example";
"""
        export = ('wwv_flow_imp.g_varchar2_table := wwv_flow_imp.empty_varchar2_table;\n'
                  "wwv_flow_imp.g_varchar2_table(1) := '" + javascript.encode().hex() + "';\n")
        result = search_asset(export)
        chunks = re.findall(r"g_varchar2_table\(\d+\) := '([0-9A-F]+)';", result)
        code = bytes.fromhex(''.join(chunks)).decode()
        code += r"""
const assert = require('node:assert/strict');
const target = '/ords/r/demo/app/home?p1_conv_id=demo-123&session=1';
assert.equal(extractConversationId(target), 'demo-123');
assert.equal(extractConversationId('#action$a-dialog-close?target='+encodeURIComponent(target)+'&isModal=true'), 'demo-123');
assert.equal(extractConversationId('/ords/r/demo/app/home'), '');
assert.equal(nativeLink({querySelector:s=>s}), 'a[href]');
assert(titleSelector.includes('.a-ResultsItem-title'));
"""
        subprocess.run(['node', '-'], input=code, text=True, check=True, capture_output=True)
        self.assertEqual(javascript, bytes.fromhex(re.search(r" := '([0-9a-f]+)';", export).group(1)).decode())


if __name__ == '__main__':
    unittest.main()
