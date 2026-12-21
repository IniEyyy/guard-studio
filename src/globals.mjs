import { id, str, index, assign } from './ast.mjs';

export function maskGlobals(ast) {
  let count = 0;
  const root = { parent: null, names: new Set() };
  const scope = (parent) => ({ parent, names: new Set() });
  const isBound = (s, name) => {
    for (let p = s; p; p = p.parent) if (p.names.has(name)) return true;
    return false;
  };
  const ref = (name) => {
    count++;
    return index(id('_ENV'), str(name));
  };
  function fn(n, s) {
    const inner = scope(s);
    if (n.identifier?.type === 'MemberExpression' && n.identifier.indexer === ':') inner.names.add('self');
    for (const p of n.parameters) if (p.type === 'Identifier') inner.names.add(p.name);
    body(n.body, inner);
  }
  function expr(n, s) {
    if (!n) return n;
    switch (n.type) {
      case 'Identifier':
        if (n.name === '_ENV' || isBound(s, n.name)) return n;
        return ref(n.name);
      case 'FunctionDeclaration':
        fn(n, s);
        return n;
      case 'MemberExpression':
        n.base = expr(n.base, s);
        return n;
      case 'TableKeyString':
        n.value = expr(n.value, s);
        return n;
      case 'GotoStatement':
      case 'LabelStatement':
        return n;
    }
    for (const [k, v] of Object.entries(n)) {
      if (k === 'range' || k === 'loc') continue;
      if (Array.isArray(v)) {
        for (let i = 0; i < v.length; i++) if (v[i]?.type) v[i] = expr(v[i], s);
      } else if (v?.type) n[k] = expr(v, s);
    }
    return n;
  }
  function target(n, s) {
    if (!n) return n;
    if (n.type === 'Identifier') {
      if (n.name === '_ENV' || isBound(s, n.name)) return n;
      return ref(n.name);
    }
    return expr(n, s);
  }
  function body(sts, s) {
    for (let i = 0; i < sts.length; i++) {
      const st = sts[i];
      switch (st.type) {
        case 'LocalStatement':
          st.init = st.init.map((n) => expr(n, s));
          for (const v of st.variables) if (v.type === 'Identifier') s.names.add(v.name);
          break;
        case 'AssignmentStatement':
          st.variables = st.variables.map((n) => target(n, s));
          st.init = st.init.map((n) => expr(n, s));
          break;
        case 'CallStatement':
          st.expression = expr(st.expression, s);
          break;
        case 'FunctionDeclaration':
          if (st.isLocal) {
            if (st.identifier?.type === 'Identifier') s.names.add(st.identifier.name);
            fn(st, s);
            break;
          }
          if (st.identifier?.type === 'Identifier' && isBound(s, st.identifier.name)) {
            fn(st, s);
            break;
          }
          {
            const named = st.identifier;
            fn(st, s);
            let lhs;
            if (named.type === 'Identifier') lhs = ref(named.name);
            else {
              lhs = expr(named, s);
              if (named.indexer === ':') {
                named.indexer = '.';
                st.parameters = [id('self'), ...st.parameters];
              }
            }
            sts[i] = assign([lhs], [{ type: 'FunctionDeclaration', parameters: st.parameters, body: st.body,
              isLocal: false, identifier: null }]);
          }
          break;
        case 'IfStatement':
          for (const cl of st.clauses) {
            if (cl.condition) cl.condition = expr(cl.condition, s);
            body(cl.body, scope(s));
          }
          break;
        case 'WhileStatement':
          st.condition = expr(st.condition, s);
          body(st.body, scope(s));
          break;
        case 'RepeatStatement': {
          const inner = scope(s);
          body(st.body, inner);
          st.condition = expr(st.condition, inner);
          break;
        }
        case 'ForNumericStatement': {
          st.start = expr(st.start, s); st.end = expr(st.end, s);
          if (st.step) st.step = expr(st.step, s);
          const inner = scope(s);
          if (st.variable?.type === 'Identifier') inner.names.add(st.variable.name);
          body(st.body, inner);
          break;
        }
        case 'ForGenericStatement': {
          st.iterators = st.iterators.map((n) => expr(n, s));
          const inner = scope(s);
          for (const v of st.variables) if (v.type === 'Identifier') inner.names.add(v.name);
          body(st.body, inner);
          break;
        }
        case 'DoStatement':
          body(st.body, scope(s));
          break;
        case 'ReturnStatement':
          st.arguments = st.arguments.map((n) => expr(n, s));
          break;
        default:
          break;
      }
    }
  }
  body(ast.body, root);
  return { globals: count };
}
