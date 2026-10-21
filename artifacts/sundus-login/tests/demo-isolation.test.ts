import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root=fileURLToPath(new URL("../src/workspace/",import.meta.url));
test("live workspace uses generated queries and mutations, never seed/local reducer commits",()=>{
  const hook=readFileSync(path.join(root,"useInventory.ts"),"utf8");
  assert.match(hook,/useSundusWorkspace/);assert.match(hook,/await mutation\.mutateAsync/);
  assert.doesNotMatch(hook,/\bseed\(|\btransition\(|localStorage|sessionStorage/);
  const entry=readFileSync(path.join(root,"OnlineTeam.tsx"),"utf8");
  assert.doesNotMatch(entry,/switchActor|setActor|advance\(|setMockOffline|FRONTEND DEMO|Creation simulation/);
  assert.match(entry,/const \{ state, actor/);
});
test("workspace styles stay scoped, with no global document rules",()=>{
  for(const name of readdirSync(root).filter(name=>name.endsWith(".css"))){
    const source=readFileSync(path.join(root,name),"utf8").replace(/^@import.*;\s*/gm,"").trim();
    assert.ok(source.startsWith(".sundus-demo {"),name);
    assert.doesNotMatch(source,/(?:^|\n)\s*(?:html|body|:root)\s*[{,]/,name);
  }
});
