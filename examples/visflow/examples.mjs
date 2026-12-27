/**
 * @module VisFlowExamples
 * All modules as a package, and pipelines that show what they are for.
 */
import { createPackage, Pipeline } from '@vistrails/dataflow';
import { graph, heatmap, histogram, lines, list, map, parallel, scatterplot } from './chart-modules.mjs';
import { createScript } from './script.mjs';
import { combine, data, filter, link, look, paint, player, reservoir, sample, values } from './subsets.mjs';
import { aggregate, cluster, join, network, unpivot } from './tables.mjs';

/** @param runCode - Runs the scripts that people write: `(code, input) => output`. */
export function createVisFlow(runCode) {
  const script = createScript(runCode);
  const modules = {
    ...{ data, filter, sample, values, combine, link, player, reservoir, paint, look },
    ...{ aggregate, join, unpivot, cluster, network, script },
    ...{ scatterplot, histogram, parallel, list, lines, heatmap, map, graph },
  };
  return createPackage({
    name: 'visflow',
    title: 'VisFlow',
    description: 'Follows subsets of tables through charts.',
    modules: Object.values(modules),
  });
}

/** Add modules with their places, and connect them. The places leave room, so that no connection crosses a chart.
 * @param modules - By name: the type, its parameters, x and y.
 * @param connections - Such as `cars.out > origin.in`. */
function build(visflow, modules, connections) {
  let pipeline = new Pipeline([visflow]);
  for (const [name, [type, parameters]] of Object.entries(modules)) pipeline = pipeline.add(name, type, parameters);
  for (const connection of connections) pipeline = pipeline.connect(...connection.split(' > '));
  return pipeline.place(new Map(Object.entries(modules).map(([name, [, , x, y]]) => [name, { x, y }])));
}

/** The first steps of the guide of VisFlow: what is selected in the scatterplot is red in the histogram. */
const cars = (visflow, text) =>
  build(
    visflow,
    {
      cars: [data, { text: text.cars }, 340, 0],
      origin: [paint, { by: 'origin' }, 100, 90],
      scatterplot: [scatterplot, { x: 'horsepower', y: 'mpg' }, 0, 200],
      highlight: [paint, {}, 285, 380],
      all: [combine, {}, 390, 490],
      histogram: [histogram, { column: 'weight' }, 240, 610],
      average: [aggregate, { group: 'cylinders', column: 'mpg' }, 640, 380],
      table: [list, {}, 600, 490],
    },
    [
      'cars.out > origin.in',
      'origin.out > scatterplot.in',
      'scatterplot.selection > highlight.in',
      'cars.out > all.first',
      'highlight.out > all.second',
      'all.out > histogram.in',
      'scatterplot.selection > average.in',
      'average.out > table.in',
    ],
  );

/** Countries that are selected in the line chart are red in the scatterplot, also while the years go by. */
const countries = (visflow, text) =>
  build(
    visflow,
    {
      countries: [data, { text: text.countries }, 160, 0],
      region: [paint, { by: 'region' }, 160, 90],
      size: [look, { what: 'size', by: 'population', low: 5, high: 44 }, 190, 180],
      lines: [lines, { x: 'year', y: 'life expectancy', group: 'country' }, 0, 290],
      highlight: [paint, {}, 450, 400],
      all: [combine, {}, 350, 520],
      year: [player, { column: 'year' }, 420, 620],
      scatterplot: [scatterplot, { x: 'children', y: 'life expectancy' }, 660, 760],
    },
    [
      'countries.out > region.in',
      'region.out > size.in',
      'size.out > lines.in',
      'lines.selection > highlight.in',
      'size.out > all.first',
      'highlight.out > all.second',
      'all.out > year.in',
      'year.out > scatterplot.in',
    ],
  );

/** The busiest airports as a network and on a map. What is selected on the map is colored in the network. */
const airports = (visflow, text) =>
  build(
    visflow,
    {
      flights: [data, { text: text.flights }, 560, 0],
      airports: [data, { text: text.airports }, 120, 0],
      'per airport': [aggregate, { group: 'origin', how: 'sum', column: 'flights' }, 300, 90],
      together: [join, { leftColumn: 'airport', rightColumn: 'origin' }, 160, 190],
      busiest: [sample, { which: 'highest', column: 'sum flights', amount: 40, unit: 'rows' }, 160, 290],
      size: [look, { what: 'size', by: 'sum flights', low: 3, high: 15 }, 190, 390],
      map: [map, { latitude: 'latitude', longitude: 'longitude' }, 0, 500],
      highlight: [paint, {}, 450, 600],
      all: [combine, {}, 350, 720],
      routes: [filter, { column: 'flights', how: 'is between', min: 3000 }, 620, 640],
      network: [graph, { id: 'airport', source: 'origin', target: 'destination', label: 'airport' }, 420, 830],
    },
    [
      'flights.out > per airport.in',
      'airports.out > together.left',
      'per airport.out > together.right',
      'together.out > busiest.in',
      'busiest.out > size.in',
      'size.out > map.in',
      'map.selection > highlight.in',
      'size.out > all.first',
      'highlight.out > all.second',
      'flights.out > routes.in',
      'all.out > network.nodes',
      'routes.out > network.edges',
    ],
  );

/** Learns the mileage from most of the cars, and tries it on the rest. And finds groups of similar cars. */
const learning = (visflow, text) =>
  build(
    visflow,
    {
      cars: [data, { text: text.cars }, 360, 0],
      most: [sample, { which: 'random', amount: 70 }, 100, 100],
      rest: [combine, { how: 'difference' }, 300, 200],
      network: [
        network,
        { target: 'mpg', features: ['cylinders', 'displacement', 'horsepower', 'weight', 'year', 'origin'] },
        120,
        310,
      ],
      scatterplot: [scatterplot, { x: 'mpg', y: 'predicted mpg' }, 0, 420],
      clusters: [cluster, { columns: ['mpg', 'horsepower', 'weight'] }, 600, 200],
      colors: [paint, { by: 'cluster' }, 600, 310],
      heatmap: [heatmap, { sort: 'cluster' }, 440, 420],
    },
    [
      'cars.out > most.in',
      'cars.out > rest.first',
      'most.out > rest.second',
      'most.out > network.train',
      'rest.out > network.test',
      'network.out > scatterplot.in',
      'cars.out > clusters.in',
      'clusters.out > colors.in',
      'colors.out > heatmap.in',
    ],
  );

export const examples = { cars, countries, airports, learning };
