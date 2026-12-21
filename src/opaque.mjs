import { walk, id, num, bin, local, ifStmt, ifClause, elseClause } from './ast.mjs';

function hasJump(body) {
  let found = false;
  const scan = (n) => {
    if (found || !n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) scan(x); return; }
    if (!n.type || n.type === 'FunctionDeclaration') return;
    if (n.type === 'GotoStatement' || n.type === 'LabelStatement') { found = true; return; }
    for (const k of Object.keys(n)) {
      if (k === 'loc' || k === 'range' || k === 'type') continue;
      const v = n[k];
      if (v && typeof v === 'object') scan(v);
    }
  };
  scan(body);
  return found;
}

export function addOpaqueBranches(ast, rng, fresh) {
  const targets = [];
  walk(ast, (n) => { if (n.type === 'FunctionDeclaration') targets.push(n); });
  let branches = 0;
  for (const fn of targets) {
    if (hasJump(fn.body)) continue;
    const key = fresh(), junk = fresh();
    const value = rng.range(1, 1000000);
    const condition = bin('==', id(key), id(key));
    const decoy = [local([id(junk)], [bin('+', id(key), num(1))])];
    fn.body = [local([id(key)], [num(value)]), ifStmt([ifClause(condition, fn.body), elseClause(decoy)])];
    branches++;
  }
  return { branches };
}
