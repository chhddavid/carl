export const slackMention = {
  type: "event_callback",
  team_id: "T_fixture",
  event_id: "Ev_fixture",
  event_time: 1_764_000_000,
  event: {
    type: "app_mention",
    user: "U_fixture",
    channel: "C_fixture",
    ts: "1700000000.000001",
    text: "<@U_carl> Summarize this thread.",
  },
};

export const slackUrlVerification = { type: "url_verification", challenge: "fixture-challenge" };

export async function signSlackRequest(
  body: string,
  secret: string,
  timestamp: number,
): Promise<Headers> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`v0:${String(timestamp)}:${body}`),
  );
  const hex = [...new Uint8Array(signature)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return new Headers({
    "content-type": "application/json",
    "x-slack-request-timestamp": String(timestamp),
    "x-slack-signature": `v0=${hex}`,
  });
}
