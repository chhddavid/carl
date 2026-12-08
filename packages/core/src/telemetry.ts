import type { TaskId, WorkspaceId } from "./ids.js";

export interface TelemetryEvent {
  readonly name: string;
  readonly workspaceId: WorkspaceId;
  readonly taskId?: TaskId;
  readonly measurements: Readonly<Record<string, number>>;
}

export interface Telemetry {
  record(event: TelemetryEvent): void;
}

export const noopTelemetry: Telemetry = {
  record() {
    // Self-hosted telemetry is disabled by default.
  },
};
