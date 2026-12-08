import { z } from "zod";
import { ValidationError } from "./errors.js";

type CipherKey = Awaited<ReturnType<typeof crypto.subtle.importKey>>;

const version = "v1";
const algorithm = "AES-GCM";
const ivLength = 12;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const envelope = z.tuple([z.literal(version), z.base64url().length(16), z.base64url().min(22)]);

export function decodeBase64(value: string) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

export function decodeBase64Url(value: string) {
  return decodeBase64(value.replaceAll("-", "+").replaceAll("_", "/"));
}

export function encodeBase64Url(bytes: Uint8Array) {
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function cipher(key: CipherKey, aad: string, iv: Uint8Array<ArrayBuffer>) {
  const params = key.algorithm;
  if (params.name !== algorithm || !("length" in params) || params.length !== 256) {
    throw new ValidationError("Expected an AES-256-GCM key");
  }
  return { name: algorithm, iv, additionalData: encoder.encode(aad) };
}

/** Seals data in a versioned envelope bound to its storage identity. */
export async function sealEnvelope(
  key: CipherKey,
  aad: string,
  plaintext: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(ivLength));
  const params = cipher(key, aad, iv);
  try {
    const ciphertext = await crypto.subtle.encrypt(params, key, encoder.encode(plaintext));
    return `${version}.${encodeBase64Url(iv)}.${encodeBase64Url(new Uint8Array(ciphertext))}`;
  } catch {
    throw new ValidationError("Could not seal credential");
  }
}

/** Opens data only when its storage identity matches. */
export async function openEnvelope(key: CipherKey, aad: string, sealed: string): Promise<string> {
  const result = envelope.safeParse(sealed.split("."));
  if (!result.success) throw new ValidationError("Invalid sealed credential");

  const [, encodedIv, encodedCiphertext] = result.data;
  const iv = decodeBase64Url(encodedIv);
  const ciphertext = decodeBase64Url(encodedCiphertext);
  if (encodeBase64Url(ciphertext) !== encodedCiphertext) {
    throw new ValidationError("Invalid sealed credential");
  }

  const params = cipher(key, aad, iv);
  try {
    return decoder.decode(await crypto.subtle.decrypt(params, key, ciphertext));
  } catch {
    throw new ValidationError("Could not open credential");
  }
}
