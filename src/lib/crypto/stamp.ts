import {
  ECDH,
  createECDH,
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
  type KeyObject,
} from "node:crypto";

const SPKI_P256_PREFIX = Buffer.from(
  "3059301306072a8648ce3d020106082a8648ce3d030107034200",
  "hex",
);

const DEMO_SIGNER_SEED = "mandate-turnkey-preview-p256-autonomous-signer-v1";

export interface SignerKeyPair {
  privateKeyHex: string;
  publicKeyCompressedHex: string;
  publicKeyUncompressedHex: string;
  isDemoKey: boolean;
}

export interface TurnkeyStampResult {
  scheme: "SIGNATURE_SCHEME_TK_API_P256";
  publicKeyCompressedHex: string;
  publicKeyUncompressedHex: string;
  signatureDerHex: string;
  stampHeaderB64Url: string;
}

function stripHexPrefix(hex: string): string {
  return hex.trim().replace(/^0x/i, "").toLowerCase();
}

function deriveDeterministicDemoPrivateKeyHex(): string {
  const digest = createHash("sha256").update(DEMO_SIGNER_SEED, "utf8").digest();
  // Validate on prime256v1 (P-256)
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(digest);
  return digest.toString("hex");
}

/**
 * Returns the configured autonomous capped signer keypair, or a deterministic
 * ephemeral P-256 keypair in Preview Mode so every demo signature is real and verifiable.
 */
export function getAutonomousSignerKeyPair(): SignerKeyPair {
  const envPriv = process.env.TM_SIGNER_PRIVATE_KEY_HEX?.trim();
  const isDemoKey = !envPriv;
  const privateKeyHex = envPriv ? stripHexPrefix(envPriv) : deriveDeterministicDemoPrivateKeyHex();

  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(Buffer.from(privateKeyHex, "hex"));

  return {
    privateKeyHex,
    publicKeyCompressedHex: ecdh.getPublicKey("hex", "compressed"),
    publicKeyUncompressedHex: ecdh.getPublicKey("hex", "uncompressed"),
    isDemoKey,
  };
}

export function compressedToUncompressedHex(pubHex: string): string {
  const clean = stripHexPrefix(pubHex);
  if (clean.length === 130 && clean.startsWith("04")) {
    return clean;
  }
  if (clean.length === 66 && (clean.startsWith("02") || clean.startsWith("03"))) {
    return ECDH.convertKey(
      Buffer.from(clean, "hex"),
      "prime256v1",
      undefined,
      "hex",
      "uncompressed",
    ) as string;
  }
  throw new Error("Invalid P-256 public key hex length/prefix");
}

export function uncompressedToCompressedHex(pubHex: string): string {
  const clean = stripHexPrefix(pubHex);
  if (clean.length === 66 && (clean.startsWith("02") || clean.startsWith("03"))) {
    return clean;
  }
  if (clean.length === 130 && clean.startsWith("04")) {
    return ECDH.convertKey(
      Buffer.from(clean, "hex"),
      "prime256v1",
      undefined,
      "hex",
      "compressed",
    ) as string;
  }
  throw new Error("Invalid P-256 public key hex length/prefix");
}

function privateKeyFromHex(privateKeyHex: string): {
  key: KeyObject;
  publicKeyCompressedHex: string;
  publicKeyUncompressedHex: string;
} {
  const cleanPriv = stripHexPrefix(privateKeyHex);
  const privBuf = Buffer.from(cleanPriv, "hex");
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(privBuf);
  const point = ecdh.getPublicKey(); // 0x04 || x || y

  const key = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      d: privBuf.toString("base64url"),
      x: point.subarray(1, 33).toString("base64url"),
      y: point.subarray(33, 65).toString("base64url"),
    },
  });

  return {
    key,
    publicKeyCompressedHex: ecdh.getPublicKey("hex", "compressed"),
    publicKeyUncompressedHex: point.toString("hex"),
  };
}

/**
 * Computes sha256(utf8(unsignedHexes.join("|"))) lowercase hex (no 0x),
 * matching the browser WebCrypto co-sign convention.
 */
export function computePayloadDigestHex(unsignedHexes: string[]): string {
  return createHash("sha256")
    .update(Buffer.from(unsignedHexes.join("|"), "utf8"))
    .digest("hex");
}

/**
 * Encodes a Turnkey SIGNATURE_SCHEME_TK_API_P256 X-Stamp base64url JSON envelope.
 */
export function buildTurnkeyStampFromDer(
  publicKeyHex: string,
  signatureDerHex: string,
): string {
  const compressed = uncompressedToCompressedHex(publicKeyHex);
  const cleanSig = stripHexPrefix(signatureDerHex);
  const payload = JSON.stringify({
    publicKey: compressed,
    signature: cleanSig,
    scheme: "SIGNATURE_SCHEME_TK_API_P256",
  });
  return Buffer.from(payload, "utf8").toString("base64url");
}

/**
 * True Markets Gateway stamper: signs the raw UTF-8 payload string with ECDSA P-256 + SHA-256
 * (ASN.1 DER hex) and wraps it in a base64url SIGNATURE_SCHEME_TK_API_P256 X-Stamp.
 */
export function stampTurnkeyPayload(
  payload: string,
  privateKeyHex?: string,
): TurnkeyStampResult {
  const kp = privateKeyHex ? null : getAutonomousSignerKeyPair();
  const { key, publicKeyCompressedHex, publicKeyUncompressedHex } = privateKeyFromHex(
    privateKeyHex ?? kp!.privateKeyHex,
  );

  const signatureDerHex = sign("sha256", Buffer.from(payload, "utf8"), {
    key,
    dsaEncoding: "der",
  }).toString("hex");

  const stampHeaderB64Url = buildTurnkeyStampFromDer(
    publicKeyCompressedHex,
    signatureDerHex,
  );

  return {
    scheme: "SIGNATURE_SCHEME_TK_API_P256",
    publicKeyCompressedHex,
    publicKeyUncompressedHex,
    signatureDerHex,
    stampHeaderB64Url,
  };
}

/**
 * Signs the 32-byte raw digest (decoded from payloadDigestHex) with ECDSA-SHA256 DER,
 * matching WebCrypto crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, digestBytes).
 */
export function signPayloadDigest(
  payloadDigestHex: string,
  privateKeyHex?: string,
): TurnkeyStampResult {
  const kp = privateKeyHex ? null : getAutonomousSignerKeyPair();
  const { key, publicKeyCompressedHex, publicKeyUncompressedHex } = privateKeyFromHex(
    privateKeyHex ?? kp!.privateKeyHex,
  );

  const digestBytes = Buffer.from(stripHexPrefix(payloadDigestHex), "hex");
  const signatureDerHex = sign("sha256", digestBytes, {
    key,
    dsaEncoding: "der",
  }).toString("hex");

  const stampHeaderB64Url = buildTurnkeyStampFromDer(
    publicKeyCompressedHex,
    signatureDerHex,
  );

  return {
    scheme: "SIGNATURE_SCHEME_TK_API_P256",
    publicKeyCompressedHex,
    publicKeyUncompressedHex,
    signatureDerHex,
    stampHeaderB64Url,
  };
}

/**
 * Server-side ASN.1 DER P-256 signature verification against a 32-byte payload digest.
 * Accepts either uncompressed (04 + 64 bytes) or compressed (02/03 + 32 bytes) public keys.
 */
export function verifyDerSignature(
  publicKeyHex: string,
  payloadDigestHex: string,
  signatureDerHex: string,
): boolean {
  try {
    const uncompressedHex = compressedToUncompressedHex(publicKeyHex);
    const rawPub = Buffer.from(uncompressedHex, "hex");
    if (rawPub.length !== 65 || rawPub[0] !== 0x04) {
      return false;
    }

    const cleanDigest = stripHexPrefix(payloadDigestHex);
    const cleanSig = stripHexPrefix(signatureDerHex);
    if (!cleanDigest || !cleanSig || cleanSig === "00") {
      return false;
    }

    const spkiKey = createPublicKey({
      key: Buffer.concat([SPKI_P256_PREFIX, rawPub]),
      format: "der",
      type: "spki",
    });

    return verify(
      "sha256",
      Buffer.from(cleanDigest, "hex"),
      { key: spkiKey, dsaEncoding: "der" },
      Buffer.from(cleanSig, "hex"),
    );
  } catch {
    return false;
  }
}

/**
 * Signs the True Markets Gateway Organization API Key challenge `{key_id}.{timestamp}`
 * with ES256 (ECDSA P-256 + SHA-256, IEEE P1363 r||s base64url).
 * Supports PEM (including escaped \\n), JWK JSON string, or raw 32-byte hex private key.
 */
export function signGatewayAuthChallenge(
  keyId: string,
  privateKeyInput: string,
  timestampSec: number,
): string {
  const trimmed = privateKeyInput.trim();
  let keyObj: KeyObject;

  if (trimmed.startsWith("{")) {
    const jwk = JSON.parse(trimmed);
    keyObj = createPrivateKey({ key: jwk, format: "jwk" });
  } else if (trimmed.includes("BEGIN")) {
    const normalizedPem = trimmed.replace(/\\n/g, "\n");
    keyObj = createPrivateKey({ key: normalizedPem, format: "pem" });
  } else {
    keyObj = privateKeyFromHex(trimmed).key;
  }

  return sign("sha256", Buffer.from(`${keyId}.${timestampSec}`, "utf8"), {
    key: keyObj,
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
}
