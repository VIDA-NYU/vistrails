/**
 * @module Drawing
 * What all charts here share: elements, axes, points, and what each chart remembers for selections. D3 draws them.
 */
import { axisBottom, axisLeft, create, extent, select } from 'd3';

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

export function html(tag, properties = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

export function limitsOf(values) {
  const [low = 0, high = 1] = extent(values);
  return low === high ? [low - 1, high + 1] : [low, high];
}

/** The ends of an axis: of the whole table, unless someone wants only the rows shown.
 * @param beside - The subset on the other side of a comparison, if there is one. It gets the same axis. */
export function rangeOf(subset, name, range, beside) {
  const valuesIn = ({ table, rows }) => {
    const values = table.columns[name] ?? [];
    return range === 'rows shown' ? Array.from(rows, (row) => values[row]) : values;
  };
  const values = [subset, beside].flatMap((side) => (side ? valuesIn(side) : []));
  return limitsOf(values.filter((value) => typeof value === 'number'));
}

/** Both ends of the plot, from left to right and from bottom to top. */
export const ACROSS = [MARGIN.left, WIDTH - MARGIN.right];
export const UP = [HEIGHT - MARGIN.bottom, MARGIN.top];

/** The drawing in an element. It stays, so that D3 only changes what is different. */
export const plotIn = (element) =>
  select(element.querySelector('.drawing > svg') ?? create('svg:svg').attr('viewBox', `0 0 ${WIDTH} ${HEIGHT}`).node());

/** A group of a drawing, which is made the first time. */
export const layerOf = (plot, name) => plot.selectAll(`g.${name}`).data([name]).join('g').attr('class', name);

/** @param xTicks - Which values to name. By default, D3 chooses. */
export function drawAxes(plot, x, y, xLabel, yLabel, xTicks) {
  const nameOf = (value) => String(format(value)).slice(0, 10);
  const left = axisLeft(y)
    .tickSize(ACROSS[0] - ACROSS[1])
    .tickPadding(5);
  const bottom = axisBottom(x)
    .tickSize(0)
    .tickPadding(5)
    .tickValues(xTicks ?? null);
  const group = layerOf(plot, 'axes');
  group
    .selectAll('g.axis')
    .data([
      { axis: left, place: [ACROSS[0], 0] },
      { axis: bottom, place: [0, UP[0]] },
    ])
    .join('g')
    .attr('class', 'axis')
    .attr('transform', ({ place }) => `translate(${place})`)
    .each(function ({ axis }) {
      select(this).call(axis.ticks(TICKS).tickFormat(nameOf));
    });
  drawTexts(group, [
    { text: xLabel, x: ACROSS[1], y: HEIGHT - 5, class: 'end name' },
    { text: yLabel, x: 6, y: 13, class: 'name' },
  ]);
}

/** @param texts - A list, or a function that makes one for each mark. */
export const drawTexts = (parent, texts) =>
  parent
    .selectChildren('text')
    .data(texts)
    .join('text')
    .attr('class', (text) => text.class)
    .attr('x', ({ x }) => x)
    .attr('y', ({ y }) => y)
    .style('fill', ({ color }) => color || null)
    .text(({ text }) => text);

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

/** What a row looks like, with what nobody set left to the chart. */
export function lookOf({ colors, looks = {} }, i, standard = {}) {
  const given = Object.entries(looks).flatMap(([name, list]) => (list[i] === null ? [] : [[name, list[i]]]));
  return { color: colors[i] || PLAIN_COLOR, ...standard, ...Object.fromEntries(given) };
}

/** Give marks their look, on top of the style sheet. */
export const style = (marks, lookFor) =>
  marks
    .style('stroke-width', (mark) => lookFor(mark).width ?? null)
    .style('opacity', (mark) => lookFor(mark).opacity ?? null)
    .style('stroke', (mark) => lookFor(mark).border ?? null);

/** What all marks need: their node, whether they are selected, and what the pointer shows over them. */
export const finish = (marks) =>
  marks
    .each(function (mark) {
      mark.node = this;
    })
    .classed('selected', ({ isSelected }) => isSelected)
    .classed('traced', false)
    .selectChildren('title')
    .data(({ title }) => [title])
    .join('title')
    .text(String);

/** @param lines - A function that makes the lines for each parent, with their `points` and `look`. */
export const drawPolylines = (parent, lines) =>
  parent
    .selectChildren('polyline')
    .data(lines)
    .join('polyline')
    .attr('points', ({ points }) => points.join(' '))
    .attr('stroke', ({ look }) => look.color)
    .classed('selected', ({ isSelected }) => isSelected)
    .call(style, ({ look }) => look);

/** Draw points. Selected ones are on top, and small ones above large ones.
 * @param dots - Each has the `row` and its place `i` in the subset, `x`, `y`, `title`, and whether it `isSelected`.
 * @returns The same as marks. */
export function drawDots(parent, subset, dots) {
  const marks = dots.map((dot) => ({ ...dot, rows: [dot.row], look: lookOf(subset, dot.i, { size: 8 }) }));
  marks.sort((a, b) => a.isSelected - b.isSelected || b.look.size - a.look.size);
  parent
    .selectAll('circle')
    .data(marks, ({ row }) => row)
    .join('circle')
    .attr('cx', ({ x }) => x)
    .attr('cy', ({ y }) => y)
    .attr('r', ({ look }) => look.size / 2)
    .attr('fill', ({ look }) => look.color)
    // The outline says that it is selected.
    .call(style, ({ isSelected, look }) => (isSelected ? { opacity: look.opacity } : look))
    .call(finish);
  return marks;
}

/** The rows of the points in a box. */
export const rowsOfDots =
  (marks) =>
  ({ left, right, top, bottom }) =>
    marks.filter(({ x, y }) => isInside(left, x, right) && isInside(top, y, bottom)).map(({ row }) => row);
