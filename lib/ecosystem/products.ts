import {
  ecosystemSchema,
  resourceLayerEntrySchema,
  type Product,
  type ProductStatus,
  type ResourceLayerEntry,
} from "./schema";
import { COMING_SOON_PATH, isPublicOnlySite } from "../site-mode";

/**
 * THE ECOSYSTEM REGISTRY — single source of truth.
 *
 * Canonical product descriptions live here and ONLY here. Product pages,
 * pricing, footer, and homepage should all derive from this registry over
 * time. Parsed at module load: invalid data fails `next build`.
 */

const productsRaw = [
  {
    slug: "prospra",
    name: "Prospra",
    role: "Guidance",
    tagline:
      "Your AI business mentor for turning ideas into stronger, smarter businesses.",
    status: "now-launching",
    tier: "core",
    orbitalTier: 1,
    badge: "FLAGSHIP",
    logo: "/logos/prospra_logo.png",
    link: { kind: "internal", href: "/prospra" },
    screenshot: {
      src: "/marketing/screenshots/generated/prospra-1600.webp",
      alt: "Prospra dashboard: founder blueprint with mentor sessions, setup checklist, and operating baseline progress.",
    },
  },
  {
    slug: "architecta",
    name: "Architecta",
    role: "Voice",
    tagline:
      "Your AI content strategist for planning, creating, and managing your brand's content.",
    status: "in-development",
    tier: "core",
    orbitalTier: 2,
    badge: undefined,
    logo: "/logos/architecta_logo.png",
    link: { kind: "internal", href: "/architecta" },
    screenshot: {
      src: "/marketing/screenshots/generated/architecta-1200.webp",
      alt: "Architecta dashboard: strategic intelligence view with content strategy blueprints and an action queue.",
    },
  },
  {
    slug: "directorium",
    name: "Directorium",
    role: "Judgment",
    tagline:
      "An AI boardroom of specialized advisors that challenge your thinking and help you make better business decisions.",
    status: "in-development",
    tier: "core",
    orbitalTier: 2,
    badge: undefined,
    logo: "/logos/directorium_logo.png",
    link: { kind: "internal", href: "/directorium" },
    screenshot: {
      src: "/marketing/screenshots/generated/directorium-1200.webp",
      alt: "Directorium AI boardroom: a six-member AI council in strategic session, reaching an 86%-confidence recommendation on a market expansion decision.",
    },
  },
  {
    slug: "synceri",
    name: "Synceri",
    role: "Order",
    tagline:
      "Your personal AI for everything you're keeping track of — it remembers what matters, notices what's coming, and helps you handle it.",
    status: "in-development",
    tier: "core",
    orbitalTier: 2,
    badge: undefined,
    logo: "/logos/synceri_logo.png",
    link: { kind: "internal", href: "/synceri" },
    screenshot: {
      src: "/marketing/screenshots/generated/synceri-1200.webp",
      alt: "Synceri Today dashboard: daily focus timer, life alignment score, daily rhythm checklist, and today's schedule.",
    },
  },
  {
    slug: "channelwright",
    name: "Channelwright",
    role: "Reach",
    tagline:
      "An AI operating system for building and running a profitable YouTube media business.",
    status: "in-development",
    tier: "standalone",
    orbitalTier: 3,
    badge: "FROM ENTREPRENEURIA",
    logo: null,
    link: { kind: "external", href: "https://channelwright.entrepreneuria.io" },
    screenshot: null,
  },
] satisfies unknown[];

const publicOnly = isPublicOnlySite();

/* No app is open while the site is public-only, so every product carries the
   one status that is true of it. Standalone apps live on their own hosts,
   which are offline: their links go to the coming-soon page instead. */
export const PRODUCTS: readonly Product[] = Object.freeze(
  ecosystemSchema.parse(productsRaw).map((product) =>
    publicOnly
      ? {
          ...product,
          status: "coming-soon" as const,
          link:
            product.link.kind === "external"
              ? { kind: "internal" as const, href: COMING_SOON_PATH }
              : product.link,
        }
      : product,
  ),
);

const resourceLayerRaw = [
  {
    slug: "tools",
    stage: "START",
    name: "Free AI Tools",
    description: publicOnly
      ? "Six AI systems for the decisions that come first — model, market, money, personas, pitch, and hiring. Coming soon."
      : "Six AI systems for the decisions that come first — model, market, money, personas, pitch, and hiring. No account required.",
    ctaLabel: publicOnly ? "Preview the free tools" : "Open the free tools",
    link: { kind: "internal", href: "/tools" },
  },
  {
    slug: "products",
    stage: "BUILD",
    name: "The Products",
    description: publicOnly
      ? "Prospra first. Architecta, Directorium, and Synceri as they ship — one ecosystem, one login."
      : "Prospra today. Architecta, Directorium, and Synceri as they ship — one ecosystem, one login.",
    ctaLabel: "Explore the ecosystem",
    link: { kind: "internal", href: "/#ecosystem" },
  },
  {
    slug: "library",
    stage: "SUPPLY",
    name: "The Library",
    description:
      "Templates, playbooks, and frameworks to download and put to work today — funding, growth, frameworks, and team building.",
    ctaLabel: "Browse The Library",
    link: { kind: "internal", href: "/library" },
  },
] satisfies unknown[];

export const RESOURCE_LAYER: readonly ResourceLayerEntry[] = Object.freeze(
  resourceLayerEntrySchema.array().parse(resourceLayerRaw),
);

/* ------------------------------------------------------------------ */
/* Derived helpers                                                     */
/* ------------------------------------------------------------------ */

export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  live: "Live",
  "now-launching": "Now launching",
  "in-development": "In development",
  planned: "Planned",
  "coming-soon": "Coming soon",
};

/** Statuses shown with a lit (cyan) indicator; the rest get a hollow dot. */
export function isLitStatus(status: ProductStatus): boolean {
  return status === "live" || status === "now-launching";
}

export function getProduct(slug: string): Product {
  const product = PRODUCTS.find((p) => p.slug === slug);
  if (!product) throw new Error(`Unknown product slug: ${slug}`);
  return product;
}

export function getFlagship(): Product {
  const flagship = PRODUCTS.find((p) => p.badge === "FLAGSHIP");
  if (!flagship) throw new Error("Registry has no FLAGSHIP product");
  return flagship;
}

export function getProductsByOrbitalTier(tier: number): Product[] {
  return PRODUCTS.filter((p) => p.orbitalTier === tier);
}

export function getMaxOrbitalTier(): number {
  return Math.max(...PRODUCTS.map((p) => p.orbitalTier));
}
