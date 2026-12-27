/**
 * @module ValuePreview
 * Shows what goes into a module and what comes out, next to its code. The app knows how to draw its values.
 */
import type { App } from '@vistrails/app';
import { create } from './elements.ts';

/** Draw a value in an empty element. It can be large, so show only a part. */
export type ShowValue = (element: HTMLElement, value: any) => void;

interface Part {
  title: string;
  /** Where the value is from, such as `cars.out`. Undefined if nothing is connected. */
  output?: string;
  /** Undefined if the module cannot run yet. */
  step?: string;
  hasValue: boolean;
}

export class ValuePreview {
  readonly element = create('div', { className: 'vt-values' });
  private readonly app: App;
  private readonly showValue: ShowValue;
  private shown = '';

  constructor(app: App, showValue: ShowValue) {
    this.app = app;
    this.showValue = showValue;
  }

  /** Follow the pipeline. Values that are already there are not drawn again. */
  update(module: string): void {
    const parts = this.partsOf(module);
    const key = JSON.stringify([module, parts]);
    if (key === this.shown) return;
    this.shown = key;
    void this.draw(key, parts);
  }

  private partsOf(module: string): Part[] {
    const { pipeline, engine } = this.app;
    const type = pipeline.typeOf(module);
    const partFor = (title: string, name: string, port: string): Part => {
      const step = pipeline.signatures.has(name) ? pipeline.output(`${name}.${port}`).step : undefined;
      return { title, output: `${name}.${port}`, step, hasValue: !!step && engine.steps.has(step) };
    };
    const inputs = Object.entries(type.inputs).flatMap(([port, { isOptional }]) => {
      const source = pipeline.sourceOf(module, port);
      if (source) return [partFor(port, source.module, source.port)];
      return isOptional ? [] : [{ title: port, hasValue: false }];
    });
    const ports = Object.keys(type.outputs);
    const outputs = ports.map((port) => partFor(ports.length > 1 ? `Result: ${port}` : 'Result', module, port));
    return [...inputs, ...outputs];
  }

  private async draw(key: string, parts: Part[]): Promise<void> {
    const sections = await Promise.all(parts.map((part) => this.createSection(part)));
    // The pipeline can have changed by now.
    if (key === this.shown) this.element.replaceChildren(...sections);
  }

  private async createSection({ title, output, hasValue }: Part): Promise<HTMLElement> {
    const content = create('div', { className: 'vt-value' });
    const section = create('section', {}, create('h3', {}, title), content);
    if (!output) content.textContent = 'Nothing is connected';
    else if (!hasValue) content.textContent = 'There is nothing yet';
    else
      try {
        this.showValue(content, await this.app.engine.value(this.app.pipeline.output(output)));
      } catch (error) {
        content.textContent = error instanceof Error ? error.message : String(error);
      }
    return section;
  }
}
