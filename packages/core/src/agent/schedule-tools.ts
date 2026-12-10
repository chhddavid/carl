import { tool } from "ai";
import { z } from "zod";
import type { ScheduledRun } from "./task.js";
import { toolsEstimate } from "./tool-estimate.js";

/** The most a schedule keeps between runs, in characters. */
export const scheduleNotesLimit = 2_000;
/** The largest webhook body a schedule accepts, in bytes. */
export const scheduleWebhookBodyLimit = 16 * 1024;

const descriptions = {
  update_schedule_notes:
    "Replace this schedule's notes, which its next run receives. The notes are empty until a run saves them. Save what the next run needs, such as totals, what changed and IDs seen, so its report can say what changed since this run.",
};
const inputs = {
  update_schedule_notes: z.object({ notes: z.string().max(scheduleNotesLimit) }),
};

/**
 * Tools for a scheduled run. The notes are the schedule's own state, so saving them runs without
 * approval (Auto). The definitions are fixed text, so the prompt cache holds across runs.
 */
export function scheduleTools(run: ScheduledRun) {
  return {
    update_schedule_notes: tool({
      description: descriptions.update_schedule_notes,
      inputSchema: inputs.update_schedule_notes,
      execute: async ({ notes }) => {
        if (run.testRun) return "Test run: notes not saved.";
        try {
          await run.saveNotes(notes);
        } catch {
          return "Carl couldn't save the notes.";
        }
        return "Saved the notes for the next run.";
      },
    }),
  };
}

/** The tool definitions as the provider receives them, for reservation estimates. */
export const scheduleToolsEstimate = toolsEstimate(descriptions, inputs);
