import assert from 'node:assert/strict';
import { encode, decodeFile, latin1, outputName, MAX_BYTES } from '../web/encoding.mjs';
import { obfuscate } from '../src/pipeline.mjs';
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`PASS web: ${name}`); };
test('UTF-8 upload and download bytes', () => {
  const source = 'local x="é 中文 😀" print(x)';
  const bytes = encode(source);
  assert.equal(decodeFile(bytes).text, source);
  assert.equal(decodeFile(bytes).encoding, 'utf-8');
  const result = obfuscate(latin1(bytes), { profile: 'fast', rename: false });
  assert.ok(new TextDecoder().decode(encode(result.code, 'latin1')).includes('é 中文 😀'));
});
test('Latin-1 byte upload is lossless', () => {
  const bytes = Uint8Array.from([255, 0, 13, 10, 65]);
  const decoded = decodeFile(bytes);
  assert.equal(decoded.encoding, 'latin1');
  assert.deepEqual(encode(decoded.text, decoded.encoding), bytes);
});
test('byte encoding rejects out-of-range characters', () => {
  assert.throws(() => encode('中文', 'latin1'), /Latin-1/);
});
test('byte conversion handles large buffers without spread overflow', () => {
  const bytes = new Uint8Array(150000).fill(255);
  assert.equal(latin1(bytes).length, bytes.length);
  assert.equal(latin1(bytes).charCodeAt(149999), 255);
});
test('UTF-8 size limit measures bytes not characters', () => {
  assert.equal(MAX_BYTES, 2097152);
  assert.equal(encode('é'.repeat(MAX_BYTES / 2)).length, MAX_BYTES);
});
test('download names never contain path components', () => {
  assert.equal(outputName('C:\\private\\demo.lua'), 'demo.guard.lua');
  assert.equal(outputName('../../file.txt'), 'file.guard.lua');
  assert.equal(outputName('file.LUA'), 'file.guard.lua');
});
test('browser encoding preserves all 256 byte values', () => {
  const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
  assert.deepEqual(encode(latin1(bytes), 'latin1'), bytes);
});
test('browser pipeline masks UTF-8 and binary strings', () => {
  const source = 'return "é 中文", "\\255\\0008"';
  const result = obfuscate(latin1(encode(source)), { seed: 'web' });
  assert.equal(result.stats.strings, 2);
  assert.ok(!result.code.includes('中文'));
});
console.log(`\n${passed} web boundary tests passed`);
