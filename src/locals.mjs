import { walk } from './ast.mjs';

export function checkLocalBudget(ast) {
  function check(count) {
    if (count > 200) throw new Error('Transformasi melewati batas 200 local Lua. Gunakan --profile fast atau kurangi parameter/local');
  }
  function body(sts, active) {
    check(active);
    for (const st of sts) {
      if (st.type === 'LocalStatement') active += st.variables.length;
      else if (st.type === 'FunctionDeclaration' && st.isLocal) active++;
      check(active);
      switch (st.type) {
        case 'IfStatement': for (const cl of st.clauses) body(cl.body, active); break;
        case 'WhileStatement':
        case 'RepeatStatement':
        case 'DoStatement': body(st.body, active); break;
        case 'ForNumericStatement': body(st.body, active + 4); break;
        // Lua 5.4 has four hidden generic-for locals, including the close value.
        case 'ForGenericStatement': body(st.body, active + 4 + st.variables.length); break;
      }
    }
  }
  body(ast.body, 0);
  walk(ast, (n) => {
    if (n.type === 'FunctionDeclaration') {
      const self = n.identifier?.type === 'MemberExpression' && n.identifier.indexer === ':' ? 1 : 0;
      body(n.body, n.parameters.filter((p) => p.type === 'Identifier').length + self);
    }
  });
}
