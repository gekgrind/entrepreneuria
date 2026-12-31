/**
 * Checks the finished build in .next against the mode it was built with
 * (docs/public-only-mode.md), over HTTP on 127.0.0.1.
 *
 * The build is served twice: with no site mode in the runtime environment, and
 * with the opposite one plus the AI switch on. Both must behave the same way,
 * because a release keeps the mode it was built with.
 *
 * Run: npm run build && npm run check:site-build -- public
 *      NEXT_PUBLIC_SITE_MODE=full npm run build && npm run check:site-build -- full
 * Needs no secrets: provider keys and Supabase settings are withheld from the
 * servers it starts. Exits 1 on any failure.
 */
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:net";
import { join } from "node:path";

import { PUBLIC_PAGES } from "../lib/site-mode";

const mode = process.argv[2];
if (mode !== "public" && mode !== "full") {
  console.error("Usage: npm run check:site-build -- public|full");
  process.exit(2);
}

const ROOT = join(import.meta.dirname, "..");
const APP = join(ROOT, "app");
const HOST = "entrepreneuria.io";
const START_TIMEOUT_MS = 60_000;
const REQUEST_TIMEOUT_MS = 30_000;
const WITHHELD = /SUPABASE|ANTHROPIC|OPENAI|GHL_|TURNSTILE|WEBSITES_|SITE_MODE|PUBLIC_AI/;

type Answer = { status: number; location: string; headers: Record<string, unknown>; body: string };
type Send = (method: string, path: string, headers?: Record<string, string>, body?: string) => Promise<Answer>;

/** Every route with this file name: app/(auth)/login/page.tsx → /login */
function routes(file: string, dir = APP, path = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isFile()) return entry.name === file ? [path || "/"] : [];
    if (entry.name.startsWith("_")) return [];
    const segment = /^\(.*\)$/.test(entry.name) ? "" : `/${entry.name}`;
    return routes(file, join(dir, entry.name), path + segment);
  });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

const sender = (port: number): Send => (method, path, headers = {}, body) =>
  new Promise((resolve, reject) => {
    const req = request(
      { host: "127.0.0.1", port, method, path, headers: { host: HOST, ...headers }, timeout: REQUEST_TIMEOUT_MS },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            location: res.headers.location ?? "",
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    req.on("timeout", () => req.destroy(new Error(`${method} ${path} timed out`)));
    req.on("error", reject);
    req.end(body);
  });

const results = { passed: 0, failed: 0 };

function checker(label: string) {
  return (name: string, ok: boolean, detail: unknown = "") => {
    if (ok) results.passed += 1;
    else {
      results.failed += 1;
      console.log(`FAIL  [${label}] ${name}  ${String(detail).slice(0, 200)}`);
    }
  };
}
type Check = ReturnType<typeof checker>;

const JSON_HEADERS = { "content-type": "application/json" };
const INQUIRY = "/api/services/websites/inquiry";
const AI_ROUTES = [
  "/api/generate", "/api/financial-projector", "/api/market-analysis", "/api/hiring-assistant",
  "/api/persona-builder", "/api/pitch-deck", "/api/launch-pad/business-model",
];

/** Ids of the build's server actions, so real ones are sent. */
function actionIds(): string[] {
  const manifest = JSON.parse(readFileSync(join(ROOT, ".next/server/server-reference-manifest.json"), "utf8"));
  return Object.keys({ ...manifest.node, ...manifest.edge });
}

async function checkPublic(send: Send, check: Check) {
  const pages = routes("page.tsx");
  const industries = ["/services/industries/handyman", "/services/industries/salons"];
  const open = [...PUBLIC_PAGES, ...industries];
  const links = new Set<string>();

  await Promise.all(open.map(async (path) => {
    const page = await send("GET", path);
    check(`GET ${path} is served`, page.status === 200 && page.body.length > 50, page.status);
    check(`HEAD ${path}`, (await send("HEAD", path)).status === 200);
    for (const [, href] of page.body.matchAll(/href="(\/[^"#]*)/g)) {
      if (!href.startsWith("/_next/") && !href.startsWith("//")) links.add(href.replaceAll("&amp;", "&"));
    }
    if (path.startsWith("/services/templates") || path.startsWith("/services/industries/")) {
      check(`${path} is noindex`, /<meta name="robots" content="[^"]*noindex/.test(page.body));
    }
    if (page.body.includes("<html")) {
      check(`${path} calls no app launched or live`, !/now launching|start free|most popular|real access/i.test(page.body));
    }
  }));
  check("home page has the title the promoter looks for",
    (await send("GET", "/")).body.includes("<title>Entrepreneuria"));
  await Promise.all([...links].map(async (href) => {
    const answer = await send("GET", href);
    check(`link ${href}`, answer.status === 200, `${answer.status} ${answer.location}`);
  }));

  /* Every page that is not public, as a visit, a client navigation and a prefetch. */
  const closed = pages.filter((path) => !PUBLIC_PAGES.has(path) && !path.includes("["));
  check("found the private pages", closed.length >= 18, closed.length);
  await Promise.all(closed.flatMap((path) =>
    [{}, { rsc: "1" }, { rsc: "1", "next-router-prefetch": "1" }].map(async (headers: Record<string, string>) => {
      const answer = await send("GET", path, headers);
      const kind = headers["next-router-prefetch"] ? "prefetch" : headers.rsc ? "navigation" : "visit";
      if (path === "/journey-preview") {
        check(`${kind} ${path} is 404`, answer.status === 404, answer.status);
      } else {
        check(`${kind} ${path} goes to Coming Soon`,
          answer.status === 307 && new URL(answer.location, `https://${HOST}`).pathname === "/coming-soon" &&
            !/127\.0\.0\.1|localhost/.test(answer.location),
          `${answer.status} ${answer.location}`);
        check(`${kind} ${path} sends no page content`, answer.body.length < 200, answer.body.length);
      }
      check(`${kind} ${path} sets no cookie`, !answer.headers["set-cookie"]);
    })));

  const endpoints = routes("route.ts").filter((path) => path !== INQUIRY);
  check("found the private endpoints", endpoints.length >= 14, endpoints.length);
  await Promise.all(endpoints.flatMap((path) =>
    ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"].map(async (method) => {
      const answer = await send(method, path, JSON_HEADERS, method === "POST" ? "{}" : undefined);
      check(`${method} ${path} is refused`, answer.status === 503, answer.status);
    })));
  check("website inquiries are closed", (await send("POST", INQUIRY, JSON_HEADERS, "{}")).status === 404);

  /* "/x.png" is a path the proxy never sees: the action's own check must hold. */
  const ids = actionIds();
  check("found the server actions", ids.length >= 1, ids.length);
  await Promise.all(ids.flatMap((id) => ["/", "/settings", "/x.png"].map(async (path) => {
    const answer = await send("POST", path,
      { "next-action": id, "content-type": "text/plain;charset=UTF-8", origin: `https://${HOST}` }, "[]");
    check(`action ${id.slice(0, 8)} on ${path} is refused`, answer.status >= 400, answer.status);
  })));
}

async function checkFull(send: Send, check: Check, aiSwitchOn: boolean) {
  const login = await send("GET", "/login");
  check("/login is served", login.status === 200, login.status);
  for (const path of ["/dashboard", "/account", "/settings", "/command-center"]) {
    const answer = await send("GET", path);
    check(`${path} asks for sign-in`,
      answer.status === 307 && new URL(answer.location, `https://${HOST}`).pathname === "/login",
      `${answer.status} ${answer.location}`);
  }
  const session = await send("GET", "/api/auth/session");
  check("/api/auth/session is open", session.status === 204, session.status);
  const tool = await send("GET", "/tools/financial-projector");
  check("the AI switch decides the tool pages", tool.status === (aiSwitchOn ? 200 : 404), tool.status);
  await Promise.all(AI_ROUTES.map(async (path) => {
    const answer = await send("POST", path, JSON_HEADERS, "{}");
    check(`the AI switch decides ${path}`,
      aiSwitchOn ? answer.status !== 503 || !/unavailable|not available/.test(answer.body) : answer.status === 503,
      `${answer.status} ${answer.body}`);
  }));
}

async function serve(label: string, settings: Record<string, string>, run: (send: Send, check: Check) => Promise<void>) {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !WITHHELD.test(name)));
  const port = await freePort();
  const send = sender(port);
  const check = checker(label);
  const server = spawn(
    process.execPath,
    [join(ROOT, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)],
    {
      cwd: ROOT,
      env: {
        ...inherited,
        NODE_ENV: "production",
        WEBSITES_SERVICES_MODE: "showcase",
        WEBSITES_CONTACT_EMAIL: "preview@example.test",
        ...settings,
      } as NodeJS.ProcessEnv,
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  let log = "";
  server.stderr!.on("data", (chunk: Buffer) => { log = (log + chunk).slice(-4000); });
  const exited = new Promise<void>((resolve) => server.once("exit", () => resolve()));
  const failedBefore = results.failed;

  try {
    const deadline = Date.now() + START_TIMEOUT_MS;
    for (;;) {
      if (server.exitCode !== null) throw new Error("the server exited early");
      if (await send("GET", "/robots.txt").then((r) => r.status === 200, () => false)) break;
      if (Date.now() > deadline) throw new Error("the server did not start");
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    await run(send, check);
  } catch (error) {
    check("ran to the end", false, error);
  } finally {
    server.kill();
    await exited;
  }
  if (results.failed > failedBefore) console.log(`--- server errors [${label}]\n${log}`);
}

const opposite = mode === "public" ? "full" : "public";
const run = (aiSwitchOn: boolean) => (send: Send, check: Check) =>
  mode === "public" ? checkPublic(send, check) : checkFull(send, check, aiSwitchOn);

await Promise.all([
  serve(`${mode} build, no runtime mode`, {}, run(false)),
  serve(`${mode} build, runtime says ${opposite}, AI switch on`,
    { NEXT_PUBLIC_SITE_MODE: opposite, PUBLIC_AI_TOOLS_ENABLED: "true" }, run(true)),
]);

console.log(`${mode} build: ${results.passed} checks passed, ${results.failed} failed.`);
process.exit(results.failed || !results.passed ? 1 : 0);
