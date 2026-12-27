/**
 * @module Drawing
 * What all charts here share: elements, scales, axes, and what each chart remembers for selections.
 */
export const WIDTH = 320;
export const HEIGHT = 230;
export const MARGIN = { left: 40, right: 12, top: 34, bottom: 32 };
export const PLAIN_COLOR = '#667380';
const TICKS = 5;
/** What was last drawn in each element: the table, its marks with their rows, and how to select. Rows are positions. */
export const drawn = new WeakMap();

export const format = (value) =>
  typeof value === 'number'
    ? value.toLocaleString('en', { maximumFractionDigits: 2, useGrouping: value >= 10000 })
    : (value ?? '–');

export function svg(tag, attributes = {}, ...children) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

export function html(tag, properties = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

export const textAt = (x, y, text, className = '') => svg('text', { x, y, class: className }, text);

export function limitsOf(values) {
  const known = values.filter((value) => value !== null);
  const [low, high] = known.length ? [Math.min(...known), Math.max(...known)] : [0, 1];
  return low === high ? [low - 1, high + 1] : [low, high];
}

/** The ends of an axis: of the whole table, unless someone wants only the rows shown. */
export function rangeOf({ table, rows }, name, range) {
  const values = table.columns[name];
  return limitsOf(range === 'rows shown' ? Array.from(rows, (row) => values[row]) : values);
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

export function scale([low, high], [start, end]) {
  return (value) => start + ((value - low) / (high - low)) * (end - start);
}

/** Both ends of the plot, from left to right and from bottom to top. */
export const ACROSS = [MARGIN.left, WIDTH - MARGIN.right];
export const UP = [HEIGHT - MARGIN.bottom, MARGIN.top];

export function axes(xLimits, x, yLimits, y, xLabel, yLabel) {
  const group = svg('g', { class: 'axes' });
  for (const tick of ticksIn(yLimits)) {
    group.append(svg('line', { x1: ACROSS[0], x2: ACROSS[1], y1: y(tick), y2: y(tick) }));
    group.append(textAt(ACROSS[0] - 5, y(tick) + 3, format(tick), 'end'));
  }
  for (const tick of ticksIn(xLimits)) group.append(textAt(x(tick), UP[0] + 13, format(tick), 'middle'));
  group.append(textAt(ACROSS[1], HEIGHT - 5, xLabel, 'end name'), textAt(6, 13, yLabel, 'name'));
  return group;
}

export function legendOf({ legend }) {
  const entries = legend.map(({ label, color }) => {
    const swatch = html('i');
    swatch.style.background = color;
    return html('span', { title: label }, swatch, label);
  });
  return html('div', { className: 'legend' }, ...entries);
}

/** Show a drawing, and remember what is in it. */
export function show(element, subset, selection, marks, rowsIn, ...content) {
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
export const numbersIn = ({ table: { names, columns } }) =>
  names.filter((name) => columns[name].every((value) => value === null || typeof value === 'number'));

export const isInside = (low, value, high) => value >= low && value <= high;
export const createPlot = (...children) => svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}` }, ...children);

/** What a row looks like, with what nobody set left to the chart. */
export function lookOf({ colors, looks = {} }, i, standard = {}) {
  const given = Object.entries(looks).flatMap(([name, list]) => (list[i] === null ? [] : [[name, list[i]]]));
  return { color: colors[i] || PLAIN_COLOR, ...standard, ...Object.fromEntries(given) };
}

/** Give a mark its look, on top of the style sheet. */
export function style(node, { width, opacity, border }) {
  if (width !== undefined) node.style.strokeWidth = width;
  if (opacity !== undefined) node.style.opacity = opacity;
  if (border !== undefined) node.style.stroke = border;
  return node;
}

/** A point of a chart. */
export function createDot(subset, i, x, y, isSelected, title) {
  const look = lookOf(subset, i, { size: 8 });
  const dot = svg('circle', { cx: x, cy: y, r: look.size / 2, fill: look.color });
  if (isSelected) dot.classList.add('selected');
  // The outline says that it is selected.
  style(dot, isSelected ? { opacity: look.opacity } : look);
  dot.append(svg('title', {}, title));
  return dot;
}

/** Selected marks are on top, and small ones above large ones. */
export const inFront = (marks, subset) => {
  const { size } = subset.looks ?? {};
  const places = new Map(Array.from(subset.rows, (row, i) => [row, i]));
  const sizeOf = ({ rows: [row] }) => size?.[places.get(row)] ?? 0;
  const isSelected = ({ node }) => Number(node.matches('.selected'));
  return marks.toSorted((a, b) => isSelected(a) - isSelected(b) || sizeOf(b) - sizeOf(a)).map(({ node }) => node);
};
