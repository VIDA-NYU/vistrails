/**
 * @module Map
 * Draws places with Autark (https://autarkjs.org), which needs WebGPU. The background is from OpenStreetMap.
 */
import { AutkMap, TILE_SOURCES } from '@urban-toolkit/autk-map';
import { drawn, HEIGHT, html, legendOf, lookOf, numbersIn, WIDTH } from './drawing.js';

/** Room around the places, as a part of their extent. */
const MARGIN = 0.12;
/** For a single place, in degrees. */
const MIN_EXTENT = 0.01;
const METERS_PER_DEGREE = 111_319.5;
const SELECTED = '#111111';
const TRACED = '#7a2fb5';

/** The map in each element, or its promise. It stays when the data changes. */
const maps = new WeakMap();
/** What each element should show. */
const wanted = new WeakMap();

const rgb = (color) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  return { r, g, b, alpha: 1 };
};

async function createMap(element) {
  if (!(await navigator.gpu?.requestAdapter())) throw Error('The map needs WebGPU, which this browser does not have');
  const canvas = html('canvas');
  const legend = html('div');
  const drawing = html('div', { className: 'drawing' }, canvas, legend);
  element.classList.add('chart', 'map');
  element.replaceChildren(drawing, html('div', { className: 'brush', hidden: true }));
  // It measures itself, so it has to be on the page.
  while (!canvas.clientWidth) await new Promise(requestAnimationFrame);
  const autark = new AutkMap(canvas, { showUi: false });
  await autark.init();
  // The editor would move or zoom the diagram.
  for (const type of ['wheel', 'pointerdown', 'mousedown', 'dblclick'])
    canvas.addEventListener(type, (event) => event.stopPropagation());
  return { canvas, legend, autark, layers: new Set(), extent: '', contents: [...element.childNodes] };
}

/** Groups places that look the same, because a layer has one color and size. */
function setLayers({ autark, layers }, prefix, groups, perPixel) {
  for (const id of layers)
    if (id.startsWith(prefix)) {
      autark.removeLayer(id);
      layers.delete(id);
    }
  groups.forEach(({ places, size, color, opacity = 1 }, i) => {
    const id = `${prefix}${i}`;
    const features = places.map(([longitude, latitude]) => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
    }));
    const collection = { type: 'FeatureCollection', features };
    autark.loadCollection(id, { collection, sourceCrs: 'EPSG:4326', type: 'points' });
    autark.updateRenderInfo(id, { pointSize: (size / 2) * perPixel, color: rgb(color), opacity });
    layers.add(id);
  });
}

const guess = (subset, pattern) => numbersIn(subset).find((name) => pattern.test(name));

/** This does not wait for the map, because the page can wait for all views before it shows any. */
export function drawMap(
  element,
  { in: subset },
  { rows: selection = [], latitude = guess(subset, /^lat/i), longitude = guess(subset, /^(lon|lng)/i), isMoving },
  { beside } = {},
) {
  const { columns } = subset.table;
  if (!columns[latitude] || !columns[longitude]) throw Error('Choose the columns with latitude and longitude');
  const placesIn = (from) =>
    [...from.rows.keys()].flatMap((i) => {
      const row = from.rows[i];
      const at = [longitude, latitude].map((name) => from.table.columns[name]?.[row] ?? null);
      return at.includes(null) || Math.abs(at[1]) > 85 ? [] : [{ row, at, look: lookOf(from, i, { size: 9 }) }];
    });
  const places = placesIn(subset);
  // What the map has to show. In a comparison, both sides show the same area.
  const area = [...places, ...(beside ? placesIn(beside.in) : [])];
  const extent = JSON.stringify([subset.table.id, latitude, longitude, area.map(({ at }) => at)]);
  const content = { subset, places, area, extent, selected: new Set(selection), isMoving };
  wanted.set(element, content);
  void showWanted(element, content);
}

async function showWanted(element, content) {
  try {
    if (!maps.has(element)) maps.set(element, createMap(element));
    const map = await maps.get(element);
    // There can be something newer by now.
    if (wanted.get(element) !== content) return;
    // The app empties a view that loses its input.
    if (!map.canvas.isConnected) element.replaceChildren(...map.contents);
    fill(element, map, content);
  } catch (error) {
    maps.delete(element);
    element.classList.add('chart');
    element.replaceChildren(html('p', {}, error.message));
  }
}

function fill(element, map, { subset, places, area: shown, extent, selected, isMoving }) {
  const { autark, canvas, legend } = map;
  if (shown.length && extent !== map.extent) {
    const isFirst = !map.extent;
    map.extent = extent;
    showAll(autark, canvas, shown);
    // It loads only what is in view, so it needs a view.
    if (isFirst) autark.loadTiles('background', { source: TILE_SOURCES.osmLight });
  }
  // Autark counts pixels of the screen, and the editor can have zoomed.
  const area = () => canvas.getBoundingClientRect();
  const { width, height } = area();
  const [left, right] = [0, width].map((x) => autark.screenToLonLat(x, height / 2)?.[0] ?? 0);
  // In the units of the map, which are meters at the equator.
  const perPixel = (Math.abs(right - left) / canvas.clientWidth) * METERS_PER_DEGREE;
  const isSelected = ({ row }) => selected.has(row);
  const ring = (all, color) =>
    [...Map.groupBy(all, ({ look }) => Math.round(look.size))].map(([size, group]) => ({
      places: group.map(({ at }) => at),
      size: size + 4,
      color,
    }));
  const borders = places.filter((place) => place.look.border && !isSelected(place));
  const groups = Map.groupBy(places, ({ look }) => JSON.stringify([look.color, Math.round(look.size), look.opacity]));
  // Large places are below small ones, and outlines are larger points below their own.
  setLayers(
    map,
    'outline',
    [...borders.flatMap((place) => ring([place], place.look.border)), ...ring(places.filter(isSelected), SELECTED)],
    perPixel,
  );
  const points = [...groups.values()].map((group) => ({ ...group[0].look, places: group.map(({ at }) => at) }));
  points.sort((a, b) => b.size - a.size);
  setLayers(map, 'points', points, perPixel);
  autark.draw();

  element.classList.toggle('moving', !!isMoving);
  legend.replaceChildren(legendOf(subset));
  const pixelOf = ({ at }) => {
    const [x, y] = autark.lonLatToScreen(...at) ?? [-1, -1];
    return [(x / area().width) * WIDTH, (y / area().height) * HEIGHT];
  };
  drawn.set(element, {
    subset,
    selected,
    isMoving,
    marks: places.map(({ row }) => ({ rows: [row] })),
    rowsIn: ({ left, right, top, bottom }) =>
      places
        .filter((place) => {
          const [x, y] = pixelOf(place);
          return x >= left && x <= right && y >= top && y <= bottom;
        })
        .map(({ row }) => row),
    trace(rows) {
      setLayers(
        map,
        'traced',
        ring(
          places.filter(({ row }) => rows.has(row)),
          TRACED,
        ).map((group) => ({ ...group, opacity: 0.6 })),
        perPixel,
      );
    },
  });
}

function showAll(autark, canvas, places) {
  const [longitudes, latitudes] = [0, 1].map((way) => places.map(({ at }) => at[way]));
  const [west, east, south, north] = [longitudes, latitudes].flatMap((all) => [Math.min(...all), Math.max(...all)]);
  // The height of a degree grows to the poles, as on every web map.
  const up = (latitude) => (Math.asinh(Math.tan((latitude * Math.PI) / 180)) * 180) / Math.PI;
  const [bottom, top] = [up(south), up(north)];
  const perPixel = Math.max(
    (Math.max(east - west, MIN_EXTENT) * (1 + 2 * MARGIN)) / canvas.clientWidth,
    (Math.max(top - bottom, MIN_EXTENT) * (1 + 2 * MARGIN)) / canvas.clientHeight,
  );
  const middle = (((bottom + top) / 2) * Math.PI) / 180;
  autark.setView({
    center: { longitude: (west + east) / 2, latitude: (Math.atan(Math.sinh(middle)) * 180) / Math.PI },
    zoom: Math.log2(360 / 256 / perPixel),
  });
}
