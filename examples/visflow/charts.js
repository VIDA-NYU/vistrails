/**
 * @module Charts
 * The scatterplot, the histogram, parallel coordinates and the table. They know nothing about the pipeline.
 */
import { bin, group, max, scaleLinear, scalePoint, stack } from 'd3';
import {
  ACROSS,
  drawAxes,
  drawDots,
  drawn,
  drawPolylines,
  drawTexts,
  finish,
  format,
  html,
  isInside,
  layerOf,
  legendOf,
  lookOf,
  MARGIN,
  numbersIn,
  PLAIN_COLOR,
  plotIn,
  rangeOf,
  rowsOfDots,
  show,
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
  { beside } = {},
) {
  const { columns, names } = subset.table;
  if (!columns[xName] || !columns[yName]) throw Error('Choose two columns with numbers');
  const x = scaleLinear(rangeOf(subset, xName, range, beside?.in), ACROSS);
  const y = scaleLinear(rangeOf(subset, yName, range, beside?.in), UP);
  const selected = new Set(selection);
  const dots = Array.from(subset.rows, (row, i) => {
    const [across, up] = [columns[xName][row], columns[yName][row]];
    if (across === null || up === null) return undefined;
    const title = [columns[names[0]][row], `${xName} ${format(across)}`, `${yName} ${format(up)}`].join('\n');
    return { row, i, x: x(across), y: y(up), isSelected: selected.has(row), title };
  });
  const plot = plotIn(element);
  drawAxes(plot, x, y, xName, yName);
  const marks = drawDots(layerOf(plot, 'dots'), subset, dots.filter(Boolean));
  show(element, subset, selection, marks, rowsOfDots(marks), plot.node(), legendOf(subset));
}

export function drawHistogram(
  element,
  { in: subset },
  { rows: selection = [], column = numbersIn(subset)[0], bins: count = 12, range: shown },
  { beside } = {},
) {
  const values = subset.table.columns[column];
  if (!values) throw Error('Choose a column with numbers');
  const [low, high] = rangeOf(subset, column, shown, beside?.in);
  const edges = Array.from({ length: count - 1 }, (_, i) => low + ((i + 1) * (high - low)) / count);
  const colorOf = (i) => subset.colors[i] || PLAIN_COLOR;
  const binsOf = ({ table, rows }) =>
    bin()
      .domain([low, high])
      .thresholds(edges)
      .value((i) => table.columns[column]?.[rows[i]])([...rows.keys()]);
  const bins = binsOf(subset);
  // A bar has a segment for each color.
  const byColor = bins.map((places) => group(places, colorOf));
  const colors = [...new Set(subset.colors.map((color) => color || PLAIN_COLOR))].sort();
  const segments = stack()
    .keys(colors)
    .value((bar, color) => bar.get(color)?.length ?? 0)(byColor);
  const highest = max([...bins, ...(beside ? binsOf(beside.in) : [])], ({ length }) => length) || 1;
  const x = scaleLinear([low, high], ACROSS);
  const y = scaleLinear([0, highest], UP);
  const selected = new Set(selection);
  const marks = segments.flatMap((segment) =>
    segment.flatMap(([from, to], i) => {
      const rows = byColor[i].get(segment.key)?.map((place) => subset.rows[place]);
      if (!rows) return [];
      const { x0, x1 } = bins[i];
      const title = `${column} ${format(x0)} to ${format(x1)}\n${rows.length} rows`;
      const box = { left: x(x0) + 1, right: x(x1) - 1, top: y(to), bottom: y(from) };
      return [
        {
          ...box,
          rows,
          title,
          isSelected: rows.every((row) => selected.has(row)),
          key: `${i} ${segment.key}`,
          color: segment.key,
        },
      ];
    }),
  );
  const plot = plotIn(element);
  drawAxes(plot, x, y, column, 'rows');
  layerOf(plot, 'bars')
    .selectAll('rect')
    .data(marks, ({ key }) => key)
    .join('rect')
    .attr('x', ({ left }) => left)
    .attr('y', ({ top }) => top)
    .attr('width', ({ left, right }) => right - left)
    .attr('height', ({ top, bottom }) => Math.max(1, bottom - top - 1))
    .attr('fill', ({ color }) => color)
    .call(finish);
  const rowsIn = ({ left, right, top, bottom }) =>
    marks
      .filter((bar) => bar.left <= right && bar.right >= left && bar.top <= bottom && bar.bottom >= top)
      .flatMap(({ rows }) => rows);
  show(element, subset, selection, marks, rowsIn, plot.node(), legendOf(subset));
}

export function drawParallel(element, { in: subset }, { rows: selection = [], range }, { beside } = {}) {
  const { columns, names } = subset.table;
  const numeric = numbersIn(subset);
  if (numeric.length < 2) throw Error('This needs two columns with numbers');
  const across = scalePoint(numeric, [MARGIN.left - 8, WIDTH - MARGIN.right - 14]);
  const axes = numeric.map((name) => {
    const limits = rangeOf(subset, name, range, beside?.in);
    return { name, limits, x: across(name), y: scaleLinear(limits, UP) };
  });
  const selected = new Set(selection);
  const marks = Array.from(subset.rows, (row, i) => {
    const known = axes.filter(({ name }) => columns[name][row] !== null);
    const points = known.map(({ name, x, y }) => [x, y(columns[name][row])]);
    const title = columns[names[0]][row];
    return { rows: [row], points, title, isSelected: selected.has(row), look: lookOf(subset, i) };
  });
  const plot = plotIn(element);
  layerOf(plot, 'lines')
    .classed('some', selected.size > 0)
    .call(drawPolylines, () => marks)
    .selectChildren()
    .call(finish);
  const frame = layerOf(plot, 'axes').classed('strong', true);
  frame
    .selectAll('line')
    .data(axes)
    .join('line')
    .attr('transform', ({ x }) => `translate(${x})`)
    .attr('y1', UP[0])
    .attr('y2', UP[1]);
  const texts = axes.flatMap(({ name, limits, x }, i) => [
    { text: format(limits[1]), x, y: UP[1] - 5, class: 'middle' },
    { text: format(limits[0]), x, y: UP[0] + 11, class: 'middle' },
    // Long names would run into each other.
    { text: name, x, y: UP[0] + (i % 2 ? 28 : 20), class: 'middle name' },
  ]);
  drawTexts(frame, texts);
  const rowsIn = ({ left, right, top, bottom }) => {
    const middle = (left + right) / 2;
    const [axis] = axes.toSorted((a, b) => Math.abs(a.x - middle) - Math.abs(b.x - middle));
    return [...subset.rows].filter((row) => {
      const value = columns[axis.name][row];
      return value !== null && isInside(top, axis.y(value), bottom);
    });
  };
  show(element, subset, selection, marks, rowsIn, plot.node(), legendOf(subset));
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
