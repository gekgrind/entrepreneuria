import type { ReactNode } from "react";

import { requireFullSite } from "@/lib/site-mode-guard";

/* Not part of a public-only build (lib/site-mode.ts). */
export default function Layout({ children }: { children: ReactNode }) {
  requireFullSite();
  return children;
}
