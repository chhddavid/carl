import { ConfigError, ValidationError } from "@carl/core";
import { expect, it } from "vitest";
import { importTokenKey, openToken, sealToken } from "./index.js";

const base64Key = btoa("x".repeat(32));
const team = "T_fixture";
const token = "xoxb-fixture";

it("uses a fresh IV and round-trips AES-256-GCM tokens", async () => {
  const key = await importTokenKey(base64Key);
  expect(key.extractable).toBe(false);
  const sealed = await sealToken(key, team, token);
  const again = await sealToken(key, team, token);
  expect(sealed).toMatch(/^v1\.[\w-]{16}\.[\w-]+$/);
  expect(sealed.split(".")[1]).not.toBe(again.split(".")[1]);
  expect(await openToken(key, team, sealed)).toBe(token);
  expect(await openToken(key, team, again)).toBe(token);
});

it("rejects the wrong team, the wrong key, tampering and unknown versions", async () => {
  const key = await importTokenKey(base64Key);
  const sealed = await sealToken(key, team, token);
  const wrongKey = await importTokenKey(btoa("y".repeat(32)));
  const [, iv = "", ciphertext = ""] = sealed.split(".");
  const changed = `${ciphertext.startsWith("A") ? "B" : "A"}${ciphertext.slice(1)}`;
  await expect(openToken(key, "T_other", sealed)).rejects.toBeInstanceOf(ValidationError);
  await expect(openToken(wrongKey, team, sealed)).rejects.toBeInstanceOf(ValidationError);
  await expect(openToken(key, team, `v1.${iv}.${changed}`)).rejects.toBeInstanceOf(ValidationError);
  await expect(openToken(key, team, `v2.${iv}.${ciphertext}`)).rejects.toBeInstanceOf(
    ValidationError,
  );
});

it.each(["!", btoa("x".repeat(31)), btoa("x".repeat(33))])(
  "rejects malformed or wrong-length keys",
  async (input) => {
    await expect(importTokenKey(input)).rejects.toThrow(
      new ConfigError(["SLACK_TOKEN_ENCRYPTION_KEY"]),
    );
  },
);
