/**
 * @module Fields
 * Makes a form field from the description of a parameter. The name of the field connects it to the pipeline.
 */
import type { ParameterInfo } from '@vistrails/dataflow';
import { create } from './elements.ts';

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const FILE_ROWS = 4;

/**
 * @param name - Module and parameter, such as `smooth.reach`.
 * @param options - What to choose from, if that is known.
 */
export function createField(
  name: string,
  { label, kind = 'text', ...info }: ParameterInfo,
  value: unknown,
  options?: readonly string[],
): HTMLElement {
  const text = label ?? name.slice(name.lastIndexOf('.') + 1);
  if (kind === 'data') {
    const size = Array.isArray(value) ? `${value.length} values` : JSON.stringify(value);
    return create('p', {}, `${text}: ${size}`);
  }
  // The editor has more room for it elsewhere.
  if (kind === 'code') {
    const open = create('button', { type: 'button' }, 'Edit code');
    open.dataset.code = name;
    return create('div', { className: 'vt-code' }, open);
  }
  if (info.isList && options) return createList(name, text, options, value);
  let field: Field;
  if (options) field = createChoice(options, value);
  else if (kind === 'file') field = create('textarea', { rows: FILE_ROWS, spellcheck: false });
  else field = createInput(kind, info);
  field.name = name;
  if (field instanceof HTMLInputElement && kind === 'flag') field.checked = !!value;
  else field.value = Array.isArray(value) ? value.join(', ') : String(value ?? '');
  // Without its options, nobody can choose, but they can see what it is.
  if (info.isList) field.disabled = true;
  if (info.default === undefined) field.dataset.optional = '';
  const row = create('label', { className: `vt-${kind}` }, create('span', {}, text), field);
  if (field.type === 'range') row.append(createReadout(field));
  return kind === 'file' ? create('div', {}, row, createFileButton(field)) : row;
}

/** A box for each choice. They all have the name of the parameter, and `data-list`. */
function createList(name: string, text: string, options: readonly string[], value: unknown): HTMLElement {
  const chosen: readonly unknown[] = Array.isArray(value) ? value : [];
  // What is no longer there can still be taken out.
  const missing = chosen.map(String).filter((each) => !options.includes(each));
  const rows = [...options, ...missing].map((option) => {
    const box = create('input', { type: 'checkbox', name, value: option, checked: chosen.includes(option) });
    box.dataset.list = '';
    return create('label', {}, box, missing.includes(option) ? `${option} (missing)` : option);
  });
  return create('fieldset', { className: 'vt-choices' }, create('legend', {}, text), ...rows);
}

function createInput(
  kind: ParameterInfo['kind'],
  { min, max, step, default: standard }: ParameterInfo,
): HTMLInputElement {
  if (kind === 'flag') return create('input', { type: 'checkbox' });
  if (kind === 'color') return create('input', { type: 'color' });
  if (kind !== 'number') return create('input', { type: 'text' });
  // A slider always has a value, but without a default, it must be possible to have none.
  const hasBoth = min !== undefined && max !== undefined && standard !== undefined;
  const input = create('input', { type: hasBoth ? 'range' : 'number', step: String(step ?? 'any') });
  if (min !== undefined) input.min = String(min);
  if (max !== undefined) input.max = String(max);
  // A slider without steps would make long numbers.
  if (hasBoth && step === undefined) input.step = Number.isInteger(min) && Number.isInteger(max) ? '1' : 'any';
  return input;
}

function createChoice(options: readonly string[], value: unknown): HTMLSelectElement {
  const isKnown = options.includes(String(value));
  const choices = options.map((option) => create('option', { value: option }, option));
  // The columns of a table can change, and then the old choice should still be visible.
  if (!isKnown)
    choices.unshift(create('option', { value: String(value ?? '') }, value ? `${value} (missing)` : 'Choose…'));
  return create('select', {}, ...choices);
}

/** The number beside a slider. The editor refreshes it with `refreshReadouts`. */
function createReadout(field: Field): HTMLOutputElement {
  return create('output', {}, field.value);
}

/** Write the numbers beside the sliders again. */
export function refreshReadouts(form: HTMLElement): void {
  for (const output of form.querySelectorAll('output'))
    output.textContent = (output.previousElementSibling as HTMLInputElement).value;
}

function createFileButton(field: Field): HTMLElement {
  const input = create('input', { type: 'file', hidden: true });
  input.onchange = async () => {
    const [file] = input.files ?? [];
    if (!file) return;
    field.value = await file.text();
    for (const type of ['input', 'change']) field.dispatchEvent(new Event(type, { bubbles: true }));
  };
  // Its own events are not about a parameter.
  input.oninput = (event) => event.stopPropagation();
  return create('div', {}, create('button', { type: 'button', onclick: () => input.click() }, 'Open a file…'), input);
}
