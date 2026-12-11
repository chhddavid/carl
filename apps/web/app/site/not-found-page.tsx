import { DocPage } from "./doc-page.js";

export const notFoundMeta = [
  { title: "page not found | carl" },
  { name: "robots", content: "noindex" },
];

export function NotFoundPage() {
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
