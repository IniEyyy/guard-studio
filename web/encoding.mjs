export const MAX_BYTES = 2 * 1024 * 1024;

export function latin1(bytes) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 8192) parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  return parts.join('');
}

export function encode(text, encoding = 'utf-8') {
  if (encoding === 'utf-8') return new TextEncoder().encode(text);
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 255) throw new Error('Berkas Latin-1 mengandung karakter baru di luar rentang byte. Gunakan escape Lua atau muat source UTF-8.');
  }
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

export function decodeFile(bytes) {
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' }; }
  catch { return { text: latin1(bytes), encoding: 'latin1' }; }
}

export function outputName(name) {
  const basename = name.split(/[\\/]/).at(-1).replace(/[^a-zA-Z0-9._-]/g, '_');
  return (basename.replace(/\.(lua|txt)$/i, '') || 'main') + '.guard.lua';
}
