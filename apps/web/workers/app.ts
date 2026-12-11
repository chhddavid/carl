import { RouterContextProvider, createRequestHandler } from "react-router";
import * as build from "virtual:react-router/server-build";
import {
  nonceContext,
  nowContext,
  servicesContext,
  siteIntegrationsContext,
} from "../app/context.js";
import { measurementId } from "../src/analytics.js";
import { wireWeb } from "../src/index.js";

const handlePage = createRequestHandler(build, import.meta.env.MODE);

/** The request time. On localhost, GUIDES_PREVIEW_DATE can move it to preview scheduled guides. */
function requestTime(request: Request, previewDate: string | undefined) {
  const { hostname } = new URL(request.url);
  const local = hostname === "localhost" || hostname === "127.0.0.1";
  const preview = local && previewDate ? Date.parse(previewDate) : Number.NaN;
  return Number.isNaN(preview) ? Date.now() : preview;
}

export default wireWeb((request, services, nonce, env) => {
  const context = new RouterContextProvider();
  context.set(servicesContext, services);
  context.set(nonceContext, nonce);
  context.set(nowContext, requestTime(request, env.GUIDES_PREVIEW_DATE));
  context.set(siteIntegrationsContext, {
    feedback: Boolean(env.FB_ORIGIN),
    rumToken: /^[a-f0-9]{32}$/i.test(env.CF_WEB_ANALYTICS_TOKEN ?? "")
      ? env.CF_WEB_ANALYTICS_TOKEN
      : undefined,
    gaMeasurementId: measurementId(env),
  });
  return handlePage(request, context);
});
