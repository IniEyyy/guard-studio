// AST constructors and a walker. luaparse nodes carry loc/range; synthesised
// nodes omit them, which the printer does not need.
export const id = (name) => ({ type: 'Identifier', name });
export const num = (value, raw) => ({ type: 'NumericLiteral', value, raw: raw ?? String(value) });
export const str = (value, raw) => ({ type: 'StringLiteral', value, raw });
export const bool = (value) => ({ type: 'BooleanLiteral', value, raw: String(value) });
export const nil_ = () => ({ type: 'NilLiteral', value: null, raw: 'nil' });
export const vararg = () => ({ type: 'VarargLiteral', value: '...', raw: '...' });
export const bin = (operator, left, right) => ({ type: 'BinaryExpression', operator, left, right });
export const log = (operator, left, right) => ({ type: 'LogicalExpression', operator, left, right });
export const un = (operator, argument) => ({ type: 'UnaryExpression', operator, argument });
export const index = (base, i) => ({ type: 'IndexExpression', base, index: i });
export const member = (base, name, indexer = '.') => ({ type: 'MemberExpression', base, identifier: id(name), indexer });
export const call = (base, args = []) => ({ type: 'CallExpression', base, arguments: args });
export const table = (fields = []) => ({ type: 'TableConstructorExpression', fields });
export const tkey = (key, value) => ({ type: 'TableKey', key, value });
export const tstr = (key, value) => ({ type: 'TableKeyString', key: id(key), value });
export const tval = (value) => ({ type: 'TableValue', value });
export const local = (variables, init = []) => ({ type: 'LocalStatement', variables, init });
export const assign = (variables, init) => ({ type: 'AssignmentStatement', variables, init });
export const exprStmt = (expression) => ({ type: 'CallStatement', expression });
export const ret = (args = []) => ({ type: 'ReturnStatement', arguments: args });
export const breakStmt = () => ({ type: 'BreakStatement' });
export const goto = (name) => ({ type: 'GotoStatement', label: id(name) });
export const label = (name) => ({ type: 'LabelStatement', label: id(name) });
export const doBlock = (body) => ({ type: 'DoStatement', body });
export const ifStmt = (clauses) => ({ type: 'IfStatement', clauses });
export const ifClause = (condition, body) => ({ type: 'IfClause', condition, body });
export const elseifClause = (condition, body) => ({ type: 'ElseifClause', condition, body });
export const elseClause = (body) => ({ type: 'ElseClause', body });
export const whileStmt = (condition, body) => ({ type: 'WhileStatement', condition, body });
export const repeatStmt = (condition, body) => ({ type: 'RepeatStatement', condition, body });
export const forNum = (variable, start, end, step, body) => ({ type: 'ForNumericStatement', variable, start, end, step, body });
export const forGen = (variables, iterators, body) => ({ type: 'ForGenericStatement', variables, iterators, body });
export const func = (parameters, body, isLocal = false, identifier = null) =>
  ({ type: 'FunctionDeclaration', parameters, body, isLocal, identifier });
export const chunk = (body) => ({ type: 'Chunk', body });

export const isFn = (n) => n && (n.type === 'FunctionDeclaration');

// Bodies that introduce a new local scope. `FunctionDeclaration` covers both the
// statement and the anonymous-expression form.
export function childBodies(node) {
  switch (node.type) {
    case 'Chunk':
    case 'DoStatement':
    case 'WhileStatement':
    case 'RepeatStatement':
    case 'ForNumericStatement':
    case 'ForGenericStatement':
    case 'FunctionDeclaration':
      return [node.body];
    case 'IfStatement':
      return node.clauses.map((c) => c.body);
    default:
      return [];
  }
}

// Depth-first walk. `fn` may return a replacement node, or `false` to skip children.
export function walk(node, fn, parent = null, key = null) {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) node[i] = walk(node[i], fn, node, i);
    return node;
  }
  if (!node.type) return node;
  const r = fn(node, parent, key);
  if (r === false) return node;
  if (r && r !== node) return walk(r, fn, parent, key);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'range' || k === 'type') continue;
    const v = node[k];
    if (v && typeof v === 'object') node[k] = walk(v, fn, node, k);
  }
  return node;
}

// Collect every function scope in first-appearance order, outermost first.
export function scopes(root) {
  const out = [];
  walk(root, (n) => { if (isFn(n)) out.push(n); });
  return out;
}