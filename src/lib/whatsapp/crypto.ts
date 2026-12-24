import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const AES_ALGORITHM = "aes-256-gcm";
const AES_IV_BYTES = 12;
const AES_AUTH_TAG_BYTES = 16;

export interface EncryptedWhatsAppToken {
  encryptedAccessToken: string;
  tokenIv: string;
  tokenAuthTag: string;
}

function deriveAes256Key(secret: string): Buffer {
  const normalized = secret.trim();
  if (!normalized) {
    throw new Error(
      "Missing WHATSAPP_TOKEN_ENCRYPTION_KEY. Configure a strong server-only encryption key before encrypting or decrypting WhatsApp tokens."
    );
  }
  return createHash("sha256").update(normalized, "utf8").digest();
}

export function getWhatsAppTokenEncryptionKey(): string {
  const key = (process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY ?? "").trim();
  if (!key) {
    throw new Error(
      "WHATSAPP_TOKEN_ENCRYPTION_KEY is not configured on the server."
    );
  }
  return key;
}

export function isWhatsAppTokenEncryptionConfigured(): boolean {
  return Boolean((process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY ?? "").trim());
}

/**
 * Pure AES-256-GCM token encryption helper accepting an explicit secret
 * (useful for unit testing round-trips and key isolation without mutating env).
 */
export function encryptWhatsAppTokenWithSecret(
  plainToken: string,
  secret: string
): EncryptedWhatsAppToken {
  const normalizedToken = plainToken.trim();
  if (!normalizedToken) {
    throw new Error("Cannot encrypt an empty WhatsApp access token.");
  }

  const key = deriveAes256Key(secret);
  const iv = randomBytes(AES_IV_BYTES);
  const cipher = createCipheriv(AES_ALGORITHM, key, iv, {
    authTagLength: AES_AUTH_TAG_BYTES,
  });

  const encrypted = Buffer.concat([
    cipher.update(normalizedToken, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedAccessToken: encrypted.toString("base64"),
    tokenIv: iv.toString("base64"),
    tokenAuthTag: authTag.toString("base64"),
  };
}

/**
 * Pure AES-256-GCM token decryption helper accepting an explicit secret.
 */
export function decryptWhatsAppTokenWithSecret(
  payload: EncryptedWhatsAppToken,
  secret: string
): string {
  const encryptedToken = payload.encryptedAccessToken?.trim();
  const tokenIv = payload.tokenIv?.trim();
  const tokenAuthTag = payload.tokenAuthTag?.trim();

  if (!encryptedToken || !tokenIv || !tokenAuthTag) {
    throw new Error("Encrypted WhatsApp token payload is incomplete.");
  }

  const key = deriveAes256Key(secret);
  const iv = Buffer.from(tokenIv, "base64");
  const authTag = Buffer.from(tokenAuthTag, "base64");
  const ciphertext = Buffer.from(encryptedToken, "base64");

  if (iv.length !== AES_IV_BYTES) {
    throw new Error("Invalid WhatsApp token IV length.");
  }
  if (authTag.length !== AES_AUTH_TAG_BYTES) {
    throw new Error("Invalid WhatsApp token authentication tag length.");
  }

  const decipher = createDecipheriv(AES_ALGORITHM, key, iv, {
    authTagLength: AES_AUTH_TAG_BYTES,
  });
  decipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");

  if (!plaintext) {
    throw new Error("Decrypted WhatsApp access token is empty.");
  }

  return plaintext;
}

export function encryptWhatsAppToken(
  plainToken: string
): EncryptedWhatsAppToken {
  return encryptWhatsAppTokenWithSecret(
    plainToken,
    getWhatsAppTokenEncryptionKey()
  );
}

export function decryptWhatsAppToken(
  payload: EncryptedWhatsAppToken
): string {
  return decryptWhatsAppTokenWithSecret(
    payload,
    getWhatsAppTokenEncryptionKey()
  );
}
