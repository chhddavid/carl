import type { McpPreset, MemberId, OrgId, WorkspaceId } from "@carl/core";

/** What the agent Worker's `ConnectionsApi` entrypoint answers, over the CARL_AGENT binding. */
type Status = "pending" | "active" | "needs_auth" | "disabled" | "failed";
interface Caller {
  readonly workspaceId: WorkspaceId;
  readonly memberId: MemberId;
  readonly orgId: OrgId;
}
export type Action =
  | { readonly kind: "connect"; readonly target: string; readonly private: boolean }
  | { readonly kind: "reconnect" | "disconnect"; readonly id: string };
export interface ConnectionsBinding {
  list(caller: Caller): Promise<{
    readonly role: "admin" | "member" | "ineligible";
    readonly connections: readonly {
      readonly id: string;
      readonly name: string;
      readonly preset: McpPreset | null;
      readonly host: string;
      readonly status: Status;
      readonly private: boolean;
    }[];
    /** Presets this deployment can't sign in to, because their vendor's OAuth app isn't set. */
    readonly notSetUp: readonly McpPreset[];
  }>;
  run(
    request: Caller & { readonly action: Action },
  ): Promise<
    | { readonly kind: "redirect"; readonly url: string }
    | { readonly kind: "message"; readonly text: string }
  >;
}
