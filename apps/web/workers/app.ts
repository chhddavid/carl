import { RouterContextProvider, createRequestHandler } from "react-router";
import * as build from "virtual:react-router/server-build";
import { nonceContext, servicesContext, siteIntegrationsContext } from "../app/context.js";
import { measurementId } from "../src/analytics.js";
import { wireWeb } from "../src/index.js";

const handlePage = createRequestHandler(build, import.meta.env.MODE);

export default wireWeb((request, services, nonce, env) => {
  const context = new RouterContextProvider();
  context.set(servicesContext, services);
  context.set(nonceContext, nonce);
  context.set(siteIntegrationsContext, {
    feedback: Boolean(env.FB_ORIGIN),
    rumToken: /^[a-f0-9]{32}$/i.test(env.CF_WEB_ANALYTICS_TOKEN ?? "")
      ? env.CF_WEB_ANALYTICS_TOKEN
      : undefined,
    gaMeasurementId: measurementId(env),
  });
  return handlePage(request, context);
});
