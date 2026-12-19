/**
 * Client-side End-to-End Encryption (E2EE) using the browser Web Crypto API.
 * - Each user generates an ECDH P-256 keypair stored locally (private key never leaves device).
 * - Each chat thread creates a random 256-bit AES-GCM Conversation Key (CEK).
 * - The CEK is individually wrapped via ECDH + SHA-256 + AES-GCM for:
 *     (1) Sender
 *     (2) Recipient (if they have published a public key)
 *     (3) Administrator (when the admin public key is published)
 * - Only ciphertext + random 12-byte IV are ever sent to Cloud Firestore.
 */

export interface WrappedKeyEnvelope {
  /** Ephemeral ECDH P-256 public key (base64 raw/spki or JWK JSON string) */
  epk: string;
  /** Random 12-byte AES-GCM IV (base64) */
  iv: string;
  /** Encrypted raw 256-bit CEK bytes (base64) */
  ct: string;
}

const KEY_STORAGE_PREFIX = 'dl_e2ee_priv_v1_';
const PUB_STORAGE_PREFIX = 'dl_e2ee_pub_v1_';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function isWebCryptoAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.crypto?.subtle);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/**
 * Loads or generates a persistent ECDH P-256 keypair for the signed-in user.
 * The private key remains strictly on this device in localStorage and is never uploaded.
 */
export async function getOrCreateLocalKeyPair(uid: string): Promise<{
  publicJwk: string;
  privateKey: CryptoKey;
}> {
  const privStorageKey = `${KEY_STORAGE_PREFIX}${uid}`;
  const pubStorageKey = `${PUB_STORAGE_PREFIX}${uid}`;

  try {
    const savedPriv = window.localStorage.getItem(privStorageKey);
    const savedPub = window.localStorage.getItem(pubStorageKey);
    if (savedPriv && savedPub) {
      const privJwk = JSON.parse(savedPriv) as JsonWebKey;
      const privateKey = await window.crypto.subtle.importKey(
        'jwk',
        privJwk,
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveBits'],
      );
      return { publicJwk: savedPub, privateKey };
    }
  } catch {
    // Regenerate cleanly if stored key was corrupted
  }

  const pair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const pubJwkObj = await window.crypto.subtle.exportKey('jwk', pair.publicKey);
  const privJwkObj = await window.crypto.subtle.exportKey('jwk', pair.privateKey);
  const publicJwk = JSON.stringify(pubJwkObj);

  try {
    window.localStorage.setItem(privStorageKey, JSON.stringify(privJwkObj));
    window.localStorage.setItem(pubStorageKey, publicJwk);
  } catch {
    // Keep usable for session even if storage is restricted
  }

  return { publicJwk, privateKey: pair.privateKey };
}

/**
 * Generates a fresh random 256-bit AES-GCM Conversation Encryption Key (CEK).
 */
export async function generateConversationKey(): Promise<CryptoKey> {
  return window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Derives an AES-256-GCM wrapping key from an ECDH shared secret via SHA-256.
 */
async function deriveWrappingKey(
  privateKey: CryptoKey,
  peerPublicJwkStr: string,
): Promise<CryptoKey> {
  const peerJwk = JSON.parse(peerPublicJwkStr) as JsonWebKey;
  const peerPub = await window.crypto.subtle.importKey(
    'jwk',
    peerJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const sharedBits = await window.crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerPub },
    privateKey,
    256,
  );
  const hash = await window.crypto.subtle.digest('SHA-256', sharedBits);
  return window.crypto.subtle.importKey(
    'raw',
    hash,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Wraps the conversation AES-256-GCM key for a specific recipient's ECDH public key.
 */
export async function wrapConversationKeyForRecipient(
  cek: CryptoKey,
  recipientPublicJwk: string,
): Promise<WrappedKeyEnvelope> {
  const ephemeral = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const epkJwk = JSON.stringify(await window.crypto.subtle.exportKey('jwk', ephemeral.publicKey));
  const wrappingKey = await deriveWrappingKey(ephemeral.privateKey, recipientPublicJwk);
  const rawCek = new Uint8Array(await window.crypto.subtle.exportKey('raw', cek));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const ctBuf = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    wrappingKey,
    toArrayBuffer(rawCek),
  );
  return {
    epk: epkJwk,
    iv: toBase64(iv),
    ct: toBase64(new Uint8Array(ctBuf)),
  };
}

/**
 * Unwraps the conversation AES-256-GCM key using the local user's ECDH private key.
 */
export async function unwrapConversationKey(
  envelope: WrappedKeyEnvelope,
  myPrivateKey: CryptoKey,
): Promise<CryptoKey> {
  const wrappingKey = await deriveWrappingKey(myPrivateKey, envelope.epk);
  const iv = fromBase64(envelope.iv);
  const ct = fromBase64(envelope.ct);
  const rawCek = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    wrappingKey,
    toArrayBuffer(ct),
  );
  return window.crypto.subtle.importKey(
    'raw',
    rawCek,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Encrypts a UTF-8 plaintext message using AES-256-GCM with a fresh random 12-byte IV.
 */
export async function encryptMessageText(
  plaintext: string,
  cek: CryptoKey,
): Promise<{ ciphertext: string; iv: string }> {
  const encoded = new TextEncoder().encode(plaintext);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const ctBuf = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    cek,
    toArrayBuffer(encoded),
  );
  return {
    ciphertext: toBase64(new Uint8Array(ctBuf)),
    iv: toBase64(iv),
  };
}

/**
 * Decrypts a ciphertext message using the unwrapped AES-256-GCM conversation key.
 */
export async function decryptMessageText(
  ciphertext: string,
  ivBase64: string,
  cek: CryptoKey,
): Promise<string> {
  const iv = fromBase64(ivBase64);
  const ct = fromBase64(ciphertext);
  const plainBuf = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    cek,
    toArrayBuffer(ct),
  );
  return new TextDecoder().decode(plainBuf);
}

/**
 * Produces a short 8-char hex verification fingerprint of the conversation AES key.
 */
export async function getKeyFingerprint(cek: CryptoKey): Promise<string> {
  const raw = await window.crypto.subtle.exportKey('raw', cek);
  const digest = new Uint8Array(await window.crypto.subtle.digest('SHA-256', raw));
  return Array.from(digest.slice(0, 4))
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
}

/**
 * Builds a deterministic sorted thread document ID between two user IDs.
 */
export function buildThreadId(uidA: string, uidB: string): string {
  const safe = (v: string) => v.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const [first, second] = [safe(uidA), safe(uidB)].sort();
  return `THR-${first}__${second}`.slice(0, 120);
}
