import {mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

// This collector is for synthetic, network-routed fixtures. A trace can include
// page snapshots and response bodies, so never attach it to an authenticated run.
export async function startFixtureDiagnostics(page, {directory, name, origin, selectors}) {
  if (!directory) return null;

  const tracing = page.context().tracing;
  let stage = 'open target';
  let pageErrors = 0;
  const consoleCounts = {};
  const requestFailures = [];
  const record = (request, status) => {
    const url = new URL(request.url());
    if (url.origin === origin && requestFailures.length < 20) {
      requestFailures.push({method: request.method(), path: url.pathname, status});
    }
  };

  const onPageError = () => pageErrors++;
  const onConsole = message => {
    const type = message.type();
    if (type === 'error' || type === 'warning') consoleCounts[type] = (consoleCounts[type] ?? 0) + 1;
  };
  const onResponse = response => {
    if (response.status() >= 400) record(response.request(), response.status());
  };
  const onRequestFailed = request => record(request, null);
  await tracing.start({screenshots: true, snapshots: true});
  page.on('pageerror', onPageError);
  page.on('console', onConsole);
  page.on('response', onResponse);
  page.on('requestfailed', onRequestFailed);

  return {
    stage(value) { stage = value; },
    async finish(failed) {
      page.off('pageerror', onPageError);
      page.off('console', onConsole);
      page.off('response', onResponse);
      page.off('requestfailed', onRequestFailed);
      if (!failed) {
        await tracing.stop();
        return;
      }
      await mkdir(directory, {recursive: true, mode: 0o700});
      const report = await mkdtemp(join(directory, name + '-'));
      const ui = Object.fromEntries(await Promise.all(Object.entries(selectors).map(async ([key, selector]) => [
        key, await page.locator(selector).first().isVisible().catch(() => null)
      ])));
      const summary = {fixture: name, stage, ui, consoleCounts, pageErrors, requestFailures};
      await writeFile(join(report, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', {mode: 0o600});
      await tracing.stop({path: join(report, 'trace.zip')});
    },
  };
}
