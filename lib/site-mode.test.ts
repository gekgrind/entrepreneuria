import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { NextRequest } from "next/server";

import sitemap from "../app/sitemap";
import { proxy } from "../proxy";
import { getPrimaryCta } from "./launch";
import {
  COMING_SOON_PREFIXES,
  decidePublicOnlyAccess,
  getSiteMode,
  NOT_PUBLIC_HEADER,
  PUBLIC_PAGES,
} from "./site-mode";
import { assertFullSiteAction, requireFullSite } from "./site-mode-guard";

const ROOT = join(__dirname, "..");
const ENV_NAMES = [
  "NEXT_PUBLIC_SITE_MODE",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "PUBLIC_AI_TOOLS_ENABLED",
];
const saved = new Map(ENV_NAMES.map((name) => [name, process.env[name]]));

beforeEach(() => {
  for (const name of ENV_NAMES) delete process.env[name];
});
afterEach(() => {
  for (const [name, value] of saved) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function filesNamed(dir: string, name: RegExp): string[] {
  return readdirSync(dir).flatMap((entry) => {
    if (entry === "_archive") return [];
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return filesNamed(path, name);
    return name.test(entry) ? [path] : [];
  });
}

/** app/(auth)/login/page.tsx → /login */
function routePath(file: string): string {
  const segments = relative(join(ROOT, "app"), file)
    .replaceAll("\\", "/")
    .split("/")
    .slice(0, -1)
    .filter((segment) => !/^\(.*\)$/.test(segment));
  return `/${segments.join("/")}`;
}

const pages = filesNamed(join(ROOT, "app"), /^page\.tsx$/).map(routePath);
const routeFiles = filesNamed(join(ROOT, "app"), /^route\.ts$/);
/* Internal preview: answers 404, with no coming-soon redirect. */
const UNLISTED = new Set(["/journey-preview"]);
const INQUIRY = "/api/services/websites/inquiry";

const send = (path: string, init: { method?: string; headers?: Record<string, string> } = {}) =>
  proxy(
    new NextRequest(`http://localhost:3000${path}`, {
      method: init.method ?? "GET",
      headers: { host: "entrepreneuria.io", ...init.headers },
    }),
  );

const passes = (response: Response) => response.headers.get("x-middleware-next") === "1";

describe("getSiteMode", () => {
  it("is public-only unless the value is exactly \"full\"", () => {
    for (const value of [undefined, "", "public", "FULL", "Full", " full", "full ", "true", "1", "on"]) {
      assert.equal(getSiteMode(value), "public", JSON.stringify(value));
    }
    assert.equal(getSiteMode("full"), "full");
  });
});

describe("next.config env", () => {
  it("gives every build an explicit mode, so none is left to the running server", async () => {
    for (const [value, expected] of [[undefined, "public"], ["", "public"], ["FULL", "public"], ["full", "full"]] as const) {
      if (value === undefined) delete process.env.NEXT_PUBLIC_SITE_MODE;
      else process.env.NEXT_PUBLIC_SITE_MODE = value;
      const { default: config } = await import(`../next.config.mjs?mode=${value}`);
      assert.equal(config.env.NEXT_PUBLIC_SITE_MODE, expected, String(value));
    }
  });
});

describe("public-only access", () => {
  it("accounts for every page in app/: listed as public, or known to be unavailable", () => {
    assert.ok(pages.includes("/login") && pages.includes("/"));
    for (const page of pages.filter((path) => !UNLISTED.has(path))) {
      const decision = decidePublicOnlyAccess(page.replace("[industry]", "salons"), "GET");
      assert.ok(
        decision === "allow" || decision === "coming-soon",
        `${page} is not classified in lib/site-mode.ts (${decision})`,
      );
    }
  });

  it("opens no page under a private or dynamic-auth route group", () => {
    const privatePages = ["(app)", "(auth)", "(authenticated)", "chat", "journey-preview"].flatMap((group) =>
      filesNamed(join(ROOT, "app", group), /^page\.tsx$/).map(routePath),
    );
    assert.ok(privatePages.length >= 12);
    for (const page of privatePages) {
      assert.notEqual(decidePublicOnlyAccess(page, "GET"), "allow", page);
    }
  });

  it("denies every endpoint except the self-gated Websites inquiry", () => {
    for (const path of routeFiles.map(routePath)) {
      for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
        assert.equal(
          decidePublicOnlyAccess(path, method),
          path === INQUIRY ? "allow" : "unavailable",
          `${method} ${path}`,
        );
      }
    }
  });

  it("denies unlisted, encoded, nested and re-cased paths", () => {
    for (const path of [
      "/admin", "/%6Cogin", "/Login", "/about/private", "/services/industries/a/b",
      "/services/other", "/privacy.html", "//dashboard",
    ]) {
      assert.notEqual(decidePublicOnlyAccess(path, "GET"), "allow", path);
    }
    for (const path of ["/dashboard/", "/dashboard/x.pdf", "/api/generate/", "/api/x.json", "/auth/callback/"]) {
      assert.notEqual(decidePublicOnlyAccess(path, "GET"), "allow", path);
    }
  });

  it("allows no write to any page, which is how server actions are invoked", () => {
    for (const path of [...PUBLIC_PAGES, "/settings", "/unknown"]) {
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        assert.equal(decidePublicOnlyAccess(path, method), "read-only", `${method} ${path}`);
      }
    }
  });
});

describe("proxy in a public-only build", () => {
  it("serves public pages without Supabase configuration", async () => {
    for (const path of PUBLIC_PAGES) assert.ok(passes(await send(path)), path);
  });

  it("sends private pages to the coming-soon page on the public origin", async () => {
    for (const prefix of COMING_SOON_PREFIXES) {
      const response = await send(`${prefix}/x?next=/secret`);
      assert.equal(response.status, 307, prefix);
      assert.equal(response.headers.get("location"), "https://entrepreneuria.io/coming-soon");
      assert.equal(response.headers.get("set-cookie"), null);
    }
  });

  it("blocks the auth endpoints that otherwise pass straight through", async () => {
    for (const path of ["/auth/callback?code=x", "/auth/confirm?token_hash=x", "/auth/signout"]) {
      const response = await send(path);
      assert.equal(response.status, 503, path);
      assert.ok(!passes(response));
    }
  });

  it("answers 404 for anything unlisted, never proxying it to another origin", async () => {
    for (const path of ["/journey-preview", "/nope?x=1"]) {
      const response = await send(path);
      assert.equal(response.headers.get("x-middleware-rewrite"), null);
      assert.equal(response.headers.get(`x-middleware-request-${NOT_PUBLIC_HEADER}`), "1", path);
    }
  });

  it("refuses server action requests", async () => {
    const response = await send("/", { method: "POST", headers: { "next-action": "0".repeat(42) } });
    assert.equal(response.status, 405);
  });

  it("stays closed when Supabase is configured and AI tools are switched on", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "placeholder";
    process.env.PUBLIC_AI_TOOLS_ENABLED = "true";
    assert.equal((await send("/dashboard")).status, 307);
    assert.equal((await send("/api/auth/user")).status, 503);
    assert.equal((await send("/api/generate", { method: "POST" })).status, 503);
  });
});

describe("not-public rewrite", () => {
  it("is wired to the header the proxy sets", async () => {
    const { default: config } = await import("../next.config.mjs");
    const { beforeFiles, afterFiles } = (await config.rewrites!()) as {
      beforeFiles: Array<{ source: string; has: unknown; destination: string }>;
      afterFiles: unknown[];
    };
    assert.deepEqual(beforeFiles, [
      { source: "/:path*", has: [{ type: "header", key: NOT_PUBLIC_HEADER }], destination: "/_not-public" },
    ]);
    assert.deepEqual(afterFiles, [{ source: "/services", destination: "/services/websites" }]);
  });
});

describe("proxy in a full build", () => {
  it("still fails closed on protected routes without Supabase", async () => {
    process.env.NEXT_PUBLIC_SITE_MODE = "full";
    for (const path of ["/dashboard", "/account", "/settings", "/command-center"]) {
      assert.equal((await send(path)).status, 503, path);
    }
    assert.ok(passes(await send("/login")));
  });
});

describe("private code refuses on its own, without the proxy", () => {
  const request = () => new NextRequest("http://localhost:3000/x", { method: "POST" });

  it("route handlers answer 503", async () => {
    /* `server-only` throws outside a React server build; Next aliases it away. */
    const require = createRequire(__filename);
    const marker = require.resolve("server-only");
    require.cache[marker] = { id: marker, filename: marker, loaded: true, exports: {} } as NodeJS.Module;

    const { DELETE: avatarDelete, POST: avatarPost } = await import("../app/api/account/avatar/route");
    const { GET: authSession } = await import("../app/api/auth/session/route");
    const { GET: authUser } = await import("../app/api/auth/user/route");
    const { POST: waitlist } = await import("../app/api/waitlist/route");
    const { GET: authCallback } = await import("../app/auth/callback/route");
    const { GET: authConfirm } = await import("../app/auth/confirm/route");
    const { GET: signOutPage, POST: signOut } = await import("../app/auth/signout/route");

    const responses = await Promise.all([
      avatarPost(request()), avatarDelete(), authSession(), authUser(), waitlist(request()),
      authCallback(request()), authConfirm(request()), signOutPage(request()), signOut(request()),
    ]);
    for (const response of responses) assert.equal(response.status, 503);
  });

  it("covers every route handler in app/", () => {
    for (const file of routeFiles) {
      const source = readFileSync(file, "utf8");
      const guarded =
        source.includes("publicOnlyUnavailableResponse()") ||
        /* Checks the site mode too (lib/ai/public-tools-flag.test.ts calls all seven). */
        source.includes("publicAiToolsDisabledResponse()") ||
        /* The Websites release gate is its own guard. */
        source.includes("handleInquiryPost(");
      assert.ok(guarded, `${routePath(file)} has no guard`);
    }
  });

  it("layouts render the 404 page and actions throw", () => {
    assert.throws(requireFullSite, (error: unknown) =>
      String((error as { digest?: unknown }).digest).endsWith(";404"));
    assert.throws(assertFullSiteAction, /not available/);
    process.env.NEXT_PUBLIC_SITE_MODE = "full";
    assert.doesNotThrow(requireFullSite);
    assert.doesNotThrow(assertFullSiteAction);
  });

  it("guards every private layout and server action", () => {
    for (const dir of ["(app)", "(auth)", "(authenticated)", "chat", "journey-preview"]) {
      assert.match(readFileSync(join(ROOT, "app", dir, "layout.tsx"), "utf8"), /^\s*requireFullSite\(\);/m, dir);
    }
    const sources = ["app", "components", "lib"].flatMap((dir) => filesNamed(join(ROOT, dir), /\.tsx?$/));
    let actionFiles = 0;
    for (const file of sources) {
      const source = readFileSync(file, "utf8");
      if (!/^\s*["']use server["'];?\s*$/m.test(source)) continue;
      actionFiles += 1;
      assert.match(source, /^\s*assertFullSiteAction\(\);?\s*$/m, relative(ROOT, file));
    }
    assert.equal(actionFiles, 2);
  });
});

describe("public-only links", () => {
  it("never sends the primary action to sign-up", () => {
    for (const state of ["waitlist", "early_access", "live", "paused"] as const) {
      assert.equal(getPrimaryCta(state).href, "/waitlist");
    }
  });

  it("lists only pages it serves in the sitemap", () => {
    for (const { url } of sitemap()) {
      assert.equal(decidePublicOnlyAccess(new URL(url).pathname, "GET"), "allow", url);
    }
  });
});
