import { tool } from "ai";
import { z } from "zod";
import { replyPrivately } from "../chat.js";
import type { ChatFile, ChatPlatform } from "../chat.js";
import { CarlError, ChatPermissionError, ValidationError } from "../errors.js";
import { buildCsv, csvLimits, safeFilename } from "../files/csv.js";
import type { MemberId, ThreadRef } from "../ids.js";
import type { Logger } from "../log.js";

const description = "Prepare a CSV attachment from column headers and structured rows.";
export const csvInstruction =
  "When the user asks for a table, spreadsheet or CSV, call attach_csv with structured rows and keep a short summary in the answer.";
const inputSchema = z.object({
  filename: z.string().min(1).max(120),
  columns: z.array(z.string()).min(1).max(csvLimits.columns),
  rows: z
    .array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])))
    .max(csvLimits.rows),
  title: z.string().optional(),
});

export const fileToolEstimate = JSON.stringify({
  name: "attach_csv",
  description,
  schema: z.toJSONSchema(inputSchema),
});

export function fileTools(pending: ChatFile[]) {
  return {
    attach_csv: tool({
      description,
      inputSchema,
      execute: ({ filename: name, columns, rows, title }) => {
        if (pending.length >= 3) return "Carl can attach up to three CSV files per reply.";
        const filename = safeFilename(name);
        try {
          pending.push({ filename, title: title ?? filename, bytes: buildCsv(columns, rows) });
        } catch (error) {
          if (error instanceof ValidationError) return error.message;
          throw error;
        }
        const rowCount = `${String(rows.length)} ${rows.length === 1 ? "row" : "rows"}`;
        return `Prepared ${filename} (${rowCount}). Carl attaches it to the reply. Cite your sources in the answer.`;
      },
    }),
  };
}

const permissionNotice =
  "I couldn't attach the CSV because Carl doesn't have permission to upload files here. Ask a workspace admin to reinstall Carl to grant file uploads.";
const failureNotice = "I couldn't attach the CSV file.";

export async function deliverFiles(
  chat: ChatPlatform,
  ref: ThreadRef,
  memberId: MemberId,
  pending: readonly ChatFile[],
  privateReply: boolean,
  logger: Logger,
): Promise<void> {
  if (!pending.length) return;
  let notice = chat.uploadFile ? undefined : permissionNotice;
  if (chat.uploadFile) {
    for (const file of pending) {
      try {
        await chat.uploadFile(ref, file, privateReply ? memberId : undefined);
      } catch (error) {
        if (error instanceof ChatPermissionError) {
          notice = permissionNotice;
          break;
        } else {
          logger.warn("files.upload.failed", {
            code: error instanceof CarlError ? error.code : "upstream",
          });
          notice ??= failureNotice;
        }
      }
    }
  }
  if (!notice) return;
  try {
    if (privateReply) await replyPrivately(chat, ref, memberId, notice, "");
    else await chat.postMessage(ref, notice);
  } catch (error) {
    logger.warn("files.notice.failed", {
      code: error instanceof CarlError ? error.code : "upstream",
    });
  }
}
