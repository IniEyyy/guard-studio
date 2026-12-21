import { walk, bin, num, id, local } from './ast.mjs';

function isFloatRaw(raw) {
  return /[.eEpP]/.test(raw);
}

function isIntegerRaw(raw) {
  return /^(?:\d+|0[xX][0-9a-fA-F]+)$/.test(raw);
}

export function encodeConstants(ast, rng, fresh) {
  const skip = new WeakSet();
  const plans = new Map();
  let intUses = 0, boolUses = 0, floatUses = 0;
  walk(ast, (n) => {
    if (n.type === 'BooleanLiteral') boolUses++;
    else if (n.type === 'NumericLiteral') {
      const raw = n.raw ?? String(n.value);
      if (isIntegerRaw(raw) && Number.isSafeInteger(n.value)) intUses++;
      else if (isFloatRaw(raw) && Number.isFinite(n.value)) plans.set(n, null);
    }
  });
  if (!intUses && !boolUses && !plans.size) return { constants: 0 };
  let intKey = null, floatKey = null;
  if (intUses || boolUses) intKey = rng.range(1, 0x3fffffff);
  if (plans.size) {
    for (let attempt = 0; attempt < 16; attempt++) {
      const candidate = rng.range(1, 512) + 0.5;
      let usable = 0;
      for (const node of plans.keys()) {
        const round = (node.value + candidate) - candidate;
        if (Object.is(round, node.value)) usable++;
      }
      if (usable) { floatKey = candidate; break; }
    }
  }
  let constants = 0;
  if (intKey !== null) {
    const ik = fresh();
    walk(ast, (n) => {
      if (skip.has(n)) return;
      if (n.type === 'NumericLiteral' && isIntegerRaw(n.raw ?? String(n.value)) && Number.isSafeInteger(n.value)) {
        const masked = Number(BigInt(n.value) ^ BigInt(intKey));
        const lit = num(masked);
        skip.add(lit);
        constants++;
        return bin('~', lit, id(ik));
      }
      if (n.type === 'BooleanLiteral') {
        constants++;
        return bin(n.value ? '==' : '~=', id(ik), id(ik));
      }
    });
    ast.body.unshift(local([id(ik)], [num(intKey)]));
  }
  if (floatKey !== null) {
    const fk = fresh();
    walk(ast, (n) => {
      if (skip.has(n)) return;
      if (n.type === 'NumericLiteral' && isFloatRaw(n.raw ?? String(n.value)) && Number.isFinite(n.value) &&
          Object.is((n.value + floatKey) - floatKey, n.value)) {
        const shifted = n.value + floatKey;
        const raw = /[.eE]/.test(String(shifted)) ? String(shifted) : `${shifted}.0`;
        const lit = num(shifted, raw);
        skip.add(lit);
        constants++;
        return bin('-', lit, id(fk));
      }
    });
    ast.body.unshift(local([id(fk)], [num(floatKey, String(floatKey))]));
  }
  return { constants };
}
