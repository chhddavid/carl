import type { Logger, MemberId, ReplyStream, ThreadRef } from "@carl/core";
import type { ChatStopStreamRequest, SlackAPIClient } from "slack-web-api-client";
import { slackCall, slackErrorCode } from "./client.js";
import { messageTimestamp, postMessage, updateMessage } from "./messages.js";
import { planStreamWrite, takeMarkdown } from "./stream-plan.js";

interface StopStreamRequest extends ChatStopStreamRequest {
  session_status?: "active" | "processing" | "suspended" | "closed";
}

interface Stream {
  ts: string;
  startedAt: number;
  written: number;
}

export async function openReplyStream(
  client: SlackAPIClient,
  ref: ThreadRef,
  recipient: MemberId,
  logger: Logger,
  clock: () => number,
): Promise<ReplyStream> {
  const { channelId: channel, threadTs, workspaceId } = ref;
  let stream: Stream | undefined;
  let posted: { ts: string; text: string } | undefined;
  const startedAt = clock();

  try {
    const { ts } = await slackCall(
      "chat.startStream",
      () =>
        client.chat.startStream({
          channel,
          thread_ts: threadTs,
          recipient_user_id: recipient,
          recipient_team_id: workspaceId,
          markdown_text: "",
        }),
      messageTimestamp,
    );
    stream = { ts, startedAt, written: 0 };
  } catch (error) {
    logger.warn("slack.stream.fallback", {
      slack_code: slackErrorCode(error),
    });
    const { ts } = await postMessage(client, ref, "Working on your reply…");
    posted = { ts, text: "" };
  }

  async function stop(ts: string, text: string) {
    const request: StopStreamRequest = {
      channel,
      ts,
      ...(text ? { markdown_text: text } : {}),
      session_status: "active",
    };
    await slackCall("chat.stopStream", () => client.chat.stopStream(request));
  }

  async function write(markdown: string, final: boolean): Promise<void> {
    if (stream) {
      const { ts, startedAt, written } = stream;
      const { part, rest, expired } = planStreamWrite(startedAt, clock(), written, markdown);
      try {
        if (final || expired || rest) {
          await stop(ts, part);
          stream = undefined;
        } else if (part) {
          await slackCall("chat.appendStream", () =>
            client.chat.appendStream({ channel, ts, markdown_text: part }),
          );
          stream.written += part.length;
        }
        markdown = rest;
      } catch (error) {
        // Slack can finalize the stream while an append or stop call is in flight.
        const code = slackErrorCode(error);
        if (code !== "message_not_in_streaming_state") throw error;
        logger.warn("slack.stream.expired", { slack_code: code });
        stream = undefined;
      }
    }

    while (markdown) {
      const { part, rest } = takeMarkdown(markdown, posted?.text.length);
      if (posted && part) {
        const text = posted.text + part;
        const { ts } = posted;
        await updateMessage(client, channel, ts, text);
        posted.text = text;
      } else if (!posted) {
        const { ts } = await postMessage(client, ref, part);
        posted = { ts, text: part };
      }
      if (rest) posted = undefined;
      markdown = rest;
    }

    if (final && posted?.text === "") {
      const { ts } = posted;
      await updateMessage(client, channel, ts, "No reply was generated.");
    }
  }

  return {
    append: (markdown) => write(markdown, false),
    finish: (final) => write(final ?? "", true),
    fail: (reason) => write(`\n\n${reason}`, true),
  };
}
