import { walk } from './ast.mjs';

export function nameFactory(ast, rng) {
  const used = new Set(['_ENV', 'self', 'and', 'break', 'do', 'else', 'elseif', 'end', 'false',
    'for', 'function', 'goto', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return',
    'then', 'true', 'until', 'while']);
  walk(ast, (n) => { if (n.type === 'Identifier') used.add(n.name); });
  return () => {
    let name;
    do { name = rng.identifier(8); } while (used.has(name));
    used.add(name);
    return name;
  };
}

export function rename(ast, fresh) {
  let count = 0;
  const root = { parent: null, names: new Map() };
  const scope = (parent) => ({ parent, names: new Map() });
  const resolve = (s, name) => {
    for (let p = s; p; p = p.parent) if (p.names.has(name)) return p.names.get(name);
    return name;
  };
  function declare(n, s) {
    const original = n.name;
    const replacement = original === '_ENV' ? original : fresh();
    if (replacement !== original) count++;
    s.names.set(original, replacement);
    n.name = replacement;
  }
  function fn(n, s) {
    const inner = scope(s);
    if (n.identifier?.type === 'MemberExpression' && n.identifier.indexer === ':') {
      inner.names.set('self', 'self');
    }
    for (const p of n.parameters) if (p.type === 'Identifier') declare(p, inner);
    body(n.body, inner);
  }
  function expr(n, s) {
    if (!n) return;
    switch (n.type) {
      case 'Identifier': n.name = resolve(s, n.name); return;
      case 'FunctionDeclaration': fn(n, s); return;
      case 'MemberExpression': expr(n.base, s); return;
      case 'TableKeyString': expr(n.value, s); return;
      case 'GotoStatement':
      case 'LabelStatement': return;
    }
    for (const [k, v] of Object.entries(n)) {
      if (k === 'range' || k === 'loc') continue;
      if (Array.isArray(v)) v.forEach((x) => { if (x?.type) expr(x, s); });
      else if (v?.type) expr(v, s);
    }
  }
  function body(sts, s) {
    for (const st of sts) {
      switch (st.type) {
        case 'LocalStatement':
          st.init.forEach((n) => expr(n, s));
          st.variables.forEach((n) => declare(n, s));
          break;
        case 'FunctionDeclaration':
          if (st.isLocal) declare(st.identifier, s);
          else expr(st.identifier, s);
          fn(st, s);
          break;
        case 'IfStatement':
          for (const cl of st.clauses) {
            expr(cl.condition, s);
            body(cl.body, scope(s));
          }
          break;
        case 'WhileStatement':
          expr(st.condition, s);
          body(st.body, scope(s));
          break;
        case 'RepeatStatement': {
          const inner = scope(s);
          body(st.body, inner);
          expr(st.condition, inner);
          break;
        }
        case 'ForNumericStatement': {
          expr(st.start, s); expr(st.end, s); expr(st.step, s);
          const inner = scope(s);
          declare(st.variable, inner);
          body(st.body, inner);
          break;
        }
        case 'ForGenericStatement': {
          st.iterators.forEach((n) => expr(n, s));
          const inner = scope(s);
          st.variables.forEach((n) => declare(n, inner));
          body(st.body, inner);
          break;
        }
        case 'DoStatement': body(st.body, scope(s)); break;
        default: expr(st, s);
      }
    }
  }
  body(ast.body, root);
  return count;
}
