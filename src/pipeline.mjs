import { parse, tokens } from './parser.mjs';
import { print } from './printer.mjs';
import { makeRng } from './rng.mjs';
import { nameFactory, rename } from './names.mjs';
import { protectStrings } from './strings.mjs';
import { flatten } from './flatten.mjs';
import { checkLocalBudget } from './locals.mjs';

export function obfuscate(source, options = {}) {
  const profile = options.profile ?? 'balanced';
  if (!['fast', 'balanced'].includes(profile)) throw new Error('Profil harus fast atau balanced');
  const ast = parse(source);
  const rng = makeRng(options.seed ?? 'test');
  const fresh = nameFactory(ast, rng);
  const flattened = flatten(ast, options.flatten ?? [], rng, fresh);
  const renamed = options.rename === false ? 0 : rename(ast, fresh);
  const strings = profile === 'balanced' ? protectStrings(ast, rng, fresh) : { strings: 0, bytes: 0 };
  checkLocalBudget(ast);
  let code = print(ast);
  if (!options.pretty) code = tokens(code).map((t) => code.slice(...t.range)).join(' ') + '\n';
  parse(code);
  return { code, stats: { profile, renamed, strings: strings.strings, stringBytes: strings.bytes,
    flattened, inputBytes: source.length, outputBytes: code.length } };
}
