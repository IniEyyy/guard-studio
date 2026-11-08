import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { obfuscate } from '../src/pipeline.mjs';
import { parse, runLua, checkSyntax, ROOT } from '../src/host.mjs';
import { print, quote } from '../src/printer.mjs';
import { encryptBytes, decryptBytes, toBytes } from '../src/crypto.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-test-'));
let passed = 0;
function test(name, fn) {
  fn(); passed++;
  console.log(`PASS ${name}`);
}
function verify(source, opts, name) {
  const input = path.join(dir, `${name}.lua`), output = path.join(dir, `${name}.guard.lua`);
  fs.writeFileSync(input, source, 'latin1');
  const result = obfuscate(source, opts);
  fs.writeFileSync(output, result.code, 'latin1');
  const syntax = checkSyntax(output);
  assert.ok(syntax.ok, syntax.err);
  const a = runLua(input), b = runLua(output);
  assert.ok(a.ok, a.err); assert.ok(b.ok, b.err);
  assert.equal(b.out, a.out, name);
  assert.ok(!/\b(load|loadstring)\s*\(/.test(result.code));
  return result;
}
try {
  for (const name of ['corpus_roundtrip', 'corpus_semantics']) {
    const src = fs.readFileSync(path.join(ROOT, 'test', `${name}.lua`), 'latin1');
    test(`${name}: printer`, () => {
      const printed = print(parse(src));
      assert.equal(print(parse(printed)), printed);
      verify(src, { profile: 'fast', rename: false, pretty: true }, `${name}-print`);
    });
    for (const seed of ['A', 'B', 'C']) {
      for (const profile of ['fast', 'balanced']) {
        test(`${name}: ${profile} seed=${seed}`, () => verify(src, { profile, seed }, `${name}-${profile}-${seed}`));
      }
    }
    test(`${name}: balanced without rename`, () => verify(src, { rename: false }, `${name}-names`));
    if (name === 'corpus_semantics') {
      test(`${name}: selective flatten`, () => verify(src, { flatten: ['sensitive'] }, `${name}-flatten`));
    }
  }
  test('long strings normalize every newline spelling', () => {
    for (const [i, newline] of ['\r\n', '\n\r', '\r', '\n'].entries()) {
      const src = `local s=[=[${newline}a${newline}b]=] print(#s, s:byte(1,-1))`;
      verify(src, { profile: 'balanced' }, `newlines-${i}`);
    }
  });
  test('shebang source is accepted', () => {
    verify('#!/usr/bin/env lua\nprint(42)', { profile: 'balanced' }, 'shebang');
  });
  test('added locals never exceed the compiler limit silently', () => {
    const names = Array.from({ length: 200 }, (_, i) => 'x' + i).join(',');
    const src = `local ${names};print('ok')`;
    verify(src, { profile: 'fast' }, '200-locals-fast');
    assert.throws(() => obfuscate(src), /200 local/);
    const fn = `function f(${names}) return 1 end`;
    assert.throws(() => obfuscate(fn, { profile: 'fast', flatten: ['f'] }), /200 local/);
    verify(fn, { profile: 'fast' }, '200-params-fast');
  });
  test('binary cipher and Lua escaping: every byte', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    for (const seed of [1, 1234567, 2147483646]) {
      assert.deepEqual(decryptBytes(encryptBytes(bytes, seed), seed), bytes);
    }
    const binary = Buffer.from(bytes).toString('latin1');
    const src = `local s=${quote(binary)}\nfor i=1,#s do print(s:byte(i)) end`;
    assert.deepEqual(toBytes(parse(`return ${quote(binary)}`).body[0].arguments[0].value), bytes);
    verify(src, { profile: 'balanced' }, 'all-bytes');
  });
  test('hot loops decode strings once', () => {
    const src = `local char=string.char
local concat=table.concat
local charCalls, concatCalls=0,0
string.char=function(...) charCalls=charCalls+1;return char(...) end
 table.concat=function(...) concatCalls=concatCalls+1;return concat(...) end
 local f=assert(loadfile(arg[1]))
 f()
 print(charCalls,concatCalls)`;
    const plain = `local total=0 for i=1,20000 do if 'cache-test'=='cache-test' then total=total+1 end end print(total)`;
    const result = obfuscate(plain);
    const out = path.join(dir, 'cache.lua'), harness = path.join(dir, 'cache-harness.lua');
    fs.writeFileSync(out, result.code, 'latin1'); fs.writeFileSync(harness, src, 'latin1');
    const r = runLua(harness, [out]);
    assert.ok(r.ok, r.err);
    assert.equal(r.out.trim().split(/\r?\n/).at(-1), '10\t1');
  });
  test('loader hooks are never called by generated code', () => {
    const result = obfuscate(`print('standalone-result')`);
    const out = path.join(dir, 'no-loader.lua'), harness = path.join(dir, 'no-loader-harness.lua');
    fs.writeFileSync(out, result.code, 'latin1');
    fs.writeFileSync(harness, `local original=loadfile
local f=assert(original(arg[1]))
load=function() error('unexpected load') end
loadstring=load
f()`, 'latin1');
    const r = runLua(harness, [out]); assert.ok(r.ok, r.err);
    assert.equal(r.out.trim(), 'standalone-result');
  });
  test('reproducible builds and seed diversity', () => {
    const src = `local secret='customer-private-string' return secret`;
    const a = obfuscate(src, { seed: 'A' }), b = obfuscate(src, { seed: 'B' });
    assert.equal(a.code, obfuscate(src, { seed: 'A' }).code);
    assert.notEqual(a.code, b.code);
    assert.ok(!a.code.includes('customer-private-string'));
    assert.ok(!b.code.includes('customer-private-string'));
  });
  test('flatten rejects unsupported functions', () => {
    assert.throws(() => obfuscate('local function f() local x=1 return x end', { flatten: ['f'] }), /LocalStatement/);
    assert.throws(() => obfuscate('return 1', { flatten: ['missing'] }), /tidak ditemukan/);
    assert.throws(() => obfuscate('local function f() for i=1,5 do print(i) end end', { flatten: ['f'] }), /ForNumericStatement/);
  });
  test('Luau and Lua 5.4 attributes fail explicitly', () => {
    assert.throws(() => obfuscate('local x: number=1'));
    assert.throws(() => obfuscate('local x <const> = 1'));
    assert.throws(() => obfuscate('local x = 1 x += 1'));
  });
  test('CLI: no execution, overwrite, or input replacement', () => {
    const cli = path.join(ROOT, 'guard.mjs');
    const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 20000 });
    assert.equal(run(['--help']).status, 0);
    const input = path.join(dir, 'do-not-run.lua'), output = path.join(dir, 'cli-output.lua');
    fs.writeFileSync(input, `error('MUST_NOT_RUN')`, 'latin1');
    const r = run([input, '-o', output, '--seed', 'smoke']); assert.equal(r.status, 0, r.stderr);
    assert.ok(checkSyntax(output).ok);
    const saved = fs.readFileSync(output);
    assert.notEqual(run([input, '-o', output]).status, 0);
    assert.deepEqual(fs.readFileSync(output), saved);
    assert.notEqual(run([input, '-o', input]).status, 0);
    assert.equal(fs.readFileSync(input, 'latin1'), `error('MUST_NOT_RUN')`);
    assert.notEqual(run([input, '-o', path.join(dir, 'bad.lua'), '--profile', 'unknown']).status, 0);
    assert.notEqual(run([input, '-o', path.join(dir, 'missing-parent', 'out.lua')]).status, 0);
  });
  console.log(`\n${passed} tests passed`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
