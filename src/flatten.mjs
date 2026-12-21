import { walk, id, num, bool, bin, local, assign, ifStmt, ifClause, elseClause,
  whileStmt, breakStmt } from './ast.mjs';

function functionName(n) {
  if (!n) return null;
  if (n.type === 'Identifier') return n.name;
  if (n.type === 'MemberExpression') return `${functionName(n.base)}${n.indexer}${n.identifier.name}`;
  return null;
}

export function flatten(ast, requested, rng, fresh) {
  if (!requested.length) return 0;
  const wanted = new Set(requested), matched = new Set();
  const selected = [];
  walk(ast, (n) => {
    if (n.type === 'FunctionDeclaration') {
      const name = functionName(n.identifier);
      if (wanted.has(name)) { selected.push({ n, name }); matched.add(name); }
    }
  });
  for (const name of wanted) if (!matched.has(name)) throw new Error(`Function not found: ${name}`);
  for (const { n, name } of selected) {
    for (const st of n.body) {
      walk(st, (child) => {
        if (child.type === 'FunctionDeclaration') throw new Error(`Flatten ${name}: nested functions are not supported yet`);
      });
    }
    const state = fresh(), nodes = [], used = new Set([0]);
    function add(body) {
      let value;
      do { value = rng.range(1000, 1000000); } while (used.has(value));
      used.add(value); nodes.push({ value, body });
      return value;
    }
    const jump = (value) => assign([id(state)], [num(value)]);
    function sequence(sts, next) {
      for (let i = sts.length - 1; i >= 0; i--) {
        const st = sts[i];
        switch (st.type) {
          case 'ReturnStatement': next = add([st]); break;
          case 'AssignmentStatement':
          case 'CallStatement': next = add([st, jump(next)]); break;
          case 'IfStatement': {
            const clauses = [];
            let hasElse = false;
            for (const cl of st.clauses) {
              const target = sequence(cl.body, next);
              if (cl.type === 'ElseClause') { clauses.push(elseClause([jump(target)])); hasElse = true; }
              else clauses.push({ ...cl, body: [jump(target)] });
            }
            if (!hasElse) clauses.push(elseClause([jump(next)]));
            next = add([ifStmt(clauses)]);
            break;
          }
          default: throw new Error(`Flatten ${name}: ${st.type} is not supported yet. Choose a function without locals, loops, or goto`);
        }
      }
      return next;
    }
    const start = sequence(n.body, 0);
    nodes.push({ value: 0, body: [breakStmt()] });
    const clauses = rng.shuffle(nodes).map((node, i) => ({
      ...ifClause(bin('==', id(state), num(node.value)), node.body),
      type: i === 0 ? 'IfClause' : 'ElseifClause',
    }));
    n.body = [local([id(state)], [num(start)]), whileStmt(bool(true), [ifStmt(clauses)])];
  }
  return selected.length;
}
