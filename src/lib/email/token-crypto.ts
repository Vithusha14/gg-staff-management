import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { getTokenEncryptionKey } from "@/lib/email/config";

function keyBytes(): Buffer | null {
  const secret = getTokenEncryptionKey();
  if (!secret) return null;
  return createHash("sha256").update(secret).digest();
}

/** Encrypt OAuth tokens at rest. Returns plaintext prefix when no key is configured (dev only). */
export function encryptToken(plain: string): string {
  const key = keyBytes();
  if (!key) return `plain:${plain}`;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${enc.toString("base64url")}`;
}

export function decryptToken(stored: string): string | null {
  if (!stored) return null;
  if (stored.startsWith("plain:")) return stored.slice("plain:".length);
  const key = keyBytes();
  if (!key || !stored.startsWith("v1:")) return null;
  const parts = stored.split(":");
  if (parts.length !== 4) return null;
  const iv = Buffer.from(parts[1]!, "base64url");
  const tag = Buffer.from(parts[2]!, "base64url");
  const data = Buffer.from(parts[3]!, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
