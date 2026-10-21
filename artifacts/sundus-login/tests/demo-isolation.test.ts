import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../src/workspace/", import.meta.url));
test("all copied demo modules remain frontend-local, without storage, credentials, APIs or cross-artifact imports", () => {
  for (const name of readdirSync(root).filter(name => /\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts"))) {
    const source = readFileSync(path.join(root, name), "utf8");
    assert.doesNotMatch(source, /@workspace\/(?:api|db)|mockup-sandbox|fetch\s*\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|\/api\//, name);
    assert.doesNotMatch(source, /from\s*["']\.\.\//, `cross-directory import in ${name}`);
  }
});
test("every copied stylesheet is nested under the demo wrapper with no global document rules", () => {
  for (const name of readdirSync(root).filter(name => name.endsWith(".css"))) {
    const source = readFileSync(path.join(root, name), "utf8").replace(/^@import.*;\s*/gm, "").trim();
    assert.ok(source.startsWith(".sundus-demo {"), name);
    assert.ok(source.endsWith("}"), name);
    assert.doesNotMatch(source, /(?:^|\n)\s*(?:html|body|:root)\s*[{,]/, name);
  }
});
