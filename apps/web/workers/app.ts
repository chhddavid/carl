import { RouterContextProvider, createRequestHandler } from "react-router";
import * as build from "virtual:react-router/server-build";
import { nonceContext, servicesContext } from "../app/context.js";
import { wireWeb } from "../src/index.js";

const handlePage = createRequestHandler(build, import.meta.env.MODE);

export default wireWeb((request, services, nonce) => {
  const context = new RouterContextProvider();
  context.set(servicesContext, services);
  context.set(nonceContext, nonce);
  return handlePage(request, context);
});
