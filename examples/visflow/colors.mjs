/**
 * @module Colors
 * Colors for categories and for numbers.
 */

/** Colors for categories, in this order. The rest is gray. Any two of these can be told apart, also by color-blind people. */
export const CATEGORY_COLORS = ['#257de0', '#f47230', '#00b894'];
export const OTHER_COLOR = '#8a949e';

/** From low to high. The second one has a middle that means nothing, so it is for what can go both ways. */
export const SCALES = {
  blue: ['#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'],
  'blue to red': ['#1757ac', '#6aabf1', '#efefef', '#f08f8f', '#b32424'],
};

const partsOf = (color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));

/** @param share - From 0 to 1. */
export function colorAt(colors, share) {
  const place = Math.min(Math.max(share, 0), 1) * (colors.length - 1);
  const start = Math.min(Math.floor(place), colors.length - 2);
  const [low, high] = [partsOf(colors[start]), partsOf(colors[start + 1])];
  const mixed = low.map((part, i) => Math.round(part + (high[i] - part) * (place - start)));
  return `#${mixed.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}

/** Where a value is between the lowest and the highest. */
export function shareIn(values) {
  const known = values.filter((value) => value !== null);
  const [low, high] = [Math.min(...known), Math.max(...known)];
  return (value) => (high === low ? 0.5 : (value - low) / (high - low));
}
