import { walk, id, num, str, index, tkey } from './ast.mjs';
import { parse } from './parser.mjs';
import { quote } from './printer.mjs';
import { encryptBytes, toBytes, fromBytes, M, A, KDIV, FB } from './crypto.mjs';

export function protectStrings(ast, rng, fresh) {
  const entries = new Map();
  const pool = fresh();
  function entry(value) {
    if (!entries.has(value)) entries.set(value, { value, slot: entries.size + 1 });
    return index(id(pool), num(entries.get(value).slot));
  }
  walk(ast, (n) => {
    if (n.type === 'StringLiteral') return entry(n.value);
    if (n.type === 'TableKeyString') return tkey(entry(n.key.name), n.value);
  });
  if (!entries.size) return { strings: 0, bytes: 0 };
  const records = rng.shuffle([...entries.values()]);
  const blob = fresh(), seed = fresh(), out = fresh(), pos = fresh(), c = fresh();
  const dec = fresh(), char = fresh(), byte = fresh(), concat = fresh(), floor = fresh();
  const rows = records.map((e) => {
    const s = rng.range(1, M - 1);
    const part = rng.range(1, M - 1);
    const ct = fromBytes(encryptBytes(toBytes(e.value), s));
    return `${pool}[${e.slot}] = ${dec}(${quote(ct)}, (${part} + ${s - part}))`;
  });
  const prelude = parse(`local ${pool} = {}
 do
  local ${char}, ${byte}, ${concat}, ${floor} = string.char, string.byte, table.concat, math.floor
  local function ${dec}(${blob}, ${seed})
    local ${out} = {}
    for ${pos} = 1, #${blob} do
      local ${c} = ${byte}(${blob}, ${pos})
      ${seed} = (${seed} * ${A}) % ${M}
      ${out}[${pos}] = ${char}((${c} - ${floor}(${seed} / ${KDIV})) % 256)
      ${seed} = (${seed} + ${c} * ${FB}) % ${M}
    end
    return ${concat}(${out})
  end
  ${rows.join('\n  ')}
 end`).body;
  ast.body.unshift(...prelude);
  return { strings: entries.size, bytes: records.reduce((n, e) => n + e.value.length, 0) };
}
