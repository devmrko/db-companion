import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdir, mkdtemp, readdir, readFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {startFixtureDiagnostics} from '../../../scripts/scenario/fixture-diagnostics.mjs';

test('fixture diagnostics are opt-in and only retain failures', async () => {
  await mkdir('.run', {recursive: true});
  const directory = await mkdtemp('.run/fixture-diagnostics-test-');
  try {
    const page = new EventEmitter();
    const traceCalls = [];
    page.context = () => ({
      tracing: {
        async start(options) { traceCalls.push(options); },
        async stop(options) { traceCalls.push(options); },
      },
    });
    page.locator = selector => ({first: () => ({async isVisible() {return selector === '#panel';}})});
    const options = {
      name: 'synthetic', origin: 'https://fixture.invalid', selectors: {panel: '#panel', choices: '#choices'},
    };
    assert.equal(await startFixtureDiagnostics(page, options), null);
    assert.deepEqual(traceCalls, []);

    const passed = await startFixtureDiagnostics(page, {...options, directory});
    await passed.finish(false);
    assert.deepEqual(await readdir(directory), []);
    assert.equal(traceCalls.at(-1), undefined);

    const failed = await startFixtureDiagnostics(page, {...options, directory});
    failed.stage('recheck sources');
    page.emit('console', {type: () => 'error', text: () => 'ignored message'});
    page.emit('pageerror', new Error('ignored stack'));
    const request = {url: () => 'https://fixture.invalid/source?private=value', method: () => 'GET'};
    page.emit('response', {status: () => 403, request: () => request});
    page.emit('requestfailed', {url: () => 'https://outside.invalid/ignored', method: () => 'GET'});
    await failed.finish(true);
    const [report] = await readdir(directory);
    assert.deepEqual(JSON.parse(await readFile(join(directory, report, 'summary.json'), 'utf8')), {
      fixture: 'synthetic', stage: 'recheck sources', ui: {panel: true, choices: false},
      consoleCounts: {error: 1}, pageErrors: 1,
      requestFailures: [{method: 'GET', path: '/source', status: 403}],
    });
    assert.deepEqual(traceCalls.at(-1), {path: join(directory, report, 'trace.zip')});
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});
