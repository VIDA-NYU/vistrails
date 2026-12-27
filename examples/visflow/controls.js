/**
 * @module Controls
 * Modules that people use with buttons: the player, and the reservoir.
 */
import { html } from './drawing.js';
import { distinct, recall, remember } from './subset.mjs';

/** What each element shows. */
const shown = new WeakMap();
const parts = (element) => shown.get(element);

export function drawPlayer(element, { in: subset }, { column, at, speed = 2 }) {
  const all = subset.table.columns[column];
  if (!all) throw Error('Choose a column');
  const values = distinct(Array.from(subset.rows, (row) => all[row])).map(String);
  let { button, slider, now } = parts(element) ?? {};
  // They stay, because someone can be dragging the slider.
  if (!button?.isConnected && element.firstChild?.contains?.(button) !== true) {
    button = html('button', { type: 'button', textContent: '▶', title: 'Play' });
    slider = html('input', { type: 'range', min: 0, step: 1 });
    slider.setAttribute('aria-label', 'Value');
    now = html('output');
    element.classList.add('control');
    element.replaceChildren(html('div', {}, button, slider, now));
  }
  const place = Math.max(0, values.indexOf(at));
  slider.max = values.length - 1;
  if (Number(slider.value) !== place) slider.value = place;
  now.textContent = values[place] ?? '';
  shown.set(element, { button, slider, now, values, place, speed });
}

export function drawReservoir(element, { in: subset }, remembered) {
  const rows = [...subset.rows];
  const held = recall(subset.table, remembered);
  const isSame = JSON.stringify(rows) === JSON.stringify(held);
  const button = html('button', { type: 'button', textContent: 'Release', disabled: isSame });
  const text = isSame ? `Holds ${held.length} rows` : `Holds ${held.length} rows, and ${rows.length} are there`;
  element.classList.add('control');
  element.replaceChildren(html('div', {}, button, html('output', {}, text)));
  shown.set(element, { button, held: remember(subset.table, rows) });
}

/** Connect the buttons on a page with an app.
 * @param app - Returns the app that is open.
 * @param nameOf - Finds the module of an element. */
export function followControls(root, app, nameOf) {
  let timer;
  let playing;
  const elementAt = ({ target }) => target.closest?.('.control');
  const setPlace = (element, place) => app().adjust(nameOf(element), { at: parts(element).values[place] });

  const stop = () => {
    if (!playing) return;
    clearInterval(timer);
    parts(playing).button.textContent = '▶';
    playing = undefined;
    // All values that went by are one step.
    void app().commit();
  };
  const play = (element) => {
    const { values, place, speed, button } = parts(element);
    button.textContent = '❚❚';
    playing = element;
    if (place >= values.length - 1) setPlace(element, 0);
    let next = place >= values.length - 1 ? 1 : place + 1;
    timer = setInterval(() => {
      if (!nameOf(element) || next >= parts(element).values.length) return stop();
      setPlace(element, next++);
    }, 1000 / speed);
  };

  root.addEventListener('click', (event) => {
    const element = elementAt(event);
    if (!element || !event.target.closest('button')) return;
    const { held } = parts(element);
    if (held) return void app().change(nameOf(element), held);
    if (playing) stop();
    else play(element);
  });
  root.addEventListener('input', (event) => {
    const element = elementAt(event);
    if (!element) return;
    clearInterval(timer);
    if (playing) parts(playing).button.textContent = '▶';
    playing = undefined;
    setPlace(element, Number(event.target.value));
  });
  root.addEventListener('change', (event) => elementAt(event) && void app().commit());
  // The editor would move the module, or remove it.
  for (const type of ['pointerdown', 'keydown'])
    root.addEventListener(
      type,
      (event) => elementAt(event) && event.target.closest('button, input') && event.stopPropagation(),
      { capture: true },
    );
}
