/**
 * @module Colors
 * Colors for categories and for numbers.
 */

import { extent, interpolateRgb, piecewise, rgb } from 'd3';

/** Colors for categories, in this order. The rest is gray. Any two of these can be told apart, also by color-blind people. */
export const CATEGORY_COLORS = ['#257de0', '#f47230', '#00b894'];
export const OTHER_COLOR = '#8a949e';

/** From low to high. The second one has a middle that means nothing, so it is for what can go both ways. */
export const SCALES = {
  blue: ['#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'],
  'blue to red': ['#1757ac', '#6aabf1', '#efefef', '#f08f8f', '#b32424'],
};

/** The color for each share from 0 to 1. */
export function colorsAlong(colors) {
  const colorAt = piecewise(interpolateRgb, colors);
  return (share) => rgb(colorAt(share)).formatHex();
}

/** Where a value is between the lowest and the highest. */
export function shareIn(values) {
  const [low, high] = extent(values);
  return (value) => (high === low ? 0.5 : (value - low) / (high - low));
}
