import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

import { isLitStatus, PRODUCT_STATUS_LABELS, PRODUCTS } from "./ecosystem/products";
import { isPublicOnlySite } from "./site-mode";

const ROOT = join(__dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    if (entry === "_archive") return [];
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sources(path);
    return entry.endsWith(".tsx") ? [path] : [];
  });
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe("product status in a public-only build", () => {
  it("is \"Coming soon\" for every product, never lit", () => {
    assert.ok(isPublicOnlySite(), "tests run in the default mode");
    for (const product of PRODUCTS) {
      assert.equal(PRODUCT_STATUS_LABELS[product.status], "Coming soon", product.slug);
      assert.equal(isLitStatus(product.status), false, product.slug);
    }
  });
});

describe("orange buttons", () => {
  /* The AI tool pages, closed in a public-only build, have their own styles. */
  const files = ["app", "components"]
    .flatMap((dir) => sources(join(ROOT, dir)))
    .filter((file) => !relative(ROOT, file).replaceAll("\\", "/").startsWith("app/tools/"));

  it("have readable text (WCAG AA, 4.5:1)", () => {
    const orange = /--brand-orange:\s*(#[0-9a-f]{6})/i.exec(
      readFileSync(join(ROOT, "app/globals.css"), "utf8"),
    )![1];
    let buttons = 0;
    for (const file of files) {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        if (!/bg-\[var\(--brand-orange\)\]|\bbg-human(?!\/)\b/.test(line) || !line.includes("font-semibold")) continue;
        buttons += 1;
        const text = /(?<![\w:])!?text-\[(#[0-9a-f]{6})\]/i.exec(line);
        assert.ok(text, `${relative(ROOT, file)}: no dark text color`);
        assert.ok(contrast(text[1], orange) >= 4.5, `${relative(ROOT, file)}: ${text[1]}`);
        assert.doesNotMatch(line, /hover:bg-/, relative(ROOT, file));
      }
    }
    assert.ok(buttons >= 5);
  });
});
