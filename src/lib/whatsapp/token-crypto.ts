import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { getWhatsAppEncryptionKey } from "@/lib/whatsapp/config";

function keyBytes(): Buffer | null {
  const secret = getWhatsAppEncryptionKey();
  if (!secret) return null;
  return createHash("sha256").update(secret).digest();
}

export function encryptWhatsAppToken(plain: string): string {
  const key = keyBytes();
  if (!key) throw new Error("WhatsApp token encryption key is not set.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${enc.toString("base64url")}`;
}

export function decryptWhatsAppToken(stored: string): string | null {
  if (!stored) return null;
  const key = keyBytes();
  if (!key || !stored.startsWith("v1:")) return null;
  const parts = stored.split(":");
  if (parts.length !== 4) return null;
  try {
    const iv = Buffer.from(parts[1]!, "base64url");
    const tag = Buffer.from(parts[2]!, "base64url");
    const data = Buffer.from(parts[3]!, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
