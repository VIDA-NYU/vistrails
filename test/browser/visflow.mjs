// Selects in the charts of the VisFlow examples, goes back to an earlier selection, plays, and runs scripts.
import assert from 'node:assert/strict';

export const path = 'examples/visflow/';

export async function run(page) {
  const address = page.url();
  const chart = (name) => page.locator(`.vt-node[data-module="${name}"] .chart`);
  const message = page.locator('header output');
  const drag = async (name, [left, top], [right, bottom]) => {
    const { x, y, width, height } = await chart(name).boundingBox();
    await page.mouse.move(x + left * width, y + top * height);
    await page.mouse.down();
    await page.mouse.move(x + ((left + right) / 2) * width, y + ((top + bottom) / 2) * height);
    await page.mouse.move(x + right * width, y + bottom * height);
    await page.mouse.up();
  };
  const selected = () => chart('scatterplot').locator('circle.selected').count();
  const red = () => chart('histogram').locator('rect[fill="#d03b3b"]').count();

  await chart('scatterplot').locator('circle').first().waitFor();
  assert.equal(await selected(), 0);
  assert.equal(await red(), 0);

  // A selection goes on to the other charts, and becomes a version.
  await drag('scatterplot', [0.1, 0.1], [0.35, 0.5]);
  await message.filter({ hasText: /^\d+ rows selected$/ }).waitFor();
  const first = await selected();
  assert.ok(first > 10);
  assert.ok((await red()) > 0);

  // The rows of a new table lead back to the cars.
  await chart('table').locator('tbody tr').first().click();
  await message.filter({ hasText: 'which are outlined' }).waitFor();
  const [, sources] = /made from (\d+) rows/.exec(await message.innerText());
  assert.equal(await chart('scatterplot').locator('.traced').count(), Number(sources));

  // Another selection, and back to the first one.
  await drag('scatterplot', [0.6, 0.5], [0.95, 0.85]);
  await page.waitForFunction((old) => document.querySelectorAll('circle.selected').length !== old, first);
  await page.locator('.pv-bar button', { hasText: 'Versions' }).click();
  await page.locator('.pv-node', { hasText: `Scatterplot: ${first} rows` }).click();
  await page.waitForFunction((old) => document.querySelectorAll('circle.selected').length === old, first);

  // The comparison counts the cars behind each chart.
  await page.locator('.pv-panel button', { hasText: 'Compare' }).click();
  await page.locator('.pv-data li').first().waitFor();
  const behind = await page.locator('.pv-data li').allInnerTexts();
  assert.ok(
    behind.some((text) => /rows: the same 406 on both sides/.test(text)),
    'only other rows are marked',
  );
  assert.ok(
    behind.some((text) => /rows: \d+ only on the/.test(text)),
    behind.join('; '),
  );
  // Both versions are next to each other, and what someone drags over is outlined on both sides.
  const beside = page.locator('#comparison');
  await beside.getByText('Histogram', { exact: true }).waitFor();
  assert.equal(await beside.locator('.pv-beside-head').first().innerText(), 'Start');
  const sides = beside.locator('.chart:has(circle)');
  assert.equal(await sides.count(), 2);
  assert.equal(await sides.nth(0).locator('.selected').count(), 0);
  assert.equal(await sides.nth(1).locator('.selected').count(), first);
  const [axes, otherAxes] = await Promise.all([0, 1].map((i) => sides.nth(i).locator('.axes text').allTextContents()));
  assert.deepEqual(axes, otherAxes);
  const { x, y, width, height } = await sides.nth(0).boundingBox();
  await page.mouse.move(x + 0.2 * width, y + 0.3 * height);
  await page.mouse.down();
  await page.mouse.move(x + 0.4 * width, y + 0.6 * height);
  await page.mouse.up();
  const outlined = await sides.nth(1).locator('.traced').count();
  assert.ok(outlined > 10);
  assert.equal(await sides.nth(0).locator('.traced').count(), outlined);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.locator('.pv-comparison button', { hasText: 'Done' }).click();
  assert.ok(await beside.locator('.pv-beside').isHidden());
  assert.equal(await selected(), first, 'the comparison changes nothing');

  // An axis is only visual, so there is no new version, and nothing after the chart changes.
  const count = await page.locator('.pv-node').count();
  await page.locator('.vt-node[data-module="scatterplot"] .vt-box').click({ position: { x: 90, y: 8 }, force: true });
  await page.selectOption('[name="scatterplot.x"]', 'weight');
  await chart('scatterplot').locator('.name', { hasText: 'weight' }).waitFor();
  assert.equal(await selected(), first);
  assert.equal(await page.locator('.pv-node').count(), count);

  // The dashboard has only the charts. A chart that is added later is drawn too.
  await page.click('.pv-bar button:has-text("Versions")');
  // Other points can put another group at the same place. The selected group stays, or nothing is selected.
  const table = chart('table').locator('tbody tr');
  const group = await table.first().locator('td').nth(1).innerText();
  const before = await table.count();
  await table.first().click();
  await message.filter({ hasText: 'which are outlined' }).waitFor();
  await drag('scatterplot', [0.1, 0.1], [0.95, 0.85]);
  await page.waitForFunction((old) => document.querySelectorAll('[data-module="table"] tbody tr').length > old, before);
  assert.deepEqual(await chart('table').locator('tr.selected td:nth-child(2)').allInnerTexts(), [group]);

  await page.click('#dashboard');
  await page.locator('.vt-node[data-module="cars"]').waitFor({ state: 'hidden' });
  assert.ok(await chart('histogram').isVisible());
  await page.click('#dashboard');
  await page.locator('.vt-items button', { hasText: 'Parallel' }).click();
  await page.locator('.vt-inspector label', { hasText: /^in/ }).locator('select').selectOption('origin.out');
  await chart('parallel').locator('polyline').first().waitFor();
  if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT });

  const open = async (example) => {
    await page.goto('about:blank');
    await page.goto(`${address}#${example}`);
  };

  // The player goes through the years, and all of them together are one version.
  await open('countries');
  await chart('lines').locator('polyline').first().waitFor();
  await drag('lines', [0.35, 0.5], [0.5, 0.75]);
  await message.filter({ hasText: /^\d+ rows selected$/ }).waitFor();
  assert.ok((await chart('scatterplot').locator('circle[fill="#d03b3b"]').count()) > 0);
  const player = page.locator('.vt-node[data-module="year"] .control');
  assert.equal(await player.locator('output').innerText(), '1955');
  // The axes stay, so that people can see what moves.
  const axis = () => chart('scatterplot').locator('.axes text').allTextContents();
  const axisBefore = await axis();
  await player.locator('button').click();
  await player.locator('output', { hasText: '1965' }).waitFor();
  await player.locator('button').click();
  await page.locator('.pv-bar', { hasText: 'Versions · 3' }).waitFor();
  assert.deepEqual(await axis(), axisBefore);

  // Columns can be chosen from a list.
  await open('learning');
  await chart('heatmap').locator('.line').first().waitFor();
  await page.locator('.vt-node[data-module="heatmap"] .vt-box').click({ position: { x: 90, y: 8 }, force: true });
  const heads = chart('heatmap').locator('.name');
  await page.locator('.vt-choices input[value="mpg"]').check();
  await page.waitForFunction(() => document.querySelectorAll('[data-module="heatmap"] .name').length === 1);
  await page.locator('.vt-choices input[value="weight"]').check();
  await page.waitForFunction(() => document.querySelectorAll('[data-module="heatmap"] .name').length === 2);
  assert.deepEqual(await heads.allTextContents(), ['mpg', 'weight']);

  // What is selected on the map is red in the network. The west coast has fewer airports than the rest.
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
    }),
  );
  await open('airports');
  await page.locator('.map canvas').waitFor();
  await chart('network').locator('circle').first().waitFor();
  const redPoints = chart('network').locator('circle[fill="#d03b3b"]');
  const deadline = Date.now() + 8000;
  // The map takes a moment after it is on the page.
  while (!(await redPoints.count()) && Date.now() < deadline) {
    await drag('map', [0.3, 0.1], [0.55, 0.9]);
    await page.waitForTimeout(300);
  }
  const west = await redPoints.count();
  assert.ok(west >= 5 && west <= 15, `${west} airports`);

  // Both sources of the airports are named.
  await message.filter({ hasText: /made from \d+ rows of airports and \d+ rows of flights/ }).waitFor();

  // A table shows all rows, if someone scrolls.
  await page.locator('.vt-items button', { hasText: /^Table$/ }).click();
  await page.locator('.vt-inspector label', { hasText: /^in/ }).first().locator('select').selectOption('flights.out');
  const long = page.locator('.vt-node .chart:has(table)');
  await long.locator('p', { hasText: '100 of 5366 rows' }).waitFor();
  await long.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  await long.locator('p', { hasText: '200 of 5366 rows' }).waitFor();
  await long.locator('tbody tr').nth(150).click();
  await message.filter({ hasText: /^1 row selected$/ }).waitFor();
  assert.ok((await long.evaluate((element) => element.scrollTop)) > 500);

  // Code has a pane below the canvas. It runs with Ctrl+Enter, or when someone leaves it, and not for every key.
  await page.locator('.vt-items button', { hasText: 'Script' }).click();
  await page
    .locator('.vt-inspector label', { hasText: /^first/ })
    .first()
    .locator('select')
    .selectOption('flights.out');
  const pane = page.locator('.vt-code-pane');
  const problem = pane.locator('.vt-code-problem');
  assert.ok(await pane.isHidden());
  await page.locator('.vt-inspector button', { hasText: 'Edit code' }).click();
  const code = pane.locator('.cm-content');
  const state = pane.locator('.vt-code-state');
  assert.match(await code.innerText(), /first\.rows\.slice/);
  // What goes in and what comes out is next to it.
  const values = pane.locator('.vt-values section');
  await values.filter({ hasText: '10 rows, of which these are the first 3' }).waitFor();
  assert.match(await values.nth(0).innerText(), /^first\s+5366 rows, .*origin\s+destination/s);
  assert.match(await values.nth(1).innerText(), /^Result/);
  await code.fill('() => 5');
  await state.filter({ hasText: 'Not run yet' }).waitFor();
  assert.ok(await problem.isHidden());
  await page.keyboard.press('ControlOrMeta+Enter');
  await problem.filter({ hasText: 'has to return' }).waitFor();
  assert.equal(await state.innerText(), '');
  assert.match(await values.nth(1).innerText(), /nothing yet/);
  if (process.env.SHOT_CODE) await page.screenshot({ path: process.env.SHOT_CODE });
  await code.fill('({ columns, rows }) => ({ columns, rows: rows.slice(0, 3) })');
  // Selecting something else runs it, and leaves the pane open.
  const boxOf = (name) => page.locator(`.vt-node[data-module="${name}"] .vt-box`);
  await boxOf('table').click({ position: { x: 30, y: 8 }, force: true });
  await page.locator('.vt-inspector h2', { hasText: 'Table' }).waitFor();
  await problem.waitFor({ state: 'hidden' });
  await values.nth(1).filter({ hasText: '3 rows' }).waitFor();
  if (process.env.SHOT_CODE) await page.screenshot({ path: process.env.SHOT_CODE.replace('.png', '2.png') });
  assert.match(await code.innerText(), /slice\(0, 3\)/);
  // Undo in the editor also changes the text, and Backspace in the text does not remove the module.
  await page.locator('.vt-tools button', { hasText: 'Undo' }).click();
  await code.filter({ hasText: '() => 5' }).waitFor();
  await page.locator('.vt-tools button', { hasText: 'Redo' }).click();
  await code.filter({ hasText: 'slice(0, 3)' }).waitFor();
  await code.press('End');
  await code.press('Backspace');
  assert.ok(await boxOf('script').isVisible());
  await code.press('ControlOrMeta+z');
  await pane.getByLabel('Close').click();
  assert.ok(await pane.isHidden());
  await boxOf('script').dblclick({ position: { x: 20, y: 8 }, force: true });
  await code.filter({ hasText: 'slice(0, 3)' }).waitFor();

  // Scripts cannot reach the page or the network, and cannot run forever.
  const run = (code) =>
    page.evaluate(async (code) => {
      const { runInSandbox } = await import('/examples/visflow/sandbox.js');
      return runInSandbox(code, [[1, 2]]).catch(({ message }) => message);
    }, code);
  assert.deepEqual(await run('(input) => input.map((n) => 2 * n)'), [2, 4]);
  assert.deepEqual(await run('() => [typeof document, typeof parent, self.origin]'), [
    'undefined',
    'undefined',
    'null',
  ]);
  assert.match(await run(`() => fetch('${address}').then(() => 'reached')`), /fetch/i);
  assert.match(await run('() => { while (true); }'), /did not end within/);
}
