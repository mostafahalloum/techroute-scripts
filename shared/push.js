// Web Push without a library: VAPID (RFC 8292) and message encryption (RFC 8291, aes128gcm).
const encoder = new TextEncoder();
export const toBase64Url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
export const fromBase64Url = (text) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (character) =>
    character.charCodeAt(0),
  );
const concatBytes = (...chunks) => {
  const joined = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  return joined;
};
const ecKeyType = (name) => ({ name, namedCurve: 'P-256' });

// Only the browsers' own push services: the address comes from the client, so nothing else may be called.
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;

export function isValidSubscription(subscription) {
  try {
    const address = new URL(subscription.endpoint);
    return (
      address.protocol === 'https:' &&
      !address.port &&
      PUSH_HOSTS.test(address.hostname) &&
      subscription.endpoint.length < 1000 &&
      fromBase64Url(subscription.keys.p256dh).length === 65 &&
      fromBase64Url(subscription.keys.auth).length === 16
    );
  } catch {
    return false;
  }
}

// Made once, on first use, and kept with the data.
export async function getVapidKeys(db) {
  const readKeys = () => db.prepare('SELECT pub, jwk FROM push_keys').first();
  const existing = await readKeys();
  if (existing) return existing;
  const keyPair = await crypto.subtle.generateKey(ecKeyType('ECDSA'), true, ['sign', 'verify']);
  await db
    .prepare('INSERT OR IGNORE INTO push_keys VALUES (1, ?, ?)')
    .bind(
      toBase64Url(await crypto.subtle.exportKey('raw', keyPair.publicKey)),
      JSON.stringify(await crypto.subtle.exportKey('jwk', keyPair.privateKey)),
    )
    .run();
  return readKeys();
}

async function deriveKey(salt, secret, info, byteCount) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, byteCount * 8),
  );
}

// Only the receiving browser can read the message, not the push service.
export async function encryptMessage(subscription, text) {
  const theirPublicKey = fromBase64Url(subscription.p256dh);
  const ourKeyPair = await crypto.subtle.generateKey(ecKeyType('ECDH'), true, ['deriveBits']);
  const ourPublicKey = new Uint8Array(await crypto.subtle.exportKey('raw', ourKeyPair.publicKey));
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'ECDH',
        public: await crypto.subtle.importKey('raw', theirPublicKey, ecKeyType('ECDH'), false, []),
      },
      ourKeyPair.privateKey,
      256,
    ),
  );
  const inputKey = await deriveKey(
    fromBase64Url(subscription.auth),
    sharedSecret,
    concatBytes(encoder.encode('WebPush: info\0'), theirPublicKey, ourPublicKey),
    32,
  );
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const messageKey = await crypto.subtle.importKey(
    'raw',
    await deriveKey(salt, inputKey, encoder.encode('Content-Encoding: aes128gcm\0'), 16),
    'AES-GCM',
    false,
    ['encrypt'],
  );
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: await deriveKey(salt, inputKey, encoder.encode('Content-Encoding: nonce\0'), 12),
      },
      messageKey,
      concatBytes(encoder.encode(text), new Uint8Array([2])),
    ),
  );
  return concatBytes(salt, new Uint8Array([0, 0, 16, 0, 65]), ourPublicKey, encrypted);
}

export async function sendPush(vapidKeys, subscription, notification, secondsToLive = 14400) {
  const encodePart = (value) => toBase64Url(encoder.encode(JSON.stringify(value)));
  const unsignedToken =
    encodePart({ typ: 'JWT', alg: 'ES256' }) +
    '.' +
    encodePart({
      aud: new URL(subscription.endpoint).origin,
      exp: Math.floor(Date.now() / 1000) + 43200,
      sub: 'https://techroute-scripts.pages.dev',
    });
  const signingKey = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(vapidKeys.jwk),
    ecKeyType('ECDSA'),
    false,
    ['sign'],
  );
  const signature = toBase64Url(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signingKey, encoder.encode(unsignedToken)),
  );
  try {
    const response = await fetch(subscription.endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      body: await encryptMessage(subscription, JSON.stringify(notification)),
      headers: {
        authorization: `vapid t=${unsignedToken}.${signature}, k=${vapidKeys.pub}`,
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: String(secondsToLive),
        urgency: 'high',
      },
    });
    return response.status;
  } catch {
    return 0;
  }
}
