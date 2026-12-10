import { createContext } from "react-router";
import type { WebEnv } from "../src/services.js";

export const servicesContext = createContext<WebEnv["Variables"]["services"]>();
export const nonceContext = createContext<string>();
/** Request time in ms. Scheduled guides go live by it (app/guides/schedule.ts). */
export const nowContext = createContext<number>();

export const siteIntegrationsContext = createContext<{
  readonly feedback: boolean;
  readonly rumToken: string | undefined;
  readonly gaMeasurementId: string | undefined;
}>({ feedback: false, rumToken: undefined, gaMeasurementId: undefined });
