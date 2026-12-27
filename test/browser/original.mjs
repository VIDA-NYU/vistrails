// Opens a file of the original VisTrails and runs it, with a shell that only pretends to.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

export const path = 'examples/original/';

const GCD = fileURLToPath(new URL('../../python/engine/tests/files/gcd.vt', import.meta.url));

export async function run(page) {
  const button = (name) => page.locator('header').getByRole('button', { name, exact: true });
  const says = (text) => page.locator('header output').filter({ hasText: text }).waitFor();
  const node = (name) => page.locator(`.vt-node[data-module="${name}"]`);
  const send = (...events) => page.evaluate((all) => all.forEach((event) => window.vistrailsReceive(event)), events);

  // In a browser, the file only opens.
  await page.locator('#file').setInputFiles(GCD);
  await says('Opened gcd.vt');
  await node('While 25').waitFor();
  assert.ok(await button('Run').isDisabled());

  await page.evaluate(() => {
    window.calls = [];
    const api = { run: async (file, version) => void window.calls.push([atob(file).slice(0, 2), version]) };
    api.stop = async () => window.vistrailsReceive({ event: 'end', ok: false, error: 'Stopped' });
    window.pywebview = { api };
    window.dispatchEvent(new Event('pywebviewready'));
  });
  // Nothing runs if the user does not trust the file. After that, there is no other question.
  const questions = [];
  page.on('dialog', (dialog) => {
    questions.push(dialog.message());
    return questions.length === 1 ? dialog.dismiss() : dialog.accept();
  });
  await button('Run').click();
  assert.deepEqual(await page.evaluate(() => window.calls), []);
  await button('Run').click();
  await page.waitForFunction(() => window.calls.length);
  assert.match(questions[1], /Python code/);
  assert.deepEqual(await page.evaluate(() => window.calls), [['PK', 134]]);

  const time = 1_700_000_000;
  await send({ event: 'module', module: 25, status: 'running', time, progress: 0.4 });
  await page.locator('.vt-running', { hasText: '40%' }).waitFor();
  await send(
    { event: 'module', module: 25, status: 'done', time: time + 2 },
    { event: 'module', module: 24, status: 'reused', time: time + 2 },
    { event: 'text', text: '3\n' },
    { event: 'cell', module: 26, url: 'data:text/html,<p>Cell</p>' },
    { event: 'module', module: 26, status: 'failed', time: time + 2, error: 'Trace\nNo output' },
    { event: 'end', ok: false },
  );
  await says('1 of 3 modules failed');
  await page.locator('.vt-failed[data-module="StandardOutput 26"]', { hasText: 'No output' }).waitFor();
  assert.equal(await page.locator('.vt-done').count(), 2);
  assert.equal(await page.locator('#results pre').last().innerText(), '3\n');
  assert.equal(await page.locator('#results iframe').getAttribute('sandbox'), '');

  // The log has the run.
  await page.locator('.pv-panel, #versions').getByRole('button', { name: 'Versions' }).click();
  await page.getByRole('button', { name: 'Log', exact: true }).click();
  await page.locator('.pv-runs .pv-failed', { hasText: 'StandardOutput: Trace' }).waitFor();

  await button('Run').click();
  await button('Stop').click();
  await says('It could not run. Stopped');
  assert.equal(questions.length, 2);
}
