/**
 * @module MoreCharts
 * The heatmap, the line chart and the network.
 */
import {
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  scaleBand,
  scaleLinear,
  scalePoint,
  select,
} from 'd3';
import { colorsAlong, SCALES, shareIn } from './colors.mjs';
import {
  ACROSS,
  drawAxes,
  drawDots,
  drawPolylines,
  drawTexts,
  finish,
  format,
  HEIGHT,
  isInside,
  layerOf,
  legendOf,
  limitsOf,
  lookOf,
  MARGIN,
  numbersIn,
  plotIn,
  rangeOf,
  rowsOfDots,
  show,
  style,
  UP,
  WIDTH,
} from './drawing.js';
import { compare, distinct } from './subset.mjs';

/** Smaller lines have no room for text. */
const MIN_LABEL = 9;
const MAX_COLUMNS = 6;
const LABEL_WIDTH = 90;
/** More names than this would cover each other. */
const MAX_NAMES = 6;

export function drawHeatmap(
  element,
  { in: subset },
  { rows: selection = [], columns, sort, label, scale: scaleName },
  { beside } = {},
) {
  const { table, colors } = subset;
  const names = columns?.length ? columns : numbersIn(subset).slice(0, MAX_COLUMNS);
  if (!names.length || names.some((name) => !table.columns[name])) throw Error('Choose columns with numbers');
  const order = [...subset.rows.keys()];
  const sorted = table.columns[sort];
  if (sorted) order.sort((a, b) => compare(sorted[subset.rows[a]], sorted[subset.rows[b]]));
  const y = scaleBand(order, [MARGIN.top - 4, HEIGHT - 6]);
  const height = y.bandwidth();
  const hasLabels = height >= MIN_LABEL;
  // The colors of the rows are at the left, because the cells have others.
  const left = hasLabels ? LABEL_WIDTH : 18;
  const x = scaleBand(names, [left, WIDTH - MARGIN.right]);
  const width = x.bandwidth();
  const sides = beside ? [subset, beside.in] : [subset];
  const shares = names.map((name) =>
    shareIn(sides.flatMap(({ table, rows }) => Array.from(rows, (row) => table.columns[name]?.[row]))),
  );
  const colorAt = colorsAlong(SCALES[scaleName] ?? SCALES.blue);
  const selected = new Set(selection);
  const labels = table.columns[label] ?? table.columns[table.names[0]];
  // Without the overlap, thin lines would show the background.
  const thickness = hasLabels ? height - 1 : height + 0.3;
  const marks = order.map((i) => {
    const row = subset.rows[i];
    const top = y(i);
    const isSelected = selected.has(row);
    const values = names.map((name) => table.columns[name][row]);
    const boxes = values.map((value, at) => {
      const fill = value === null ? 'none' : colorAt(shares[at](value));
      return { x: x(names[at]), width: width - 1, height: thickness, fill };
    });
    if (!hasLabels && colors[i]) boxes.push({ x: left - 10, width: 7, height: thickness, fill: colors[i] });
    if (isSelected)
      boxes.push({ x: left - (hasLabels ? 4 : 14), width: 3, height: Math.max(height, 1), class: 'marker' });
    const text = String(labels[row] ?? '').slice(0, 16);
    const name = { text, x: left - 5, y: top + height / 2 + 3, class: 'end row', color: colors[i] };
    const title = [labels[row], ...names.map((name, at) => `${name} ${format(values[at])}`)].join('\n');
    return { rows: [row], top, bottom: top + height, isSelected, title, boxes, texts: hasLabels ? [name] : [] };
  });
  const plot = plotIn(element);
  const lines = layerOf(plot, 'cells')
    .classed('some', selected.size > 0)
    .selectAll('g')
    .data(marks, ({ rows }) => rows[0])
    .join('g')
    .attr('class', 'line');
  lines
    .selectChildren('rect')
    .data(({ boxes, top }) => boxes.map((box) => ({ ...box, y: top })))
    .join('rect')
    .attr('class', (box) => box.class ?? null)
    .attr('x', ({ x }) => x)
    .attr('y', ({ y }) => y)
    .attr('width', ({ width }) => width)
    .attr('height', ({ height }) => height)
    .attr('fill', ({ fill }) => fill ?? null);
  drawTexts(lines, ({ texts }) => texts);
  lines.call(finish);
  const most = Math.floor(width / 6.5);
  const heads = names.map((name) => ({ text: name.slice(0, most), x: x(name) + width / 2, y: MARGIN.top - 9 }));
  drawTexts(
    plot,
    heads.map((head) => ({ ...head, class: 'middle name' })),
  );
  const rowsIn = ({ top, bottom }) =>
    marks.filter((mark) => mark.top <= bottom && mark.bottom >= top).flatMap(({ rows }) => rows);
  // The colors of the rows are in the legend of the charts before it. Here, it would cover the names.
  show(element, subset, selection, marks, rowsIn, plot.node());
}

/** Whether a line from one point to another goes through a box. */
function isCrossing([x1, y1], [x2, y2], { left, right, top, bottom }) {
  let [start, end] = [0, 1];
  for (const [from, change, low, high] of [
    [x1, x2 - x1, left, right],
    [y1, y2 - y1, top, bottom],
  ]) {
    if (change === 0) {
      if (!isInside(low, from, high)) return false;
      continue;
    }
    const [near, far] = [(low - from) / change, (high - from) / change].sort((a, b) => a - b);
    start = Math.max(start, near);
    end = Math.min(end, far);
  }
  return start <= end;
}

export function drawLines(
  element,
  { in: subset },
  { rows: selection = [], x: xName, y: yName = numbersIn(subset)[0], group, range, hasPoints },
  { beside } = {},
) {
  const { columns } = subset.table;
  if (!columns[xName] || !columns[yName]) throw Error('Choose a column for each axis');
  const rows = [...subset.rows];
  const sides = beside ? [subset, beside.in] : [subset];
  const known = distinct(
    sides
      .flatMap(({ table, rows }) => Array.from(rows, (row) => table.columns[xName]?.[row]))
      .filter((value) => value != null),
  );
  const hasNumbers = columns[xName].every((value) => value === null || typeof value === 'number');
  const names = columns[group];
  const isNamed = names && new Set(rows.map((row) => names[row])).size <= MAX_NAMES;
  const width = isNamed ? [ACROSS[0], ACROSS[1] - 50] : ACROSS;
  // Text, such as names of months, is in a row with equal distances.
  const x = hasNumbers ? scaleLinear(rangeOf(subset, xName, range, beside?.in), width) : scalePoint(known, width);
  const y = scaleLinear(rangeOf(subset, yName, range, beside?.in), UP);
  const selected = new Set(selection);
  const places = [...rows.keys()].filter((i) => columns[xName][rows[i]] !== null && columns[yName][rows[i]] !== null);
  const marks = [...Map.groupBy(places, (i) => names?.[rows[i]] ?? '')].map(([name, members]) => {
    const ordered = members.toSorted((a, b) => x(columns[xName][rows[a]]) - x(columns[xName][rows[b]]));
    const points = ordered.map((i) => [x(columns[xName][rows[i]]), y(columns[yName][rows[i]])]);
    const own = ordered.map((i) => rows[i]);
    const [endX, endY] = points.at(-1);
    return {
      rows: own,
      points,
      title: name,
      isSelected: own.every((row) => selected.has(row)),
      look: { ...lookOf(subset, ordered[0]), border: undefined },
      dots: hasPoints
        ? ordered.map((i, at) => ({ row: rows[i], i, x: points[at][0], y: points[at][1], title: name }))
        : [],
      texts: isNamed ? [{ text: String(name).slice(0, 10), x: endX + 4, y: endY + 3 }] : [],
    };
  });
  const plot = plotIn(element);
  const step = Math.ceil(known.length / 6);
  drawAxes(plot, x, y, xName, yName, hasNumbers ? undefined : known.filter((_, i) => i % step === 0));
  layerOf(plot, 'lines')
    .classed('some', selected.size > 0)
    .selectChildren('g')
    .data(marks, ({ title }) => title)
    .join('g')
    .call(drawPolylines, (mark) => [mark])
    .each(function ({ dots }) {
      drawDots(select(this), subset, dots);
    })
    .call(drawTexts, ({ texts }) => texts)
    .call(finish);
  const isIn = (box, { points }) =>
    points.length === 1
      ? isCrossing(points[0], points[0], box)
      : points.slice(1).some((point, i) => isCrossing(points[i], point, box));
  const rowsIn = (box) => marks.filter((mark) => isIn(box, mark)).flatMap(({ rows }) => rows);
  show(element, subset, selection, marks, rowsIn, plot.node(), legendOf(subset));
}

const ROUNDS = 300;
/** The last arrangement of each network, because a selection does not move anything. */
const arranged = new WeakMap();

/** Points push each other away, and lines pull. The same network always looks the same. */
function arrange(count, links, distance) {
  const points = Array.from({ length: count }, () => ({}));
  const pulls = links.map(([source, target]) => ({ source, target }));
  forceSimulation(points)
    .force('links', forceLink(pulls).distance(distance))
    .force('away', forceManyBody().strength(-4 * distance))
    .force('x', forceX().strength(0.05))
    .force('y', forceY().strength(0.14))
    .stop()
    .tick(ROUNDS);
  return points;
}

export function drawNetwork(
  element,
  { nodes, edges },
  { rows: selection = [], id, source, target, label = id, distance = 50 },
) {
  const { columns } = nodes.table;
  const rows = [...nodes.rows];
  const byName = new Map(rows.map((row, i) => [columns[id][row], i]));
  const ends = Array.from(edges.rows, (row) =>
    [source, target].map((name) => byName.get(edges.table.columns[name][row])),
  );
  // A line needs both of its points.
  const links = [...ends.keys()].filter((i) => ends[i].every((end) => end !== undefined) && ends[i][0] !== ends[i][1]);
  const key = JSON.stringify([rows.map((row) => columns[id][row]), links.map((i) => ends[i]), distance]);
  let known = arranged.get(element);
  if (known?.key !== key) {
    const points = arrange(
      rows.length,
      links.map((i) => ends[i]),
      distance,
    );
    known = { key, points };
    arranged.set(element, known);
  }
  // One scale for both directions, so that the picture is not stretched. Few points stay together.
  const [xLimits, yLimits] = ['x', 'y'].map((way) => limitsOf(known.points.map((point) => point[way])));
  const zoom = Math.min((WIDTH - 50) / (xLimits[1] - xLimits[0]), (HEIGHT - 60) / (yLimits[1] - yLimits[0]), 2);
  const middle = (limits) => (limits[0] + limits[1]) / 2;
  const points = known.points.map(({ x, y }) => [
    WIDTH / 2 + (x - middle(xLimits)) * zoom,
    HEIGHT / 2 + 6 + (y - middle(yLimits)) * zoom,
  ]);
  const selected = new Set(selection);
  const plot = plotIn(element);
  layerOf(plot, 'links')
    .classed('some', selected.size > 0)
    .selectAll('line')
    .data(links.map((i) => ({ ends: ends[i], look: { ...lookOf(edges, i), border: undefined } })))
    .join('line')
    .attr('x1', ({ ends }) => points[ends[0]][0])
    .attr('y1', ({ ends }) => points[ends[0]][1])
    .attr('x2', ({ ends }) => points[ends[1]][0])
    .attr('y2', ({ ends }) => points[ends[1]][1])
    .attr('stroke', ({ look }) => look.color)
    .classed('selected', ({ ends }) => ends.every((end) => selected.has(rows[end])))
    .call(style, ({ look }) => look);
  const dots = rows.map((row, i) => {
    const title = columns[label]?.[row] ?? columns[id][row];
    return { row, i, x: points[i][0], y: points[i][1], isSelected: selected.has(row), title };
  });
  const marks = drawDots(layerOf(plot, 'dots'), nodes, dots);
  const texts = marks.map(({ row, x, y, look }) => {
    const text = String(columns[label]?.[row] ?? '').slice(0, 12);
    return { text, x: x + look.size / 2 + 1, y: y + 3, class: 'point' };
  });
  drawTexts(layerOf(plot, 'names'), texts);
  show(element, nodes, selection, marks, rowsOfDots(marks), plot.node(), legendOf(nodes));
}
