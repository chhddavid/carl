import { SignatureError } from "@carl/core";

const encoder = new TextEncoder();
const maxSkewSeconds = 5 * 60;

export async function verifySignature(
  rawBody: string,
  headers: Headers,
  secret: string,
  now = Date.now(),
): Promise<void> {
  const timestamp = headers.get("x-slack-request-timestamp");
  const signature = headers.get("x-slack-signature");
  if (
    !timestamp ||
    !/^\d{1,15}$/.test(timestamp) ||
    !signature ||
    !/^v0=[a-f0-9]{64}$/.test(signature)
  ) {
    throw new SignatureError();
  }

  if (Math.abs(now / 1_000 - Number(timestamp)) > maxSkewSeconds) throw new SignatureError();

  const bytes = new Uint8Array(32);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(signature.slice(3 + i * 2, 5 + i * 2), 16);
  }

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  // WebCrypto verifies the HMAC without an application-level comparison.
  if (
    !(await crypto.subtle.verify("HMAC", key, bytes, encoder.encode(`v0:${timestamp}:${rawBody}`)))
  ) {
    throw new SignatureError();
  }
}
