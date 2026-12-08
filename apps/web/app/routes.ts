import { index, route } from "@react-router/dev/routes";
import type { RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("privacy", "routes/privacy.tsx"),
  route("app", "routes/dashboard.tsx"),
  route("app/usage", "routes/usage.tsx"),
] satisfies RouteConfig;
