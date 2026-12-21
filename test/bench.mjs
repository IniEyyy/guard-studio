import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { obfuscate } from '../src/pipeline.mjs';
import { runLua, checkSyntax, ROOT } from '../src/host.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-bench-'));
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const cases = [
  { name: 'arithmetic', source: `local sum=0
for i=1,25000000 do sum=(sum+i*7)%1000000007 end
print('RESULT',sum)` },
  { name: 'strings', source: `local keys={'alpha','beta','gamma'}
local scores={alpha=3,beta=7,gamma=11}
local sum=0
for i=1,15000000 do
  local key=keys[i%3+1]
  if key=='alpha' then sum=sum+scores.alpha else sum=sum+scores[key] end
end
print('RESULT',sum)` },
  { name: 'selected-function', flatten: ['adjust'], source: `local function adjust(a,b)
  if a>b then a,b=b,a end
  if a<0 then return b-a end
  a=a*3+b
  return a%997
end
local sum=0
for i=1,5000000 do sum=sum+adjust(i%100,i%19) end
print('RESULT',sum)` },
];
const report = { createdAt: new Date().toISOString(), runtime: 'native Lua 5.4.8', platform: process.platform,
  samples: 5, metric: 'median Lua CPU seconds, includes string decoding; excludes compile/loadfile',
  limits: 'Synthetic local workloads, not a protection-strength or executor benchmark', cases: [] };
try {
  const harness = path.join(dir, 'harness.lua');
  fs.writeFileSync(harness, `local f=assert(loadfile(arg[1]))
local started=os.clock()
f()
print('GUARD_CPU',string.format('%.9f',os.clock()-started))`, 'latin1');
  for (const sample of cases) {
    const variants = [{ name: 'original', code: sample.source },
      { name: 'fast', ...obfuscate(sample.source, { profile: 'fast', seed: 'bench' }) },
      { name: 'balanced', ...obfuscate(sample.source, { seed: 'bench' }) }];
    if (sample.flatten) variants.push({ name: 'balanced+flatten',
      ...obfuscate(sample.source, { seed: 'bench', flatten: sample.flatten }) });
    for (const v of variants) {
      v.file = path.join(dir, `${sample.name}-${v.name}.lua`);
      v.timings = [];
      fs.writeFileSync(v.file, v.code, 'latin1');
      const syn = checkSyntax(v.file); assert.ok(syn.ok, syn.err);
    }
    let checksum;
    for (let round = 0; round < report.samples + 1; round++) {
      for (const v of variants) {
        const r = runLua(harness, [v.file]); assert.ok(r.ok, r.err);
        const result = r.out.match(/RESULT\s+(\d+)/)?.[1]; assert.ok(result, r.out);
        if (!checksum) checksum = result;
        assert.equal(result, checksum, `${sample.name} ${v.name}`);
        const seconds = Number(r.out.match(/GUARD_CPU\s+(\d+\.\d+)/)?.[1]);
        assert.ok(seconds > 0, r.out);
        if (round > 0) v.timings.push(seconds);
      }
    }
    const baseline = median(variants[0].timings);
    const rows = variants.map((v) => ({ profile: v.name, medianSeconds: median(v.timings),
      factor: Number((median(v.timings) / baseline).toFixed(3)), bytes: v.code.length, samples: v.timings }));
    report.cases.push({ name: sample.name, checksum, variants: rows });
    console.log(`\n${sample.name}, checksum=${checksum}`);
    for (const r of rows) console.log(`  ${r.profile.padEnd(18)} ${r.medianSeconds.toFixed(6)}s  ${r.factor.toFixed(2)}x  ${r.bytes} bytes`);
  }
  const output = path.join(ROOT, 'test', 'bench-results.json');
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  console.log('\nBenchmark complete. All checksums match.');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
