/**
 * @module Form
 * Connects a form to a pipeline, in both directions.
 *
 * A field named `smooth.reach` has the parameter `reach` of the module `smooth`. While the user moves a slider, the
 * views follow, and letting go makes the change. When the user goes to another version, the fields show its parameters.
 *
 * Checkboxes with the same name and `data-list` are one list. A field with `data-late`, such as for code, does nothing while
 * someone is typing in it.
 */
import { knownParameters } from '@vistrails/dataflow';
import type { App } from './app.ts';

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** @returns A function that ends this, in both directions. */
export function bindForm(app: App, form: HTMLFormElement): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  const update = ({ target }: Event) => {
    const field = target as Field;
    const place = placeOf(field);
    if (!place || !field.validity.valid) return;
    const value = isInList(field) ? readList(form, field.name) : read(field);
    const isEmpty = Number.isNaN(value) || value === '';
    // Undefined lets the module choose. Without `data-optional`, an empty number field means that someone is typing.
    if (isEmpty && 'optional' in field.dataset) app.adjust(place.module, { [place.parameter]: undefined });
    else if (!Number.isNaN(value)) app.adjust(place.module, { [place.parameter]: value });
  };
  form.addEventListener('submit', (event) => event.preventDefault(), { signal });
  const isLate = ({ target }: Event) => 'late' in (target as Field).dataset;
  form.addEventListener('input', (event) => isLate(event) || update(event), { signal });
  form.addEventListener(
    'change',
    (event) => {
      if (isLate(event)) update(event);
      void app.commit();
    },
    { signal },
  );
  const show = () => showParameters(app, form);
  const stop = app.subscribe(show);
  show();
  return () => {
    controller.abort();
    stop();
  };
}

function placeOf({ name }: Field): { module: string; parameter: string } | undefined {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? { module: name.slice(0, dot), parameter: name.slice(dot + 1) } : undefined;
}

const isInList = (field: Field) => 'list' in field.dataset;

/** The values of the boxes that are checked. */
function readList(form: HTMLFormElement, name: string): string[] {
  const all = [...form.elements] as Field[];
  return all
    .filter((field) => field.name === name && isInList(field) && (field as HTMLInputElement).checked)
    .map(({ value }) => value);
}

function read(field: Field): string | number | boolean {
  if (!(field instanceof HTMLInputElement)) return field.value;
  if (field.type === 'checkbox') return field.checked;
  return field.type === 'number' || field.type === 'range' ? field.valueAsNumber : field.value;
}

function showParameters({ pipeline, engine, session }: App, form: HTMLFormElement): void {
  for (const field of form.elements as Iterable<Element> as Iterable<Field>) {
    const place = field.name ? placeOf(field) : undefined;
    // Someone types in it.
    const isBusy = (session.isAdjusting || 'late' in field.dataset) && field === document.activeElement;
    if (!place || isBusy || !(pipeline.find(place.module) ?? pipeline.expanded.find(place.module))) continue;
    const parameters: Record<string, any> = knownParameters(pipeline, engine.steps, place.module);
    const value = parameters[place.parameter];
    if (isInList(field)) {
      (field as HTMLInputElement).checked = Array.isArray(value) && value.includes(field.value);
      continue;
    }
    if (value === undefined) continue;
    if (field.type === 'radio') (field as HTMLInputElement).checked = field.value === value;
    else if (field.type === 'checkbox') (field as HTMLInputElement).checked = value;
    // Writing the same value could move the cursor.
    else if (value !== read(field)) field.value = String(value);
  }
}
