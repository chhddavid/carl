import { memberId, workspaceId } from "@carl/core";
import { generateText } from "ai";
import { expect, it } from "vitest";
import {
  FakeChatPlatform,
  FakeLanguageModel,
  signSlackRequest,
  slackMention,
  slackUrlVerification,
} from "./index.js";

it("records chat operations and plays back the thread", async () => {
  const chat = new FakeChatPlatform([{ role: "user", text: slackMention.event.text }]);
  const ref = {
    workspaceId: workspaceId.parse(slackMention.team_id),
    channelId: slackMention.event.channel,
    threadTs: slackMention.event.ts,
  };
  const member = memberId.parse(slackMention.event.user);
  await chat.setStatus(ref, "thinking");
  expect(await chat.fetchThread(ref)).toEqual([{ role: "user", text: slackMention.event.text }]);
  const stream = await chat.openReplyStream(ref, member);
  await stream.append("hello");
  await stream.finish("!");
  const bytes = new TextEncoder().encode("A\r\n1\r\n");
  await chat.uploadFile(ref, { filename: "table.csv", title: "Table", bytes }, member);
  expect(chat.calls.at(-1)).toEqual({
    kind: "upload",
    ref,
    filename: "table.csv",
    bytes,
    privateTo: member,
  });
  await stream.fail("reason");
  await chat.postMessage(ref, "sent");
  expect(chat.calls.map(({ kind }) => kind)).toEqual([
    "status",
    "fetch",
    "open",
    "append",
    "finish",
    "upload",
    "fail",
    "post",
  ]);
});

it("provides an AI SDK model that runs without a network call", async () => {
  const model = new FakeLanguageModel({
    doGenerate: {
      content: [{ type: "text", text: "hello" }],
      finishReason: { unified: "stop", raw: "stop" },
      usage: {
        inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
    },
  });
  expect((await generateText({ model, prompt: "hello" })).text).toBe("hello");
});

it("signs a Slack webhook using the exact body and timestamp", async () => {
  const headers = await signSlackRequest(
    JSON.stringify(slackUrlVerification),
    "fixture-secret",
    1_700_000_000,
  );
  expect(headers.get("x-slack-request-timestamp")).toBe("1700000000");
  expect(headers.get("x-slack-signature")).toBe(
    "v0=7d23f0106e034a20058cdd3b78e4095fdcabac39f6cd56c48c90b7a443a09479",
  );
});
