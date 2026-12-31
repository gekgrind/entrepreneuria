import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { PublicAiToolGate } from "./PublicAiToolGate";

const TOOLS_DIR = join(__dirname, "../../app/tools");
const ENV_NAMES = ["PUBLIC_AI_TOOLS_ENABLED", "NEXT_PUBLIC_SITE_MODE"];

const is404 = (error: unknown) =>
  String((error as { digest?: unknown }).digest).endsWith(";404");

describe("PublicAiToolGate", () => {
  const saved = new Map(ENV_NAMES.map((name) => [name, process.env[name]]));

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SITE_MODE = "full";
  });
  afterEach(() => {
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  it("renders the 404 page while the tools are disabled", () => {
    delete process.env.PUBLIC_AI_TOOLS_ENABLED;
    assert.throws(() => PublicAiToolGate({ children: "tool" }), is404);
  });

  it("renders the tool unchanged when enabled", () => {
    process.env.PUBLIC_AI_TOOLS_ENABLED = "true";
    assert.equal(PublicAiToolGate({ children: "tool" }), "tool");
  });

  it("renders the 404 page in a public-only build even when enabled", () => {
    process.env.PUBLIC_AI_TOOLS_ENABLED = "true";
    for (const mode of ["public", "FULL"]) {
      process.env.NEXT_PUBLIC_SITE_MODE = mode;
      assert.throws(() => PublicAiToolGate({ children: "tool" }), is404);
    }
    delete process.env.NEXT_PUBLIC_SITE_MODE;
    assert.throws(() => PublicAiToolGate({ children: "tool" }), is404);
  });

  it("wraps every tool page", () => {
    const tools = readdirSync(TOOLS_DIR, { withFileTypes: true }).filter((entry) => entry.isDirectory());
    assert.equal(tools.length, 6);
    for (const { name } of tools) {
      const layout = readFileSync(join(TOOLS_DIR, name, "layout.tsx"), "utf8");
      assert.match(layout, /return <PublicAiToolGate>\{children\}<\/PublicAiToolGate>;/, name);
    }
  });
});
