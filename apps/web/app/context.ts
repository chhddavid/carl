import { createContext } from "react-router";
import type { WebEnv } from "../src/services.js";

export const servicesContext = createContext<WebEnv["Variables"]["services"]>();
export const nonceContext = createContext<string>();
