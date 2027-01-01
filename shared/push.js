// Web Push without a library: VAPID (RFC 8292) and message encryption (RFC 8291, aes128gcm).
const enc = new TextEncoder();
export const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
export const un64 = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const EC = n => ({ name: n, namedCurve: 'P-256' });

// Only the browsers' own push services: the address comes from the client, so nothing else may be called.
const HOSTS = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;
export function goodSub(s) {
  try { const u = new URL(s.endpoint); return u.protocol === 'https:' && !u.port && HOSTS.test(u.hostname) && s.endpoint.length < 1000 && un64(s.keys.p256dh).length === 65 && un64(s.keys.auth).length === 16; } catch { return false; }
}
// Made once, on first use, and kept with the data.
export async function keys(db) {
  const get = () => db.prepare('SELECT pub, jwk FROM push_keys').first(), old = await get(); if (old) return old;
  const k = await crypto.subtle.generateKey(EC('ECDSA'), true, ['sign', 'verify']);
  await db.prepare('INSERT OR IGNORE INTO push_keys VALUES (1, ?, ?)').bind(b64(await crypto.subtle.exportKey('raw', k.publicKey)), JSON.stringify(await crypto.subtle.exportKey('jwk', k.privateKey))).run();
  return get();
}
async function hkdf(salt, ikm, info, n) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, n * 8));
}
export async function seal(sub, text) {
  const them = un64(sub.p256dh), me = await crypto.subtle.generateKey(EC('ECDH'), true, ['deriveBits']), pub = new Uint8Array(await crypto.subtle.exportKey('raw', me.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', them, EC('ECDH'), false, []) }, me.privateKey, 256));
  const ikm = await hkdf(un64(sub.auth), shared, cat(enc.encode('WebPush: info\0'), them, pub), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12) }, key, cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, 65]), pub, body);
}
export async function send(k, sub, note, ttl = 14400) {
  const part = o => b64(enc.encode(JSON.stringify(o)));
  const head = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://techroute-scripts.pages.dev' });
  const key = await crypto.subtle.importKey('jwk', JSON.parse(k.jwk), EC('ECDSA'), false, ['sign']);
  const sig = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head)));
  try {
    const r = await fetch(sub.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000), body: await seal(sub, JSON.stringify(note)), headers: { authorization: `vapid t=${head}.${sig}, k=${k.pub}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency: 'high' } });
    return r.status;
  } catch { return 0; }
}
