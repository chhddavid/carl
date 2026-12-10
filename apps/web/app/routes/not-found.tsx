import { data } from "react-router";
import { NotFoundPage, notFoundMeta } from "../site/not-found-page.js";

export function loader() {
  return data(null, { status: 404 });
}

export const meta = () => notFoundMeta;

export default function NotFound() {
  return <NotFoundPage />;
}
