import { data } from "react-router";
import { DocPage } from "../site/doc-page.js";

export function loader() {
  return data(null, { status: 404 });
}

export const meta = () => [{ title: "page not found | carl" }];

export default function NotFound() {
  return (
    <DocPage
      eyebrow="404"
      title="page not found."
      lede={
        <>
          that page doesn’t exist. go back to the <a href="/">home page</a>.
        </>
      }
    />
  );
}
