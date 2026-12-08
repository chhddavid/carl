import type {
  ChatFile,
  ChatMessage,
  ChatPlatform,
  MemberId,
  ReplyStream,
  ThreadRef,
} from "@carl/core";

type ChatCall =
  | { kind: "fetch"; ref: ThreadRef }
  | { kind: "status"; ref: ThreadRef; status: string }
  | { kind: "open"; ref: ThreadRef; recipient: MemberId }
  | { kind: "post"; ref: ThreadRef; markdown: string }
  | {
      kind: "upload";
      ref: ThreadRef;
      filename: string;
      bytes: Uint8Array;
      privateTo: MemberId | undefined;
    }
  | { kind: "update"; ref: ThreadRef; ts: string; markdown: string }
  | { kind: "append"; markdown: string }
  | { kind: "finish"; final: string | undefined }
  | { kind: "fail"; reason: string };

export class FakeChatPlatform implements ChatPlatform {
  readonly calls: ChatCall[] = [];

  constructor(private readonly messages: readonly ChatMessage[] = []) {}

  fetchThread(ref: ThreadRef): Promise<readonly ChatMessage[]> {
    this.calls.push({ kind: "fetch", ref });
    return Promise.resolve(this.messages);
  }

  setStatus(ref: ThreadRef, status: string): Promise<void> {
    this.calls.push({ kind: "status", ref, status });
    return Promise.resolve();
  }

  openReplyStream(ref: ThreadRef, recipient: MemberId): Promise<ReplyStream> {
    this.calls.push({ kind: "open", ref, recipient });
    return Promise.resolve({
      append: (markdown) => {
        this.calls.push({ kind: "append", markdown });
        return Promise.resolve();
      },
      finish: (final) => {
        this.calls.push({ kind: "finish", final });
        return Promise.resolve();
      },
      fail: (reason) => {
        this.calls.push({ kind: "fail", reason });
        return Promise.resolve();
      },
    });
  }

  postMessage(ref: ThreadRef, markdown: string): Promise<string> {
    this.calls.push({ kind: "post", ref, markdown });
    return Promise.resolve(String(this.calls.length));
  }

  uploadFile(ref: ThreadRef, { filename, bytes }: ChatFile, privateTo?: MemberId): Promise<void> {
    this.calls.push({ kind: "upload", ref, filename, bytes, privateTo });
    return Promise.resolve();
  }

  updateMessage(ref: ThreadRef, ts: string, markdown: string): Promise<void> {
    this.calls.push({ kind: "update", ref, ts, markdown });
    return Promise.resolve();
  }
}
