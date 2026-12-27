/**
 * @module Selecting
 * Lets people select rows in the charts of a page, and outlines rows in all of them.
 */
import { drawn, HEIGHT, WIDTH } from './drawing.js';

/** A shorter drag is a click. */
const MIN_DRAG = 3;

/** Outline the marks with certain rows, or none.
 * @param rowsOf - Rows by the ID of their table. */
export function markRows(elements, rowsOf = new Map()) {
  for (const element of elements) {
    const chart = drawn.get(element);
    if (!chart) continue;
    const wanted = new Set(rowsOf.get(chart.subset.table.id));
    chart.trace?.(wanted);
    for (const { node, rows } of chart.marks)
      node?.classList.toggle(
        'traced',
        rows.some((row) => wanted.has(row)),
      );
  }
}

/** The chart under the pointer, or under a connection, because the editor draws those on top. */
function chartUnder({ target, clientX, clientY }) {
  const below = target.closest('.vt-lines') ? document.elementsFromPoint(clientX, clientY) : [target];
  return below.find((element) => !element.closest('.vt-lines'))?.closest('.chart');
}

/** Let people select in all charts on a page.
 * @param selecting - Called while they drag, with the element and the rows.
 * @param selected - Called when they are done. */
export function followSelections(root, selecting, selected) {
  root.addEventListener(
    'pointerdown',
    (event) => {
      const element = chartUnder(event);
      const chart = drawn.get(element);
      if (event.button !== 0 || !chart || chart.isMoving) return;
      const before = event.shiftKey ? [...chart.selected] : [];
      const choose = (rows) =>
        selecting(
          element,
          [...new Set([...before, ...rows])].sort((a, b) => a - b),
        );
      if (!chart.rowsIn) return;
      // Otherwise, the editor would move the canvas.
      event.stopPropagation();
      event.preventDefault();
      const brush = element.querySelector('.brush');
      const area = element.getBoundingClientRect();
      const placeOf = ({ clientX, clientY }) => ({
        x: ((clientX - area.left) / area.width) * WIDTH,
        y: ((clientY - area.top) / area.height) * HEIGHT,
      });
      const start = placeOf(event);
      const controller = new AbortController();
      const { signal } = controller;
      const move = (now) => {
        const { x, y } = placeOf(now);
        const [left, right] = [start.x, x].sort((a, b) => a - b);
        const [top, bottom] = [start.y, y].sort((a, b) => a - b);
        if (brush.hidden && Math.hypot(right - left, bottom - top) < MIN_DRAG) return;
        brush.hidden = false;
        const percent = (value, whole) => `${(100 * value) / whole}%`;
        brush.style.inset = `${percent(top, HEIGHT)} ${percent(WIDTH - right, WIDTH)} ${percent(HEIGHT - bottom, HEIGHT)} ${percent(left, WIDTH)}`;
        choose(chart.rowsIn({ left, right, top, bottom }));
      };
      const end = () => {
        controller.abort();
        // A click where nothing is dragged selects nothing.
        if (brush.hidden) choose([]);
        brush.hidden = true;
        selected(element);
      };
      element.setPointerCapture(event.pointerId);
      element.addEventListener('pointermove', move, { signal });
      element.addEventListener('pointerup', end, { signal });
      element.addEventListener('pointercancel', end, { signal });
    },
    { capture: true },
  );
  root.addEventListener('click', ({ target }) => {
    const element = target.closest('.chart');
    const line = target.closest('tbody tr');
    const chart = drawn.get(element);
    if (!line || !chart) return;
    const { rows } = chart.marks.find(({ node }) => node === line);
    const now = new Set(chart.selected);
    for (const row of rows) if (!now.delete(row)) now.add(row);
    selecting(
      element,
      [...now].sort((a, b) => a - b),
    );
    selected(element);
  });
}
