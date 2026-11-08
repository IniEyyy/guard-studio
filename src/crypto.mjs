export const M = 2147483647;
export const A = 48271;
export const KDIV = 8388608;
export const FB = 65599;

// Reversible string masking, not cryptographic confidentiality on the client.
export function encryptBytes(plain, seed) {
  const ct = new Uint8Array(plain.length);
  let state = seed;
  for (let i = 0; i < plain.length; i++) {
    state = (state * A) % M;
    const k = Math.floor(state / KDIV);
    ct[i] = (plain[i] + k) & 0xff;
    state = (state + ct[i] * FB) % M;
  }
  return ct;
}

export function decryptBytes(cipher, seed) {
  const pt = new Uint8Array(cipher.length);
  let state = seed;
  for (let i = 0; i < cipher.length; i++) {
    state = (state * A) % M;
    const k = Math.floor(state / KDIV);
    pt[i] = ((cipher[i] - k) % 256 + 256) % 256;
    state = (state + cipher[i] * FB) % M;
  }
  return pt;
}

export const toBytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
export const fromBytes = (b) => Array.from(b, (c) => String.fromCharCode(c)).join('');
