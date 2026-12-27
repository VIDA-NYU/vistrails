/**
 * @module MoreCharts
 * The heatmap, the line chart and the network.
 */
import { scaleLinear, scalePoint, select } from 'd3';
import { colorAt, SCALES, shareIn } from './colors.mjs';
import {
  ACROSS,
  createPlot,
  drawAxes,
  drawDots,
  format,
  HEIGHT,
  isInside,
  legendOf,
  limitsOf,
  lookOf,
  MARGIN,
  numbersIn,
  rangeOf,
  rowsOfDots,
  show,
  style,
  svg,
  textAt,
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

export function drawHeatmap(element, { in: subset }, { rows: selection = [], columns, sort, label, scale: scaleName }) {
  const { table, colors } = subset;
  const names = columns?.length ? columns : numbersIn(subset).slice(0, MAX_COLUMNS);
  if (!names.length || names.some((name) => !table.columns[name])) throw Error('Choose columns with numbers');
  const order = [...subset.rows.keys()];
  const sorted = table.columns[sort];
  if (sorted) order.sort((a, b) => compare(sorted[subset.rows[a]], sorted[subset.rows[b]]));
  const top = MARGIN.top - 4;
  const height = (HEIGHT - top - 6) / Math.max(1, order.length);
  const hasLabels = height >= MIN_LABEL;
  // The colors of the rows are at the left, because the cells have others.
  const left = hasLabels ? LABEL_WIDTH : 18;
  const width = (WIDTH - MARGIN.right - left) / names.length;
  const shares = names.map((name) => shareIn(Array.from(subset.rows, (row) => table.columns[name][row])));
  const selected = new Set(selection);
  const labels = table.columns[label] ?? table.columns[table.names[0]];
  const marks = order.map((i, place) => {
    const row = subset.rows[i];
    const y = top + place * height;
    const line = svg('g', { class: 'line' });
    const values = names.map((name) => table.columns[name][row]);
    values.forEach((value, column) => {
      const x = left + column * width;
      const fill = value === null ? 'none' : colorAt(SCALES[scaleName] ?? SCALES.blue, shares[column](value));
      // Without the overlap, thin lines would show the background.
      line.append(svg('rect', { x, y, width: width - 1, height: hasLabels ? height - 1 : height + 0.3, fill }));
    });
    if (hasLabels) {
      const text = textAt(left - 5, y + height / 2 + 3, String(labels[row] ?? '').slice(0, 16), 'end row');
      if (colors[i]) text.style.fill = colors[i];
      line.append(text);
    } else if (colors[i])
      line.append(svg('rect', { x: left - 10, y, width: 7, height: height + 0.3, fill: colors[i] }));
    if (selected.has(row)) {
      const outline = { x: left - 14, y, width: 3, height: Math.max(height, 1), class: 'marker' };
      line.append(svg('rect', outline));
      line.classList.add('selected');
    }
    line.append(
      svg('title', {}, [labels[row], ...names.map((name, at) => `${name} ${format(values[at])}`)].join('\n')),
    );
    return { node: line, rows: [row], top: y, bottom: y + height };
  });
  const heads = names.map((name, i) =>
    textAt(left + (i + 0.5) * width, top - 5, name.slice(0, Math.floor(width / 6.5)), 'middle name'),
  );
  const rowsIn = ({ top, bottom }) =>
    marks.filter((mark) => mark.top <= bottom && mark.bottom >= top).flatMap(({ rows }) => rows);
  const lines = svg('g', { class: selected.size ? 'cells some' : 'cells' }, ...marks.map(({ node }) => node));
  // The colors of the rows are in the legend of the charts before it. Here, it would cover the names.
  show(element, subset, selection, marks, rowsIn, createPlot(...heads, lines));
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
) {
  const { columns } = subset.table;
  if (!columns[xName] || !columns[yName]) throw Error('Choose a column for each axis');
  const rows = [...subset.rows];
  const known = distinct(rows.map((row) => columns[xName][row]).filter((value) => value !== null));
  const hasNumbers = columns[xName].every((value) => value === null || typeof value === 'number');
  const names = columns[group];
  const isNamed = names && new Set(rows.map((row) => names[row])).size <= MAX_NAMES;
  const width = isNamed ? [ACROSS[0], ACROSS[1] - 50] : ACROSS;
  // Text, such as names of months, is in a row with equal distances.
  const x = hasNumbers ? scaleLinear(rangeOf(subset, xName, range), width) : scalePoint(known, width);
  const y = scaleLinear(rangeOf(subset, yName, range), UP);
  const selected = new Set(selection);
  const places = [...rows.keys()].filter((i) => columns[xName][rows[i]] !== null && columns[yName][rows[i]] !== null);
  const marks = [...Map.groupBy(places, (i) => names?.[rows[i]] ?? '')].map(([name, members]) => {
    const ordered = members.toSorted((a, b) => x(columns[xName][rows[a]]) - x(columns[xName][rows[b]]));
    const points = ordered.map((i) => [x(columns[xName][rows[i]]), y(columns[yName][rows[i]])]);
    const own = ordered.map((i) => rows[i]);
    const isSelected = own.every((row) => selected.has(row));
    const look = lookOf(subset, ordered[0]);
    const line = svg('polyline', { points: points.join(' '), stroke: look.color });
    if (isSelected) line.classList.add('selected');
    const node = svg('g', { class: isSelected ? 'selected' : '' }, style(line, { ...look, border: undefined }));
    if (hasPoints) {
      const dots = ordered.map((i, at) => ({ row: rows[i], i, x: points[at][0], y: points[at][1], title: name }));
      drawDots(
        select(node),
        subset,
        dots.map((dot) => ({ ...dot, isSelected: false })),
      );
    }
    if (isNamed) node.append(textAt(points.at(-1)[0] + 4, points.at(-1)[1] + 3, String(name).slice(0, 10)));
    node.append(svg('title', {}, String(name)));
    return { node, rows: own, points };
  });
  const isIn = (box, { points }) =>
    points.length === 1
      ? isCrossing(points[0], points[0], box)
      : points.slice(1).some((point, i) => isCrossing(points[i], point, box));
  const rowsIn = (box) => marks.filter((mark) => isIn(box, mark)).flatMap(({ rows }) => rows);
  const lines = svg('g', { class: selected.size ? 'lines some' : 'lines' }, ...marks.map(({ node }) => node));
  const plot = select(createPlot());
  const step = Math.ceil(known.length / 6);
  drawAxes(plot, x, y, xName, yName, hasNumbers ? undefined : known.filter((_, i) => i % step === 0));
  plot.append(() => lines);
  show(element, subset, selection, marks, rowsIn, plot.node(), legendOf(subset));
}

const ROUNDS = 220;
/** The last arrangement of each network, because a selection does not move anything. */
const arranged = new WeakMap();

/** Points push each other away, and lines pull. The same network always looks the same. */
function arrange(count, links, distance) {
  const points = Array.from({ length: count }, (_, i) => {
    // A spiral with equal room for each.
    const [angle, far] = [i * 2.4, 12 * Math.sqrt(i + 0.5)];
    return { x: far * Math.cos(angle), y: far * Math.sin(angle) };
  });
  const degrees = Array(count).fill(1);
  for (const [a, b] of links) {
    degrees[a] += 1;
    degrees[b] += 1;
  }
  for (let round = 0; round < ROUNDS; round++) {
    const heat = 1 - round / ROUNDS;
    const moves = points.map(({ x, y }) => ({ x: -x * 0.03, y: -y * 0.03 }));
    points.forEach((a, i) => {
      for (let j = 0; j < i; j++) {
        const b = points[j];
        const [dx, dy] = [a.x - b.x || 0.01, a.y - b.y || 0.01];
        const push = (distance * distance * 0.6) / (dx * dx + dy * dy + 1);
        moves[i].x += dx * push * 0.05;
        moves[i].y += dy * push * 0.05;
        moves[j].x -= dx * push * 0.05;
        moves[j].y -= dy * push * 0.05;
      }
    });
    for (const [a, b] of links) {
      const [dx, dy] = [points[b].x - points[a].x, points[b].y - points[a].y];
      const far = Math.hypot(dx, dy) || 1;
      const pull = ((far - distance) / far / Math.min(degrees[a], degrees[b])) * 0.5;
      moves[a].x += dx * pull;
      moves[a].y += dy * pull;
      moves[b].x -= dx * pull;
      moves[b].y -= dy * pull;
    }
    points.forEach((point, i) => {
      const far = Math.hypot(moves[i].x, moves[i].y) || 1;
      const step = Math.min(far, 20 * heat + 0.5) / far;
      point.x += moves[i].x * step;
      point.y += moves[i].y * step;
    });
  }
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
  const lines = links.map((i) => {
    const [[x1, y1], [x2, y2]] = ends[i].map((end) => points[end]);
    const look = lookOf(edges, i);
    const line = svg('line', { x1, y1, x2, y2, stroke: look.color });
    if (ends[i].every((end) => selected.has(rows[end]))) line.classList.add('selected');
    return style(line, { ...look, border: undefined });
  });
  const dots = svg('g');
  const marks = drawDots(
    select(dots),
    nodes,
    rows.map((row, i) => {
      const title = columns[label]?.[row] ?? columns[id][row];
      return { row, i, x: points[i][0], y: points[i][1], isSelected: selected.has(row), title };
    }),
  );
  const texts = rows.map((row, i) => {
    const { size } = lookOf(nodes, i, { size: 8 });
    return textAt(
      points[i][0] + size / 2 + 1,
      points[i][1] + 3,
      String(columns[label]?.[row] ?? '').slice(0, 12),
      'point',
    );
  });
  const web = svg('g', { class: selected.size ? 'links some' : 'links' }, ...lines);
  show(element, nodes, selection, marks, rowsOfDots(marks), createPlot(web, dots, ...texts), legendOf(nodes));
}
