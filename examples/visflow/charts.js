/**
 * @module Charts
 * The scatterplot, the histogram, parallel coordinates and the table. They know nothing about the pipeline.
 */
import {
  ACROSS,
  axes,
  createDot,
  createPlot,
  drawn,
  format,
  html,
  inFront,
  isInside,
  legendOf,
  lookOf,
  MARGIN,
  numbersIn,
  PLAIN_COLOR,
  rangeOf,
  scale,
  show,
  style,
  svg,
  textAt,
  UP,
  WIDTH,
} from './drawing.js';

/** A table gets more rows when someone scrolls. */
const PAGE = 100;
const NEAR_END = 200;
/** What each table shows. */
const shownIn = new WeakMap();

export function drawScatterplot(
  element,
  { in: subset },
  { rows: selection = [], x: xName = numbersIn(subset)[0], y: yName = numbersIn(subset)[1], range },
) {
  const { columns, names } = subset.table;
  if (!columns[xName] || !columns[yName]) throw Error('Choose two columns with numbers');
  const [xLimits, yLimits] = [xName, yName].map((name) => rangeOf(subset, name, range));
  const [x, y] = [scale(xLimits, ACROSS), scale(yLimits, UP)];
  const selected = new Set(selection);
  const marks = [...subset.rows].flatMap((row, i) => {
    const [left, top] = [columns[xName][row], columns[yName][row]];
    if (left === null || top === null) return [];
    const text = [columns[names[0]][row], `${xName} ${format(left)}`, `${yName} ${format(top)}`].join('\n');
    const dot = createDot(subset, i, x(left), y(top), selected.has(row), text);
    return [{ node: dot, rows: [row], x: x(left), y: y(top) }];
  });
  const rowsIn = ({ left, right, top, bottom }) =>
    marks.filter((mark) => isInside(left, mark.x, right) && isInside(top, mark.y, bottom)).flatMap(({ rows }) => rows);
  const plot = createPlot(axes(xLimits, x, yLimits, y, xName, yName), ...inFront(marks, subset));
  show(element, subset, selection, marks, rowsIn, plot, legendOf(subset));
}

export function drawHistogram(
  element,
  { in: subset },
  { rows: selection = [], column = numbersIn(subset)[0], bins: count = 12, range: shown },
) {
  const values = subset.table.columns[column];
  if (!values) throw Error('Choose a column with numbers');
  const limits = rangeOf(subset, column, shown);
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

export function drawParallel(element, { in: subset }, { rows: selection = [], range }) {
  const { columns, names } = subset.table;
  const numeric = numbersIn(subset);
  if (numeric.length < 2) throw Error('This needs two columns with numbers');
  const across = scale([0, numeric.length - 1], [MARGIN.left - 8, WIDTH - MARGIN.right - 14]);
  const axesOf = numeric.map((name, i) => {
    const limits = rangeOf(subset, name, range);
    return { name, limits, x: across(i), y: scale(limits, UP) };
  });
  const selected = new Set(selection);
  const marks = Array.from(subset.rows, (row, i) => {
    const known = axesOf.filter(({ name }) => columns[name][row] !== null);
    const points = known.map(({ name, x, y }) => `${x},${y(columns[name][row])}`).join(' ');
    const line = svg('polyline', { points, stroke: subset.colors[i] || PLAIN_COLOR });
    line.classList.toggle('selected', selected.has(row));
    style(line, lookOf(subset, i));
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
  const { table, rows, colors } = subset;
  const { columns, names } = table;
  const selected = new Set(selection);
  const before = shownIn.get(element);
  // A selection does not move what someone looks at.
  const isSame = before?.id === table.id && before.length === rows.length;
  const state = { id: table.id, length: rows.length, count: 0 };
  shownIn.set(element, state);
  let traced = new Set();
  const marks = [];
  const body = html('tbody');
  const note = html('p');
  const addUntil = (count) => {
    for (; state.count < Math.min(count, rows.length); state.count++) {
      const row = rows[state.count];
      const swatch = html('i');
      swatch.style.background = colors[state.count] || 'transparent';
      const cells = names.map((name) => html('td', {}, format(columns[name][row])));
      const line = html('tr', {}, html('td', {}, swatch), ...cells);
      line.classList.toggle('selected', selected.has(row));
      line.classList.toggle('traced', traced.has(row));
      marks.push({ node: line, rows: [row] });
      body.append(line);
    }
    const { length } = rows;
    note.textContent = state.count < length ? `${state.count} of ${length} rows. Scroll for more` : `${length} rows`;
  };
  addUntil(isSame ? before.count : PAGE);
  const head = html('tr', {}, html('th'), ...names.map((name) => html('th', {}, name)));
  const { scrollTop } = element;
  show(element, subset, selection, marks, undefined, html('table', {}, html('thead', {}, head), body), note);
  element.scrollTop = isSame ? scrollTop : 0;
  // Rows that come later get their outline too.
  drawn.get(element).trace = (found) => (traced = found);
  element.onscroll = () => {
    const { scrollTop: top, clientHeight, scrollHeight } = element;
    if (state.count < rows.length && top + clientHeight > scrollHeight - NEAR_END) addUntil(state.count + PAGE);
  };
}
