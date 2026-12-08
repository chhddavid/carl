import { HttpResponse, http } from "msw";
import { vi } from "vitest";

const uploadUrl = "https://files.slack.com/upload/v1/fixture";
export const fileId = "F_FIXTURE";
export const getUploadMethod = "https://slack.com/api/files.getUploadURLExternal";
export const completeUploadMethod = "https://slack.com/api/files.completeUploadExternal";

export function slackFileUpload() {
  const ticket = vi
    .fn<(fields: FormData) => Response>()
    .mockImplementation(() =>
      HttpResponse.json({ ok: true, upload_url: uploadUrl, file_id: fileId }),
    );
  const upload = vi
    .fn<(bytes: Uint8Array, contentType: string | null) => Response>()
    .mockImplementation(() => new HttpResponse("OK"));
  const complete = vi
    .fn<(fields: FormData) => Response>()
    .mockImplementation(() => HttpResponse.json({ ok: true, files: [{ id: fileId }] }));
  const handlers = [
    http.post(getUploadMethod, async ({ request }) => ticket(await request.formData())),
    http.post(uploadUrl, async ({ request }) =>
      upload(new Uint8Array(await request.arrayBuffer()), request.headers.get("content-type")),
    ),
    http.post(completeUploadMethod, async ({ request }) => complete(await request.formData())),
  ];
  return { handlers, ticket, upload, complete };
}
