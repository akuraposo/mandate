/**
 * Browser-side P-256 (secp256r1) co-signing helpers.
 * The private key is generated via crypto.subtle as NON-EXTRACTABLE: it can sign,
 * but its bytes can never be read by JS, the server, or the agent.
 */

export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.replace(/^0x/i, "");
  if (clean.length % 2 !== 0 || /[^0-9a-f]/i.test(clean)) throw new Error("Invalid hex");
  const out = new Uint8Array(new ArrayBuffer(clean.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToHex(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < u.length; i++) s += u[i].toString(16).padStart(2, "0");
  return s;
}

function utf8(s: string): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder().encode(s);
  const out = new Uint8Array(new ArrayBuffer(enc.length));
  out.set(enc);
  return out;
}

/** hex(SHA-256(utf8(unsignedHex.join("|")))) — the digest convention agreed with the backend. */
export async function payloadDigestHex(unsignedHexes: string[]): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", utf8(unsignedHexes.join("|")));
  return bytesToHex(digest);
}

/* ───────────── raw r||s  <->  ASN.1 DER ───────────── */

function derInt(raw: Uint8Array): Uint8Array {
  let i = 0;
  while (i < raw.length - 1 && raw[i] === 0) i++;
  let v = raw.slice(i);
  if (v[0] & 0x80) {
    const padded = new Uint8Array(new ArrayBuffer(v.length + 1));
    padded.set(v, 1);
    v = padded;
  }
  const out = new Uint8Array(new ArrayBuffer(v.length + 2));
  out[0] = 0x02;
  out[1] = v.length;
  out.set(v, 2);
  return out;
}

export function rawSigToDerHex(raw: ArrayBuffer): string {
  const u = new Uint8Array(raw);
  if (u.length !== 64) throw new Error("Expected 64-byte raw P-256 signature");
  const r = derInt(u.slice(0, 32));
  const s = derInt(u.slice(32));
  const body = new Uint8Array(new ArrayBuffer(r.length + s.length));
  body.set(r, 0);
  body.set(s, r.length);
  // P-256 body is always < 128 bytes → short-form length
  const out = new Uint8Array(new ArrayBuffer(body.length + 2));
  out[0] = 0x30;
  out[1] = body.length;
  out.set(body, 2);
  return bytesToHex(out);
}

export function derHexToRawSig(derHex: string): Uint8Array<ArrayBuffer> {
  const der = hexToBytes(derHex);
  if (der[0] !== 0x30) throw new Error("Not a DER SEQUENCE");
  let off = 2;
  if (der[1] & 0x80) off = 2 + (der[1] & 0x7f);
  const readInt = (): Uint8Array => {
    if (der[off] !== 0x02) throw new Error("Expected DER INTEGER");
    const len = der[off + 1];
    let v = der.slice(off + 2, off + 2 + len);
    off += 2 + len;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) throw new Error("Integer too large");
    const padded = new Uint8Array(new ArrayBuffer(32));
    padded.set(v, 32 - v.length);
    return padded;
  };
  const r = readInt();
  const s = readInt();
  const out = new Uint8Array(new ArrayBuffer(64));
  out.set(r, 0);
  out.set(s, 32);
  return out;
}

/* ───────────── keypair / sign / verify ───────────── */

export interface BrowserKey {
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  publicKeyHex: string; // uncompressed "04" + X + Y
  createdAt: string;
}

export async function generateBrowserKey(): Promise<BrowserKey> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, [
    "sign",
    "verify",
  ]);
  const raw = await crypto.subtle.exportKey("raw", pair.publicKey);
  return {
    privateKey: pair.privateKey,
    publicKey: pair.publicKey,
    publicKeyHex: bytesToHex(raw),
    createdAt: new Date().toISOString(),
  };
}

export async function signDigest(key: BrowserKey, digestHex: string): Promise<string> {
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key.privateKey,
    hexToBytes(digestHex),
  );
  return rawSigToDerHex(sig);
}

export interface VerifyOutcome {
  ok: boolean;
  ms: number;
  error?: string;
}

/** Real crypto.subtle.verify against the registered public key — runs in front of the judge. */
export async function verifyDigestSignature(
  publicKeyHex: string,
  digestHex: string,
  signatureDerHex: string,
  rawPayload?: string,
): Promise<VerifyOutcome> {
  const t0 = performance.now();
  try {
    const pub = await crypto.subtle.importKey(
      "raw",
      hexToBytes(publicKeyHex),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const dataBytes = rawPayload ? utf8(rawPayload) : hexToBytes(digestHex);
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pub,
      derHexToRawSig(signatureDerHex),
      dataBytes,
    );
    return { ok, ms: performance.now() - t0 };
  } catch (e) {
    return { ok: false, ms: performance.now() - t0, error: e instanceof Error ? e.message : "verify failed" };
  }
}
