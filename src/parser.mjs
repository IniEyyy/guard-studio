import luaparse from 'luaparse';

const options = { luaVersion: '5.3', encodingMode: 'pseudo-latin1', ranges: true, comments: false };
const calls = new Set(['CallExpression', 'TableCallExpression', 'StringCallExpression', 'VarargLiteral']);

export function tokens(src) {
  const input = src.replace(/^#![^\r\n]*/, (line) => ' '.repeat(line.length));
  const lexer = luaparse.parse(input, { ...options, wait: true });
  const out = [];
  for (let t = lexer.lex(); t.type !== luaparse.tokenTypes.EOF; t = lexer.lex()) out.push(t);
  return out;
}

export function parse(src) {
  const grouped = new Set();
  const ts = tokens(src), stack = [];
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    if (t.type !== luaparse.tokenTypes.Punctuator) continue;
    if (t.value === '(') {
      const p = ts[i - 1];
      const suffix = p && (p.type === luaparse.tokenTypes.Identifier ||
        p.type === luaparse.tokenTypes.StringLiteral || p.value === 'function' ||
        [')', ']', '}'].includes(p.value));
      stack.push({ i, group: !suffix });
    } else if (t.value === ')') {
      const open = stack.pop();
      if (open?.group && i > open.i + 1) {
        grouped.add(`${ts[open.i + 1].range[0]}:${ts[i - 1].range[1]}`);
      }
    }
  }
  const ast = luaparse.parse(src, options);
  function preserve(node) {
    if (Array.isArray(node)) return node.map(preserve);
    if (!node || typeof node !== 'object' || !node.type) return node;
    for (const k of Object.keys(node)) {
      if (k !== 'range' && typeof node[k] === 'object') node[k] = preserve(node[k]);
    }
    if (node.type === 'StringLiteral' && node.raw.startsWith('[')) {
      node.value = node.value.replace(/\r\n|\n\r|\r/g, '\n');
    }
    // Parentheses truncate Lua multiple returns even though luaparse drops them.
    if (calls.has(node.type) && grouped.has(node.range?.join(':'))) {
      return { type: 'ParenthesizedExpression', expression: node };
    }
    return node;
  }
  return preserve(ast);
}
