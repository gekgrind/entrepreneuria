import type { Metadata } from "next";

import { PageShell } from "@/components/marketing/PageShell";
import { PageHero } from "@/components/marketing/PageHero";
import { Section } from "@/components/marketing/Section";
import {
  ArrowLink,
  GhostButton,
  PillButton,
  StatusDot,
} from "@/components/marketing/primitives";
import { PRODUCTS } from "@/lib/ecosystem/products";

export const metadata: Metadata = {
  title: "Coming Soon | Entrepreneuria",
  description:
    "Entrepreneuria's apps, accounts, and free AI tools aren't open yet. See what's on the way and what you can use now.",
  robots: { index: false, follow: true },
};

/**
 * Where a public-only build (lib/site-mode.ts) sends visitors who reach
 * sign-in, an app page, or an AI tool. Product copy comes from the registry.
 */
export default function ComingSoonPage() {
  return (
    <PageShell>
      <PageHero
        kicker="Coming soon"
        title={
          <>
            This part isn&apos;t open <em className="italic">yet</em>.
          </>
        }
        lede="The apps, accounts, and free AI tools aren't available right now. The rest of the site is open, and the waitlist is how you hear when each one arrives."
      >
        <div className="flex flex-wrap gap-4">
          <PillButton href="/waitlist">Join the waitlist</PillButton>
          <GhostButton href="/library">Browse The Library</GhostButton>
        </div>
      </PageHero>

      <Section kicker="01 — On the way" title="What's coming.">
        <ul className="divide-y divide-white/[0.07] rounded-2xl border border-white/10 bg-white/[0.03] px-7 sm:px-9">
          {PRODUCTS.map((product) => (
            <li
              key={product.slug}
              className="flex flex-col gap-4 py-6 md:flex-row md:items-center md:justify-between"
            >
              <div className="max-w-2xl">
                <h3 className="text-lg font-semibold text-white">
                  {product.name}
                </h3>
                <p className="mt-1 text-sm leading-6 text-white/60">
                  {product.tagline}
                </p>
                {product.tier === "core" && product.link.kind === "internal" ? (
                  <ArrowLink href={product.link.href} tone="muted" className="mt-3">
                    About {product.name}
                  </ArrowLink>
                ) : null}
              </div>
              <p className="inline-flex w-fit shrink-0 items-center gap-3 text-[11px] uppercase tracking-[0.18em] text-white/55 [font-family:var(--font-label)]">
                <StatusDot live={false} />
                Coming soon
              </p>
            </li>
          ))}
        </ul>
      </Section>
    </PageShell>
  );
}
