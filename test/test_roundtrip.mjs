import fs from 'node:fs';
import path from 'node:path';
import { print } from '../src/printer.mjs';
import { parse, runLua, checkSyntax, ROOT } from '../src/host.mjs';

const files = process.argv.slice(2);
if (!files.length) files.push(path.join(ROOT, 'test', 'corpus_roundtrip.lua'));

let fail = 0;
for (const file of files) {
  const src = fs.readFileSync(file, 'latin1');
  const base = path.basename(file).replace(/\.lua$/, '');
  console.log(`\n=== ${base} (${src.length} bytes) ===`);

  const ast = parse(src);
  const printed = print(ast);
  const gen = path.join(ROOT, 'test', `${base}.gen.lua`);
  fs.writeFileSync(gen, printed, 'latin1');

  // 1. syntax of the printed form
  const syn = checkSyntax(gen);
  console.log(`  syntax: ${syn.ok ? 'OK' : 'FAIL ' + syn.err}`);
  if (!syn.ok) { fail++; continue; }

  // 2. printer stability: print(parse(print(ast))) == print(ast)
  const again = print(parse(printed));
  const stable = again === printed;
  console.log(`  printer stable: ${stable}${stable ? '' : ` (${printed.length} vs ${again.length})`}`);
  if (!stable) {
    fs.writeFileSync(gen + '.again', again, 'latin1');
    fail++;
  }

  // 3. behaviour: original vs printed must produce identical output
  const a = runLua(file);
  const b = runLua(gen);
  const same = a.ok && b.ok && a.out === b.out;
  console.log(`  original run: ${a.ok ? 'ok' : 'FAIL ' + a.err.trim()}`);
  console.log(`  printed  run: ${b.ok ? 'ok' : 'FAIL ' + b.err.trim()}`);
  console.log(`  output identical: ${same} (${a.out.length} vs ${b.out.length} bytes)`);
  if (!same) {
    fs.writeFileSync(gen + '.orig.out', a.out, 'latin1');
    fs.writeFileSync(gen + '.gen.out', b.out, 'latin1');
    const ao = a.out.split('\n'), bo = b.out.split('\n');
    for (let i = 0; i < Math.max(ao.length, bo.length); i++) {
      if (ao[i] !== bo[i]) { console.log(`    line ${i + 1}: orig=${JSON.stringify(ao[i])} gen=${JSON.stringify(bo[i])}`); break; }
    }
    fail++;
  }
}
console.log(`\n${fail === 0 ? 'ALL PASS' : fail + ' FAILED'}`);
process.exit(fail === 0 ? 0 : 1);