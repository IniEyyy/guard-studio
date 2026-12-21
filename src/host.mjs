import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const WS = path.resolve(ROOT, '..');
function resolveBinary(envName, fallback) {
  if (process.env[envName]) return process.env[envName];
  const exe = process.platform === 'win32' ? `${fallback}.exe` : fallback;
  const sibling = path.join(WS, 'build', exe);
  return fs.existsSync(sibling) ? sibling : exe;
}
const LUA = resolveBinary('LUA_BIN', 'lua');
const LUAC = resolveBinary('LUAC_BIN', 'luac');

export function runLua(file, args = []) {
  const r = spawnSync(LUA, [file, ...args], { encoding: 'latin1', maxBuffer: 1 << 26, timeout: 20000 });
  return { ok: r.status === 0, out: r.stdout ?? '', err: r.error?.message ?? r.stderr ?? '', status: r.status };
}

export function checkSyntax(file) {
  const r = spawnSync(LUAC, ['-p', file], { encoding: 'latin1', timeout: 20000 });
  return { ok: r.status === 0, err: (r.error?.message ?? r.stderr ?? '').trim() };
}

export { ROOT, WS, LUA, LUAC };
export { parse, tokens } from './parser.mjs';
