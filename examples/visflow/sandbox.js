/**
 * @module Sandbox
 * Runs code that someone else may have written. A saved file can have such code in it, and opening the file runs it.
 *
 * So it runs in a worker, inside a frame that belongs to no site and may not load or send anything. It sees only what it is
 * given, and only what is JSON data comes back. If it takes too long, it is stopped together with the frame.
 */
const TIME_LIMIT_MS = 5000;

/** Runs in the worker. Random numbers are the same each time, so that a result can be made again. */
function work() {
  let state = 1;
  Math.random = () => (state = (state * 48271) % 2147483647) / 2147483647;
  onmessage = async ({ data: { code, inputs } }) => {
    try {
      // This worker is the place for it: see above.
      // oxlint-disable-next-line no-eval
      const run = (0, eval)(code);
      if (typeof run !== 'function') throw Error('The script has to be a function, such as (first) => first');
      const output = await run(...inputs);
      postMessage({ output: JSON.parse(JSON.stringify(output ?? null)) });
    } catch (error) {
      postMessage({ error: String(error?.message ?? error) });
    }
  };
}

/** Runs in the frame. */
function host(source) {
  addEventListener('message', ({ data, ports: [port] }) => {
    const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
    worker.onmessage = ({ data }) => port.postMessage(data);
    worker.onerror = ({ message }) => port.postMessage({ error: message });
    worker.postMessage(data);
  });
}

const RULES = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:";
const PAGE = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${RULES}"><script>(${host})(${JSON.stringify(`(${work})()`)})</script>`;

/**
 * @param code - A function, as JavaScript.
 * @param inputs - What the function gets, as a list of JSON data.
 * @returns What the function returned.
 * @throws If it fails, or takes too long.
 */
export async function runInSandbox(code, inputs) {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.hidden = true;
  frame.srcdoc = PAGE;
  const { port1, port2 } = new MessageChannel();
  let timer;
  try {
    const { output, error } = await new Promise((resolve, reject) => {
      port1.onmessage = ({ data }) => resolve(data);
      timer = setTimeout(
        () => reject(Error(`The script did not end within ${TIME_LIMIT_MS / 1000} seconds`)),
        TIME_LIMIT_MS,
      );
      // It has no origin that could be named here. Only the frame gets the port.
      frame.onload = () => frame.contentWindow.postMessage({ code, inputs }, '*', [port2]);
      document.body.append(frame);
    });
    if (error !== undefined) throw Error(error);
    return output;
  } finally {
    clearTimeout(timer);
    port1.close();
    frame.remove();
  }
}
