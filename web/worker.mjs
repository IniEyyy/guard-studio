import { obfuscate } from '../src/pipeline.mjs';
import { MAX_BYTES, latin1 } from './encoding.mjs';

self.onmessage = ({ data }) => {
  const started = performance.now();
  try {
    const bytes = new Uint8Array(data.bytes);
    if (bytes.length > MAX_BYTES) throw new Error('Source exceeds the 2 MiB limit.');
    const result = obfuscate(latin1(bytes), data.options);
    self.postMessage({ ok: true, ...result, elapsed: performance.now() - started });
  } catch (error) {
    self.postMessage({ ok: false, message: error.message });
  }
};
