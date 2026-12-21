import { parse, tokens } from './parser.mjs';
import { print } from './printer.mjs';
import { makeRng } from './rng.mjs';
import { nameFactory, rename } from './names.mjs';
import { protectStrings } from './strings.mjs';
import { maskGlobals } from './globals.mjs';
import { encodeConstants } from './constants.mjs';
import { addOpaqueBranches } from './opaque.mjs';
import { flatten } from './flatten.mjs';
import { checkLocalBudget } from './locals.mjs';

export function obfuscate(source, options = {}) {
  const profile = options.profile ?? 'balanced';
  if (!['fast', 'balanced', 'custom'].includes(profile)) throw new Error('Profile must be fast, balanced, or custom');
  const ast = parse(source);
  const rng = makeRng(options.seed ?? 'test');
  const fresh = nameFactory(ast, rng);
  const flattened = flatten(ast, options.flatten ?? [], rng, fresh);
  const renamed = options.rename === false ? 0 : rename(ast, fresh);
  const custom = profile === 'custom';
  const maskedGlobals = custom && options.maskGlobals === true ? maskGlobals(ast) : { globals: 0 };
  const constants = custom && options.encodeNumbers === true ? encodeConstants(ast, rng, fresh) : { constants: 0 };
  const opaque = custom && options.opaqueBranches === true ? addOpaqueBranches(ast, rng, fresh) : { branches: 0 };
  const maskStrings = profile === 'balanced' || (custom && options.maskStrings === true);
  const strings = maskStrings ? protectStrings(ast, rng, fresh) : { strings: 0, bytes: 0 };
  checkLocalBudget(ast);
  let code = print(ast);
  if (!options.pretty) code = tokens(code).map((t) => code.slice(...t.range)).join(' ') + '\n';
  parse(code);
  return { code, stats: { profile, renamed, strings: strings.strings, stringBytes: strings.bytes,
    globals: maskedGlobals.globals, constants: constants.constants, branches: opaque.branches,
    flattened, inputBytes: source.length, outputBytes: code.length } };
}
