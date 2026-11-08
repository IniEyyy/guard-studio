import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { obfuscate } from './src/pipeline.mjs';

const help = `Guard: obfuscator lokal untuk sumber Lua 5.3 dan subset Lua 5.4.
Pemakaian: node guard.mjs input.lua -o output.lua [opsi]

  -o, --output FILE       Wajib. Berkas baru, tidak menimpa input/output yang ada.
  --profile fast         Rename local dan hapus komentar. Overhead runtime minimal.
  --profile balanced     Tambahkan masking string, decode sekali saat startup (bawaan).
  --flatten NAME[,NAME]  Dispatch fungsi pilihan. Hanya assignment, call, if, return.
  --seed TEXT            Build reproducible. Jika kosong, gunakan seed acak.
  --pretty               Pertahankan format multiline.
  --no-rename            Pertahankan nama local, misalnya untuk debugging.
  -h, --help             Tampilkan bantuan.

Tidak menjalankan input. Tidak mengirim data ke jaringan. Tidak memakai load/loadstring.
Bukan enkripsi kriptografis. Plaintext string tetap dapat diambil saat runtime.
Luau, local <const>/<close>, dan kode yang bergantung pada nama debug local belum didukung.
Flatten tidak cocok untuk fungsi panas. Belum terbukti lebih kuat dari VM komersial.
`;

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    output: { type: 'string', short: 'o' }, profile: { type: 'string', default: 'balanced' },
    flatten: { type: 'string' }, seed: { type: 'string' }, pretty: { type: 'boolean' },
    'no-rename': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help || !positionals.length) {
    console.log(help);
    if (!values.help) process.exitCode = 1;
  } else {
    if (positionals.length !== 1 || !values.output) throw new Error('Tentukan satu input dan -o output.lua');
    const input = path.resolve(positionals[0]), output = path.resolve(values.output);
    if (input.toLowerCase() === output.toLowerCase()) throw new Error('Output harus berbeda dari input');
    const seed = values.seed ?? randomBytes(16).toString('hex');
    const source = fs.readFileSync(input, 'latin1');
    const { code, stats } = obfuscate(source, { profile: values.profile, seed,
      pretty: values.pretty, rename: !values['no-rename'],
      flatten: values.flatten ? values.flatten.split(',').map((s) => s.trim()).filter(Boolean) : [],
    });
    fs.writeFileSync(output, code, { encoding: 'latin1', flag: 'wx' });
    console.log(JSON.stringify({ output, seed, ...stats }, null, 2));
  }
} catch (error) {
  console.error(`Guard: ${error.message}`);
  process.exitCode = 1;
}
