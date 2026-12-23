// Encrypts a PDF before it leaves this computer. docs/SEALED-PDF.md describes the format; the app
// reads it in core/data/.../sealed/SealedPdf.kt. Whatever changes here has to change there too.

export const CHUNK = 64 * 1024;
export const HEADER = 408;
const TAG = 16;
const CHUNKS_IN_PIECE = 128;
const MAGIC = [...'NOTEPDF'].map((c) => c.charCodeAt(0)).concat(1);

export const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Reads the public key. It can only lock, so it is no secret; the app has the key that opens. */
export async function readLock(publicKey) {
  const der = fromBase64(publicKey);
  const rsa = { name: 'RSA-OAEP', hash: 'SHA-256' };
  return {
    id: new Uint8Array(await crypto.subtle.digest('SHA-256', der)).slice(0, 8),
    key: await crypto.subtle.importKey('spki', der, rsa, false, ['encrypt']),
  };
}

export function sealedSize(size) {
  return HEADER + size + Math.ceil(size / CHUNK) * TAG;
}

/** Gives the sealed PDF in pieces of about 8 MB, so that a big one never has to fit in the memory. */
export async function* seal(pdf, lock) {
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt']);
  const header = await makeHeader(pdf.size, secret, lock);
  secret.fill(0);

  const chunks = Math.ceil(pdf.size / CHUNK);
  for (let first = 0; first < chunks; first += CHUNKS_IN_PIECE) {
    const last = Math.min(first + CHUNKS_IN_PIECE, chunks);
    const plain = await pdf.slice(first * CHUNK, last * CHUNK).arrayBuffer();
    const sealed = await Promise.all(Array.from({ length: last - first }, (_, i) =>
      crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: nonce(first + i), additionalData: header },
        key,
        new Uint8Array(plain, i * CHUNK, Math.min(CHUNK, plain.byteLength - i * CHUNK)),
      )));
    yield join(first === 0 ? [header, ...sealed] : sealed);
  }
}

async function makeHeader(size, secret, lock) {
  const header = new Uint8Array(HEADER);
  header.set(MAGIC, 0);
  header.set(lock.id, 8);
  header.set(new Uint8Array(await crypto.subtle.encrypt('RSA-OAEP', lock.key, secret)), 16);
  new DataView(header.buffer).setBigUint64(400, BigInt(size));
  return header;
}

/** Every chunk needs its own, and its number will do because every PDF has its own key. */
function nonce(chunk) {
  const bytes = new Uint8Array(12);
  new DataView(bytes.buffer).setUint32(8, chunk);
  return bytes;
}

function join(parts) {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let at = 0;
  for (const part of parts) {
    all.set(new Uint8Array(part), at);
    at += part.byteLength;
  }
  return all;
}
