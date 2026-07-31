import type { PageContext } from "@tracelens/contracts";

export function sanitizePageUrl(rawUrl: string): PageContext | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;

    const depth = url.pathname.split("/").filter(Boolean).length;
    const routePattern = depth === 0 ? "/" : `/${Array.from({ length: Math.min(depth, 8) }, () => ":segment").join("/")}`;

    return { origin: url.origin, routePattern };
  } catch {
    return null;
  }
}
