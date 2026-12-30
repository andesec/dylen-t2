'use strict';

importScripts('utv-transforms.js');

// One job per worker. Termination cancels reads and CPU work alike.
self.addEventListener('message', async ({ data: { input, steps, inspect, mode } }) => {
  let index = 0;
  try {
    if (input instanceof File) {
      const result = textOrBytes(new Uint8Array(await input.arrayBuffer()));
      self.postMessage({ result }, result instanceof Uint8Array ? [result.buffer] : []);
      return;
    }
    let result = input;
    for (const [i, step] of steps.entries()) {
      if (!step.enabled) continue;
      index = i;
      result = await convert(result, step);
    }
    if (inspect) {
      index = steps.length;
      if (typeof result !== 'string') throw new ConversionError('Query inspection needs text.');
      self.postMessage({ rows: queryRows(result, mode) });
    } else {
      self.postMessage({ result }, result instanceof Uint8Array ? [result.buffer] : []);
    }
  } catch (error) {
    console.error('[utv] Conversion failed at step ' + (index + 1), error);
    const message = error instanceof ConversionError ? error.message :
      'Could not complete this conversion. Try a smaller input or run it again.';
    self.postMessage({ error: message, index, offset: error instanceof ConversionError ? error.offset : undefined });
  }
}, { once: true });
