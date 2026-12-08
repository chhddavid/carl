import { renderToReadableStream } from "react-dom/server";
import { ServerRouter, isRouteErrorResponse } from "react-router";
import type { EntryContext, HandleErrorFunction, RouterContextProvider } from "react-router";
import { logRequestError } from "../src/log.js";
import { nonceContext } from "./context.js";

export default async function render(
  request: Request,
  status: number,
  headers: Headers,
  context: EntryContext,
  loadContext: RouterContextProvider,
) {
  const nonce = loadContext.get(nonceContext);
  const stream = await renderToReadableStream(
    <ServerRouter context={context} nonce={nonce} url={request.url} />,
    {
      nonce,
      signal: request.signal,
      onError(error) {
        logRequestError(error);
      },
    },
  );
  headers.set("Content-Type", "text/html; charset=utf-8");
  return new Response(stream, { headers, status });
}

/** Logs server failures, not 404s or other route responses, nor requests the client aborted. */
export const handleError: HandleErrorFunction = (error, { request }) => {
  if (request.signal.aborted || isRouteErrorResponse(error)) return;
  logRequestError(error);
};
