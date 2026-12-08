import { UpstreamError, workspaceId } from "@carl/core";
import type { MemberId, WorkspaceId } from "@carl/core";
import { SlackAPIClient, SlackAPIError } from "slack-web-api-client";
import { z } from "zod";

export interface TokenProvider {
  botToken(workspaceId: WorkspaceId): Promise<string>;
}

export interface SlackClientOptions {
  readonly baseUrl?: string;
}

const success = z.object({ ok: z.literal(true) });
const openedConversation = z.object({ channel: z.object({ id: z.string().min(1) }) });
const botWorkspace = z.object({ team_id: workspaceId });
const slackCode = z
  .string()
  .max(100)
  .regex(/^[a-z0-9_]+$/);

export function slackErrorCode(error: unknown): string {
  const cause = error instanceof UpstreamError ? error.cause : error;
  if (cause instanceof SlackAPIError) {
    return slackCode.safeParse(cause.error).data ?? "slack_api_error";
  }
  return "upstream";
}

export function createSlackClient(tokens: TokenProvider, options?: SlackClientOptions) {
  return async (workspaceId: WorkspaceId) =>
    new SlackAPIClient(await tokens.botToken(workspaceId), {
      retryHandlers: [],
      ...options,
    });
}

export async function openDm(client: SlackAPIClient, member: MemberId) {
  const { channel } = await slackCall(
    "conversations.open",
    () => client.conversations.open({ users: member }),
    openedConversation,
  );
  return channel.id;
}

export async function slackBotWorkspace(token: string) {
  const client = new SlackAPIClient(token, { retryHandlers: [] });
  return (await slackCall("auth.test", () => client.auth.test(), botWorkspace)).team_id;
}

export async function slackCall(method: string, call: () => Promise<object>): Promise<void>;
export async function slackCall<Output>(
  method: string,
  call: () => Promise<object>,
  schema: z.ZodType<Output>,
): Promise<Output>;
export async function slackCall(
  method: string,
  call: () => Promise<object>,
  schema: z.ZodType = success,
): Promise<unknown> {
  try {
    const response = await call();
    if (!success.safeParse(response).success) throw new UpstreamError("Slack rejected the call");
    return schema.parse(response);
  } catch (cause) {
    throw new UpstreamError(`Slack ${method} failed`, { cause });
  }
}
