/**
 * @module Charts
 * Draws subsets, and finds out which rows someone selects. This knows nothing about the pipeline.
 */
export const WIDTH = 320;
export const HEIGHT = 230;
const MARGIN = { left: 40, right: 12, top: 34, bottom: 32 };
const PLAIN_COLOR = '#667380';
const TICKS = 5;
const MAX_ROWS = 100;
/** A shorter drag is a click. */
const MIN_DRAG = 3;

/** What was last drawn in each element: the table, its marks with their rows, and how to select. */
const drawn = new WeakMap();

const format = (value) =>
  typeof value === 'number'
    ? value.toLocaleString('en', { maximumFractionDigits: 2, useGrouping: value >= 10000 })
    : (value ?? '–');

function svg(tag, attributes = {}, ...children) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

function html(tag, properties = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

const textAt = (x, y, text, className = '') => svg('text', { x, y, class: className }, text);

function limitsOf(values) {
  const known = values.filter((value) => value !== null);
  const [low, high] = known.length ? [Math.min(...known), Math.max(...known)] : [0, 1];
  return low === high ? [low - 1, high + 1] : [low, high];
}

function ticksIn([low, high]) {
  const rough = (high - low) / TICKS;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((factor) => factor * power).find((size) => size >= rough);
  const first = Math.ceil(low / step);
  return Array.from({ length: Math.floor(high / step) - first + 1 }, (_, i) =>
    Number(((first + i) * step).toPrecision(12)),
  );
}

function scale([low, high], [start, end]) {
  return (value) => start + ((value - low) / (high - low)) * (end - start);
}

/** Both ends of the plot, from left to right and from bottom to top. */
const ACROSS = [MARGIN.left, WIDTH - MARGIN.right];
const UP = [HEIGHT - MARGIN.bottom, MARGIN.top];

function axes(xLimits, x, yLimits, y, xLabel, yLabel) {
  const group = svg('g', { class: 'axes' });
  for (const tick of ticksIn(yLimits)) {
    group.append(svg('line', { x1: ACROSS[0], x2: ACROSS[1], y1: y(tick), y2: y(tick) }));
    group.append(textAt(ACROSS[0] - 5, y(tick) + 3, format(tick), 'end'));
  }
  for (const tick of ticksIn(xLimits)) group.append(textAt(x(tick), UP[0] + 13, format(tick), 'middle'));
  group.append(textAt(ACROSS[1], HEIGHT - 5, xLabel, 'end name'), textAt(6, 13, yLabel, 'name'));
  return group;
}

function legendOf({ legend }) {
  const entries = legend.map(({ label, color }) => {
    const swatch = html('i');
    swatch.style.background = color;
    return html('span', {}, swatch, label);
  });
  return html('div', { className: 'legend' }, ...entries);
}

/** Show a drawing, and remember what is in it. */
function show(element, subset, selection, marks, rowsIn, ...content) {
  const isFirst = !drawn.has(element);
  drawn.set(element, { subset, selected: new Set(selection), marks, rowsIn });
  if (isFirst)
    element.replaceChildren(html('div', { className: 'drawing' }), html('div', { className: 'brush', hidden: true }));
  element.classList.add('chart');
  // The brush stays, because someone can be dragging it.
  if (!element.children.length)
    element.append(html('div', { className: 'drawing' }), html('div', { className: 'brush', hidden: true }));
  element.firstChild.replaceChildren(...content);
}

/** The columns with numbers. */
const numbersIn = ({ table: { names, columns } }) =>
  names.filter((name) => columns[name].every((value) => value === null || typeof value === 'number'));

const isInside = (low, value, high) => value >= low && value <= high;
const createPlot = (...children) => svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}` }, ...children);

export function drawScatterplot(
  element,
  { in: subset },
  { rows: selection = [], x: xName = numbersIn(subset)[0], y: yName = numbersIn(subset)[1] },
) {
  const { columns, names } = subset.table;
  if (!columns[xName] || !columns[yName]) throw Error('Choose two columns with numbers');
  const valuesOf = (name) => Array.from(subset.rows, (row) => columns[name][row]);
  const [xLimits, yLimits] = [xName, yName].map((name) => limitsOf(valuesOf(name)));
  const [x, y] = [scale(xLimits, ACROSS), scale(yLimits, UP)];
  const selected = new Set(selection);
  const marks = [...subset.rows].flatMap((row, i) => {
    const [left, top] = [columns[xName][row], columns[yName][row]];
    if (left === null || top === null) return [];
    const dot = svg('circle', { cx: x(left), cy: y(top), r: 4, fill: subset.colors[i] || PLAIN_COLOR });
    dot.classList.toggle('selected', selected.has(row));
    const text = [columns[names[0]][row], `${xName} ${format(left)}`, `${yName} ${format(top)}`].join('\n');
    dot.append(svg('title', {}, text));
    return [{ node: dot, rows: [row], x: x(left), y: y(top) }];
  });
  const rowsIn = ({ left, right, top, bottom }) =>
    marks.filter((mark) => isInside(left, mark.x, right) && isInside(top, mark.y, bottom)).flatMap(({ rows }) => rows);
  const dots = marks.map(({ node }) => node);
  const plot = createPlot(
    axes(xLimits, x, yLimits, y, xName, yName),
    ...dots.filter((dot) => !dot.matches('.selected')),
    ...dots.filter((dot) => dot.matches('.selected')),
  );
  show(element, subset, selection, marks, rowsIn, plot, legendOf(subset));
}

export function drawHistogram(
  element,
  { in: subset },
  { rows: selection = [], column = numbersIn(subset)[0], bins: count = 12 },
) {
  const values = subset.table.columns[column];
  if (!values) throw Error('Choose a column with numbers');
  const limits = limitsOf(Array.from(subset.rows, (row) => values[row]));
  const width = (limits[1] - limits[0]) / count;
  const selected = new Set(selection);
  // A bar has a segment for each color.
  const bins = Array.from({ length: count }, () => new Map());
  subset.rows.forEach((row, i) => {
    if (values[row] === null) return;
    const bin = bins[Math.min(count - 1, Math.floor((values[row] - limits[0]) / width))];
    const color = subset.colors[i] || PLAIN_COLOR;
    bin.set(color, [...(bin.get(color) ?? []), row]);
  });
  const highest = Math.max(1, ...bins.map((bin) => [...bin.values()].flat().length));
  const [x, y] = [scale(limits, ACROSS), scale([0, highest], UP)];
  const order = [...new Set(subset.colors)].map((color) => color || PLAIN_COLOR).sort();
  const marks = bins.flatMap((bin, i) => {
    let below = 0;
    const [left, right] = [x(limits[0] + i * width) + 1, x(limits[0] + (i + 1) * width) - 1];
    return order.flatMap((color) => {
      const rows = bin.get(color);
      if (!rows) return [];
      const [top, bottom] = [y(below + rows.length), y(below)];
      below += rows.length;
      const bar = svg('rect', {
        x: left,
        y: top,
        width: right - left,
        height: Math.max(1, bottom - top - 1),
        fill: color,
      });
      bar.classList.toggle(
        'selected',
        rows.every((row) => selected.has(row)),
      );
      const range = [i, i + 1].map((edge) => format(limits[0] + edge * width)).join(' to ');
      bar.append(svg('title', {}, `${column} ${range}\n${rows.length} rows`));
      return [{ node: bar, rows, left, right, top, bottom }];
    });
  });
  const rowsIn = (box) =>
    marks
      .filter(
        (mark) => mark.left <= box.right && mark.right >= box.left && mark.top <= box.bottom && mark.bottom >= box.top,
      )
      .flatMap(({ rows }) => rows);
  const plot = createPlot(axes(limits, x, [0, highest], y, column, 'rows'), ...marks.map(({ node }) => node));
  show(element, subset, selection, marks, rowsIn, plot, legendOf(subset));
}

export function drawParallel(element, { in: subset }, { rows: selection = [] }) {
  const { columns, names } = subset.table;
  const numeric = numbersIn(subset);
  if (numeric.length < 2) throw Error('This needs two columns with numbers');
  const across = scale([0, numeric.length - 1], [MARGIN.left - 8, WIDTH - MARGIN.right - 14]);
  const axesOf = numeric.map((name, i) => {
    const limits = limitsOf(Array.from(subset.rows, (row) => columns[name][row]));
    return { name, limits, x: across(i), y: scale(limits, UP) };
  });
  const selected = new Set(selection);
  const marks = Array.from(subset.rows, (row, i) => {
    const known = axesOf.filter(({ name }) => columns[name][row] !== null);
    const points = known.map(({ name, x, y }) => `${x},${y(columns[name][row])}`).join(' ');
    const line = svg('polyline', { points, stroke: subset.colors[i] || PLAIN_COLOR });
    line.classList.toggle('selected', selected.has(row));
    line.append(svg('title', {}, String(columns[names[0]][row])));
    return { node: line, rows: [row] };
  });
  const lines = svg('g', { class: selected.size ? 'lines some' : 'lines' }, ...marks.map(({ node }) => node));
  const labels = axesOf.flatMap(({ name, limits, x }, i) => [
    svg('line', { x1: x, x2: x, y1: UP[0], y2: UP[1] }),
    textAt(x, UP[1] - 5, format(limits[1]), 'middle'),
    textAt(x, UP[0] + 11, format(limits[0]), 'middle'),
    // Long names would run into each other.
    textAt(x, UP[0] + (i % 2 ? 28 : 20), name, 'middle name'),
  ]);
  const rowsIn = ({ left, right, top, bottom }) => {
    const middle = (left + right) / 2;
    const [axis] = [...axesOf].sort((a, b) => Math.abs(a.x - middle) - Math.abs(b.x - middle));
    return [...subset.rows].filter((row) => {
      const value = columns[axis.name][row];
      return value !== null && isInside(top, axis.y(value), bottom);
    });
  };
  show(
    element,
    subset,
    selection,
    marks,
    rowsIn,
    createPlot(lines, svg('g', { class: 'axes strong' }, ...labels)),
    legendOf(subset),
  );
}

export function drawTable(element, { in: subset }, { rows: selection = [] }) {
  const { columns, names } = subset.table;
  const selected = new Set(selection);
  const marks = [...subset.rows.slice(0, MAX_ROWS)].map((row, i) => {
    const swatch = html('i');
    swatch.style.background = subset.colors[i] || 'transparent';
    const line = html(
      'tr',
      {},
      html('td', {}, swatch),
      ...names.map((name) => html('td', {}, format(columns[name][row]))),
    );
    line.classList.toggle('selected', selected.has(row));
    return { node: line, rows: [row] };
  });
  const head = html('tr', {}, html('th'), ...names.map((name) => html('th', {}, name)));
  const table = html('table', {}, html('thead', {}, head), html('tbody', {}, ...marks.map(({ node }) => node)));
  const { length } = subset.rows;
  const note = length > MAX_ROWS ? `The first ${MAX_ROWS} of ${length} rows` : `${length} rows`;
  show(element, subset, selection, marks, undefined, table, html('p', {}, note));
}

/** Outline the marks with certain rows of a table, or none.
 * @param table - Its ID. */
export function markRows(elements, table, rows) {
  const wanted = new Set(rows);
  for (const element of elements) {
    const { subset, marks } = drawn.get(element) ?? { marks: [] };
    for (const mark of marks)
      mark.node.classList.toggle('traced', subset.table.id === table && mark.rows.some((row) => wanted.has(row)));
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
      if (event.button !== 0 || !chart) return;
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
