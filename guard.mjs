import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { obfuscate } from './src/pipeline.mjs';

const help = `Guard: local obfuscator for Lua 5.3 and Lua 5.4 subset source.
Usage: node guard.mjs input.lua -o output.lua [options]

  -o, --output FILE       Required. New file; never overwrites existing input/output.
  --profile fast          Rename locals and strip comments. Minimal runtime overhead.
  --profile balanced      Add string masking, decoded once at startup (default).
  --profile custom       Choose layers: rename locals by default; add the flags below.
  --mask-strings         Mask string literals when using --profile custom.
  --encode-numbers       Encode number and boolean literals when using --profile custom.
  --mask-globals         Route global access through _ENV when using --profile custom.
  --opaque-branches      Wrap function bodies in opaque branches when using --profile custom.
  --flatten NAME[,NAME]  Dispatch selected functions. Only assignment, call, if, and return.
  --seed TEXT             Reproducible build. Uses a random seed when omitted.
  --pretty                Keep multiline formatting.
  --no-rename             Keep local names, for example for debugging.
  -h, --help              Show this help.

Does not execute input. Does not send data over the network. Does not use load/loadstring.
Not cryptographic encryption. Plaintext strings can still be recovered at runtime.
Luau, local <const>/<close>, and code that depends on debug local names are not supported yet.
Flatten is unsuitable for hot functions. Not proven stronger than commercial VMs.
`;

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    output: { type: 'string', short: 'o' }, profile: { type: 'string', default: 'balanced' },
    flatten: { type: 'string' }, seed: { type: 'string' }, pretty: { type: 'boolean' },
    'mask-strings': { type: 'boolean' }, 'encode-numbers': { type: 'boolean' },
    'mask-globals': { type: 'boolean' }, 'opaque-branches': { type: 'boolean' },
    'no-rename': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help || !positionals.length) {
    console.log(help);
    if (!values.help) process.exitCode = 1;
  } else {
    if (positionals.length !== 1 || !values.output) throw new Error('Provide one input and -o output.lua');
    const input = path.resolve(positionals[0]), output = path.resolve(values.output);
    if (input.toLowerCase() === output.toLowerCase()) throw new Error('Output must differ from input');
    const seed = values.seed ?? randomBytes(16).toString('hex');
    const source = fs.readFileSync(input, 'latin1');
    const { code, stats } = obfuscate(source, { profile: values.profile, seed,
      pretty: values.pretty, rename: !values['no-rename'], maskStrings: values['mask-strings'],
      encodeNumbers: values['encode-numbers'], maskGlobals: values['mask-globals'],
      opaqueBranches: values['opaque-branches'],
      flatten: values.flatten ? values.flatten.split(',').map((s) => s.trim()).filter(Boolean) : [],
    });
    fs.writeFileSync(output, code, { encoding: 'latin1', flag: 'wx' });
    console.log(JSON.stringify({ output, seed, ...stats }, null, 2));
  }
} catch (error) {
  console.error(`Guard: ${error.message}`);
  process.exitCode = 1;
}
