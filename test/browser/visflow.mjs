// Selects in the charts of the VisFlow example, and goes back to an earlier selection.
import assert from 'node:assert/strict';

export const path = 'examples/visflow/';

export async function run(page) {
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

  // An axis is only visual, so there is no new version, and nothing after the chart changes.
  const count = await page.locator('.pv-node').count();
  await page.locator('.vt-node[data-module="scatterplot"] .vt-box').click({ position: { x: 90, y: 8 }, force: true });
  await page.selectOption('[name="scatterplot.x"]', 'weight');
  await chart('scatterplot').locator('.name', { hasText: 'weight' }).waitFor();
  assert.equal(await selected(), first);
  assert.equal(await page.locator('.pv-node').count(), count);

  // The dashboard has only the charts. A chart that is added later is drawn too.
  await page.click('.pv-bar button:has-text("Versions")');
  await page.click('#dashboard');
  await page.locator('.vt-node[data-module="cars"]').waitFor({ state: 'hidden' });
  assert.ok(await chart('histogram').isVisible());
  await page.click('#dashboard');
  await page.locator('.vt-items button', { hasText: 'Parallel' }).click();
  await page.locator('.vt-inspector label', { hasText: /^in/ }).locator('select').selectOption('origin.out');
  await chart('parallel').locator('polyline').first().waitFor();
  if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT });
}
