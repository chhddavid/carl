import { slackTokenEncryptionKey } from "@carl/config";
import { ConfigError, decodeBase64, openEnvelope, sealEnvelope } from "@carl/core";

/** Imports a non-extractable AES-256 key from standard base64. */
export async function importTokenKey(base64Key: string): Promise<CryptoKey> {
  const key = slackTokenEncryptionKey.safeParse(base64Key);
  if (!key.success) throw new ConfigError(["SLACK_TOKEN_ENCRYPTION_KEY"]);
  try {
    return await crypto.subtle.importKey("raw", decodeBase64(key.data), "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
  } catch {
    throw new ConfigError(["SLACK_TOKEN_ENCRYPTION_KEY"]);
  }
}

export const sealToken = sealEnvelope;
export const openToken = openEnvelope;
