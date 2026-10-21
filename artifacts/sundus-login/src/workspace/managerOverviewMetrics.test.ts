import { test } from "node:test";
import assert from "node:assert/strict";
import { seed, inventoryFor } from "./workflow";
import { managerOverviewMetrics, showManagerOverview } from "./managerOverviewMetrics";
import { readFileSync } from "node:fs";

test("overview is restricted to active managers on inventory, never directory, owner or staff", () => {
  const state = seed(1750000000000);
  for (const role of ["owner", "store_manager", "store_staff"] as const) {
    const fixture = { ...state, members: [{ ...state.members![0], id: "actor", role, status: "active" as const }] };
    assert.equal(showManagerOverview(fixture, "actor", "inventory"), role === "store_manager");
    assert.equal(showManagerOverview(fixture, "actor", "employees"), false);
    assert.equal(showManagerOverview(fixture, "actor", "orders"), false);
    const inactive = { ...fixture, members: [{ ...fixture.members[0], status: "inactive" as const }] };
    assert.equal(showManagerOverview(inactive, "actor", "inventory"), false);
  }
});
test("monitoring uses the selected branch and excludes imported sales from performance", () => {
  const state = seed(1750000000000);
  const snapshot = { ...state, records: state.records.map(r => ({ ...r, historical: true })) };
  const result = managerOverviewMetrics(snapshot, 0);
  assert.equal(result.sentOrders, 0);
  assert.equal(result.sentUnits, 0);
  assert.equal(result.cancelled, 0);
  const rows = inventoryFor(snapshot).filter(i => i.store === 0);
  assert.equal(result.physical, rows.reduce((sum, i) => sum + i.available + i.reserved, 0));
  assert.equal(result.low, rows.filter(i => i.available <= 2).length);
});
test("manager edit keeps server-locked contacts and branch immutable without changing owner Add New", () => {
  const source = readFileSync(new URL("./OwnerManage.tsx", import.meta.url), "utf8");
  assert.ok(source.includes("if (manager && old)"));
  for (const field of ["role", "status", "store", "email", "phone"]) assert.ok(source.includes(`${field}: old.${field}`));
  assert.ok(source.includes('disabled={p.scope !== undefined || manager}'));
  assert.ok(source.includes('label={t("Email", "البريد الإلكتروني")}') && source.includes("readOnly"));
  assert.ok(source.includes("<AddEmployee"));
});
