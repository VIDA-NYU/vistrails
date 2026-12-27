/**
 * @module ChartModules
 * Charts as modules. Each gives the rows that someone selected in it, as in VisFlow. They are a parameter, so another selection
 * is another computation, and gets a version. An axis is only visual, and gets none.
 */
import { defineModule } from '@vistrails/dataflow';
import { SCALES } from './colors.mjs';
import { columnsOf, keep, numbersOf, recall, relate, REMEMBERED, subset, valuesOf } from './subset.mjs';

/** A chart that people can select in. It computes the selection, and the app draws it. `out` has everything that came in, so
 * that what is selected can be combined with it. */
function defineChart({ name, parameters = {}, ...about }) {
  const visual = Object.entries(parameters).map(([parameter, info]) => [parameter, { ...info, isVisual: true }]);
  return defineModule({
    ...about,
    name,
    version: 2,
    category: 'Charts',
    inputs: { in: subset },
    outputs: { selection: subset, out: subset },
    defaults: REMEMBERED.defaults,
    parameters: { ...Object.fromEntries(visual), ...REMEMBERED.parametersFor('selected') },
    run({ in: from }, remembered) {
      const selected = new Set(recall(from.table, remembered));
      const selection = keep(from, (row) => selected.has(row));
      return {
        outputs: { selection, out: from },
        relations: [relate('in', from, 'selection', selection), relate('in', from, 'out', from)],
      };
    },
  });
}

const axis = { options: numbersOf('in') };
const anyColumn = { options: columnsOf('in') };
/** The whole table is the default, so that charts of different rows can be compared, and nothing jumps in the player. */
const range = { label: 'axes for', options: ['whole table', 'rows shown'], default: 'whole table' };

export const scatterplot = defineChart({
  name: 'visflow.scatterplot',
  title: 'Scatterplot',
  description: 'Drag over points to select them. With Shift, they are added.',
  icon: 'M4 4v16h16M9 15v.01M12 10v.01M16 12v.01M17 7v.01M8 11v.01',
  tags: 'points xy',
  parameters: { x: axis, y: axis, range },
});

export const histogram = defineChart({
  name: 'visflow.histogram',
  title: 'Histogram',
  description: 'Drag over bars to select their rows. With Shift, they are added.',
  icon: 'M4 20h16M6 20v-6h3v6M11 20V5h3v15M16 20v-9h3v9',
  tags: 'bars distribution',
  parameters: { column: axis, bins: { kind: 'number', min: 4, max: 40, step: 1 }, range },
});

export const parallel = defineChart({
  name: 'visflow.parallel',
  title: 'Parallel coordinates',
  description: 'Drag along an axis to select the lines that go through there. With Shift, they are added.',
  icon: 'M5 4v16M12 4v16M19 4v16M5 8l7 8 7-10M5 16l7-9 7 9',
  tags: 'lines multivariate axes',
  parameters: { range },
});

export const list = defineChart({
  name: 'visflow.table',
  title: 'Table',
  description: 'Click on rows to select them, and again to take them out.',
  icon: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14',
  tags: 'rows data',
});

export const heatmap = defineChart({
  name: 'visflow.heatmap',
  title: 'Heatmap',
  description:
    'Shows each row as a line of colors, from the lowest to the highest value of each column. Drag over rows.',
  icon: 'M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16',
  tags: 'matrix cells multivariate',
  parameters: {
    columns: { isList: true, options: numbersOf('in') },
    sort: { label: 'sort by', ...anyColumn },
    label: anyColumn,
    scale: { options: Object.keys(SCALES), default: 'blue' },
  },
});

export const lines = defineChart({
  name: 'visflow.lines',
  title: 'Line chart',
  description: 'Draws a line for each group. Drag over lines to select all of their rows.',
  icon: 'M4 4v16h16M7 15l4-5 3 3 5-7',
  tags: 'series time trend',
  parameters: {
    x: anyColumn,
    y: axis,
    group: { label: 'a line for each', ...anyColumn },
    range,
    hasPoints: { label: 'Points', default: false },
  },
});

export const map = defineChart({
  name: 'visflow.map',
  title: 'Map',
  description:
    'Shows places by latitude and longitude, on a map that Autark draws. The background is from OpenStreetMap.',
  icon: 'M12 21c5-6 7-8.5 7-11.5a7 7 0 1 0-14 0c0 3 2 5.5 7 11.5zM12 7.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
  tags: 'geo location places autark',
  parameters: {
    latitude: axis,
    longitude: axis,
    isMoving: { label: 'Drag to move, not to select', default: false },
  },
});

/** VisFlow selects lines too. Here they follow from the points, so there is only one selection. */
export const graph = defineModule({
  name: 'visflow.network',
  version: 2,
  title: 'Network',
  description:
    'Draws one table as points, and another as lines between them. Drag over points to select them, and the lines between them.',
  category: 'Charts',
  icon: 'M6 5a2 2 0 1 0 0 4a2 2 0 1 0 0-4M18 8a2 2 0 1 0 0 4a2 2 0 1 0 0-4M9 16a2 2 0 1 0 0 4a2 2 0 1 0 0-4M8 7.5l8 2M7 9l1.5 7M16.5 11.5l-6 5',
  tags: 'graph nodes edges links topology',
  inputs: { nodes: subset, edges: subset },
  outputs: { selection: subset, edges: subset, out: subset, allEdges: subset },
  defaults: { id: '', source: '', target: '', ...REMEMBERED.defaults },
  parameters: {
    id: { label: 'points by', options: columnsOf('nodes') },
    source: { label: 'lines from', options: columnsOf('edges') },
    target: { label: 'lines to', options: columnsOf('edges') },
    label: { options: columnsOf('nodes'), isVisual: true },
    distance: { label: 'length of lines', kind: 'number', min: 10, max: 120, step: 5, default: 50, isVisual: true },
    ...REMEMBERED.parametersFor('selected'),
  },
  run({ nodes, edges }, { id, source, target, ...remembered }) {
    const [ids, from, to] = [valuesOf(nodes, id), valuesOf(edges, source), valuesOf(edges, target)];
    const selected = new Set(recall(nodes.table, remembered));
    const selection = keep(nodes, (row) => selected.has(row));
    const names = new Set(Array.from(selection.rows, (row) => ids[row]));
    const between = keep(edges, (row) => names.has(from[row]) && names.has(to[row]));
    return {
      outputs: { selection, edges: between, out: nodes, allEdges: edges },
      relations: [
        relate('nodes', nodes, 'selection', selection),
        relate('edges', edges, 'edges', between),
        relate('nodes', nodes, 'out', nodes),
        relate('edges', edges, 'allEdges', edges),
      ],
    };
  },
});
