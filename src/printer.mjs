// AST -> Lua source. Precedence-aware so the output re-parses to the same tree.

const PREC = {
  or: 1, and: 2,
  '<': 3, '>': 3, '<=': 3, '>=': 3, '~=': 3, '==': 3,
  '|': 4, '~': 5, '&': 6, '<<': 7, '>>': 7,
  '..': 8,
  '+': 9, '-': 9,
  '*': 10, '/': 10, '//': 10, '%': 10,
  '^': 12,
};
const RIGHT_ASSOC = new Set(['..', '^']);
const UNARY_PREC = 11;

function prec(node) {
  switch (node.type) {
    case 'BinaryExpression':
    case 'LogicalExpression':
      return PREC[node.operator];
    case 'UnaryExpression':
      return UNARY_PREC;
    default:
      return 100;
  }
}

const PREFIX_OK = new Set([
  'Identifier', 'MemberExpression', 'IndexExpression',
  'CallExpression', 'TableCallExpression', 'StringCallExpression',
]);

// luaparse is inconsistent here: CallExpression/TableCallExpression may hold an
// array in `arguments`, a single node in `arguments`, or a single node in `argument`.
export function callArgs(node) {
  if (Array.isArray(node.arguments)) return node.arguments;
  if (node.arguments) return [node.arguments];
  if (node.argument) return [node.argument];
  return [];
}

export function print(node, indent = '') {
  const out = [];
  emitChunk(node, indent, out);
  return out.join('');
}

function emitChunk(node, ind, out) {
  emitBody(node.body, ind, out);
}

function emitBody(body, ind, out) {
  for (const st of body) emitStatement(st, ind, out);
}

function emitStatement(st, ind, out) {
  switch (st.type) {
    case 'LocalStatement': {
      out.push(ind, 'local ', st.variables.map((v) => expr(v, 0)).join(', '));
      if (st.init && st.init.length) out.push(' = ', st.init.map((e) => expr(e, 0)).join(', '));
      out.push('\n');
      return;
    }
    case 'AssignmentStatement': {
      // A statement that begins with '(' can be glued onto the previous line by
      // Lua's grammar, so it gets an explicit separator.
      const lhs = st.variables.map((v) => expr(v, 0)).join(', ');
      if (lhs.startsWith('(')) out.push(ind, ';');
      else out.push(ind);
      out.push(lhs, ' = ', st.init.map((e) => expr(e, 0)).join(', '), '\n');
      return;
    }
    case 'CallStatement': {
      const e = expr(st.expression, 0);
      if (e.startsWith('(')) out.push(ind, ';');
      else out.push(ind);
      out.push(e, '\n');
      return;
    }
    case 'FunctionDeclaration': {
      out.push(ind);
      if (st.isLocal) out.push('local ');
      out.push('function ');
      if (st.identifier) out.push(expr(st.identifier, 0));
      out.push('(', st.parameters.map((p) => expr(p, 0)).join(', '), ')\n');
      emitBody(st.body, ind + '  ', out);
      out.push(ind, 'end\n');
      return;
    }
    case 'IfStatement': {
      st.clauses.forEach((cl, i) => {
        if (cl.type === 'IfClause') out.push(ind, 'if ', expr(cl.condition, 0), ' then\n');
        else if (cl.type === 'ElseifClause') out.push(ind, 'elseif ', expr(cl.condition, 0), ' then\n');
        else out.push(ind, 'else\n');
        emitBody(cl.body, ind + '  ', out);
      });
      out.push(ind, 'end\n');
      return;
    }
    case 'WhileStatement':
      out.push(ind, 'while ', expr(st.condition, 0), ' do\n');
      emitBody(st.body, ind + '  ', out);
      out.push(ind, 'end\n');
      return;
    case 'DoStatement':
      out.push(ind, 'do\n');
      emitBody(st.body, ind + '  ', out);
      out.push(ind, 'end\n');
      return;
    case 'RepeatStatement':
      out.push(ind, 'repeat\n');
      emitBody(st.body, ind + '  ', out);
      out.push(ind, 'until ', expr(st.condition, 0), '\n');
      return;
    case 'ForNumericStatement':
      out.push(ind, 'for ', expr(st.variable, 0), ' = ', expr(st.start, 0), ', ', expr(st.end, 0));
      if (st.step) out.push(', ', expr(st.step, 0));
      out.push(' do\n');
      emitBody(st.body, ind + '  ', out);
      out.push(ind, 'end\n');
      return;
    case 'ForGenericStatement':
      out.push(ind, 'for ', st.variables.map((v) => expr(v, 0)).join(', '), ' in ',
        st.iterators.map((e) => expr(e, 0)).join(', '), ' do\n');
      emitBody(st.body, ind + '  ', out);
      out.push(ind, 'end\n');
      return;
    case 'ReturnStatement':
      out.push(ind, 'return');
      if (st.arguments.length) out.push(' ', st.arguments.map((e) => expr(e, 0)).join(', '));
      out.push('\n');
      return;
    case 'BreakStatement':
      out.push(ind, 'break\n');
      return;
    case 'GotoStatement':
      out.push(ind, 'goto ', st.label.name, '\n');
      return;
    case 'LabelStatement':
      out.push(ind, '::', st.label.name, '::\n');
      return;
    default:
      throw new Error(`printer: unknown statement ${st.type}`);
  }
}

function expr(node, minPrec) {
  let s;
  switch (node.type) {
    case 'ParenthesizedExpression':
      return `(${expr(node.expression, 0)})`;
    case 'Identifier':
      return node.name;
    case 'NumericLiteral':
      return numLit(node);
    case 'StringLiteral':
      return strLit(node);
    case 'BooleanLiteral':
      return node.value ? 'true' : 'false';
    case 'NilLiteral':
      return 'nil';
    case 'VarargLiteral':
      return '...';
    case 'BinaryExpression':
    case 'LogicalExpression': {
      const p = PREC[node.operator];
      const rightAssoc = RIGHT_ASSOC.has(node.operator);
      const l = expr(node.left, rightAssoc ? p + 1 : p);
      const r = expr(node.right, rightAssoc ? p : p + 1);
      s = `${l} ${node.operator} ${r}`;
      return p < minPrec ? `(${s})` : s;
    }
    case 'UnaryExpression': {
      const a = expr(node.argument, UNARY_PREC);
      // "- -x" must keep the space or it becomes a Lua comment.
      const space = (/^[A-Za-z]/.test(node.operator) || (node.operator === '-' && a.startsWith('-'))) ? ' ' : '';
      s = `${node.operator}${space}${a}`;
      return UNARY_PREC < minPrec ? `(${s})` : s;
    }
    case 'MemberExpression': {
      const base = PREFIX_OK.has(node.base.type) ? expr(node.base, 0) : `(${expr(node.base, 0)})`;
      return `${base}${node.indexer}${node.identifier.name}`;
    }
    case 'IndexExpression': {
      const base = PREFIX_OK.has(node.base.type) ? expr(node.base, 0) : `(${expr(node.base, 0)})`;
      return `${base}[${expr(node.index, 0)}]`;
    }
    case 'CallExpression': {
      const base = PREFIX_OK.has(node.base.type) ? expr(node.base, 0) : `(${expr(node.base, 0)})`;
      return `${base}(${callArgs(node).map((a) => expr(a, 0)).join(', ')})`;
    }
    case 'TableCallExpression': {
      const base = PREFIX_OK.has(node.base.type) ? expr(node.base, 0) : `(${expr(node.base, 0)})`;
      return `${base}(${callArgs(node).map((a) => expr(a, 0)).join(', ')})`;
    }
    case 'StringCallExpression': {
      const base = PREFIX_OK.has(node.base.type) ? expr(node.base, 0) : `(${expr(node.base, 0)})`;
      return `${base}(${callArgs(node).map((a) => expr(a, 0)).join(', ')})`;
    }
    case 'TableConstructorExpression':
      return tableCtor(node);
    case 'FunctionDeclaration':
      return anonymousFunction(node);
    default:
      throw new Error(`printer: unknown expression ${node.type}`);
  }
}

function numLit(node) {
  // Preserve 64-bit integers and hexadecimal floats without a JS Number round trip.
  return node.raw ?? String(node.value);
}

function strLit(node) {
  if (typeof node.raw === 'string' && node.raw.length >= 2) {
    const q = node.raw[0];
    if ((q === '"' || q === "'" || q === '[') && node.raw.endsWith(q === '[' ? ']' : q)) return node.raw;
  }
  return quote(node.value);
}

export function quote(s) {
  let out = '"';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (c < 32 || c >= 127) out += `\\${String(c).padStart(3, '0')}`;
    else out += ch;
  }
  return out + '"';
}

function tableCtor(node) {
  if (!node.fields.length) return '{}';
  const parts = node.fields.map((f) => {
    if (f.type === 'TableKey') return `[${expr(f.key, 0)}] = ${expr(f.value, 0)}`;
    if (f.type === 'TableKeyString') return `${f.key.name} = ${expr(f.value, 0)}`;
    return expr(f.value, 0);
  });
  const oneLine = parts.join(', ');
  if (oneLine.length <= 72 && !oneLine.includes('\n')) return `{ ${oneLine} }`;
  return `{\n  ${parts.join(',\n  ')}\n}`;
}

function anonymousFunction(node) {
  const params = node.parameters.map((p) => expr(p, 0)).join(', ');
  const inner = [];
  emitBody(node.body, '  ', inner);
  return `function(${params})\n${inner.join('')}end`;
}