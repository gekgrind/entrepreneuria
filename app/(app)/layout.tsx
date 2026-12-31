import { requireFullSite } from "@/lib/site-mode-guard";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  requireFullSite();

  return <div className="min-h-screen bg-[#020b1f] text-white">{children}</div>;
}
