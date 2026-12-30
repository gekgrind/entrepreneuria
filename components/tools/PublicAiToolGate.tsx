import type { ReactNode } from "react";
import { notFound } from "next/navigation";

import { publicAiToolsEnabled } from "@/lib/ai/public-tools-flag";
import { requireFullSite } from "@/lib/site-mode-guard";

/**
 * Server-side gate for a public AI tool page. Used by each tool's layout.tsx
 * (the pages themselves are client components and are left unchanged).
 * In a public-only build, or while PUBLIC_AI_TOOLS_ENABLED is not "true", the
 * tool route returns 404.
 */
export function PublicAiToolGate({ children }: { children: ReactNode }) {
  requireFullSite();
  if (!publicAiToolsEnabled()) notFound();
  return children;
}
