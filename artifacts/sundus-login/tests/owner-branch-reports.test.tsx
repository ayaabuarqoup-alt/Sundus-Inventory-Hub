import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { seed } from "@workspace/sundus-domain/workflow";
import { ownerData } from "@workspace/sundus-domain/ownerLogic";
import { scopedState } from "@workspace/sundus-domain/branches";
const mocks = vi.hoisted(() => ({ calls: [] as { params: { storeId?: number; from?: string; to?: string }; enabled: boolean }[], result: {} as Record<string, unknown>, refetch: vi.fn() }));
vi.mock("@workspace/api-client-react", async (original) => ({
  ...(await original<object>()),
  useSundusManagerDashboard: (params: { storeId?: number; from?: string; to?: string }, opts: { query: { enabled: boolean } }) => {
    mocks.calls.push({ params, enabled: opts.query.enabled });
    return opts.query.enabled ? { refetch: mocks.refetch, ...mocks.result } : { data: undefined, isError: false, refetch: mocks.refetch };
  },
}));
import { OwnerBranchReports, branchDatabaseId, rankBestSellers } from "../src/workspace/OwnerBranchReports";

const now = Date.parse("2026-10-21T10:00:00Z");
const t = (en: string) => en;
function state(ids: (number | undefined)[] = [41, 42, 43, 44]) {
  const s = seed(now), d = ownerData(s);
  return { ...s, owner: { ...d, stores: d.stores.map((x, i) => ({ ...x, databaseId: ids[i], active: i !== 1 })) } };
}
const perf = (productId: number, name: string, units: number, unknown = 0) => ({ productId, name, category: "Decor", units, knownRevenueCents: units * 1000, unknownRevenueLines: unknown, previousUnits: 0, previousRevenueCents: 0 });
function dash(branch: number, extra: Record<string, unknown> = {}) {
  return { branch: { id: branch, name: "B" }, timezone: "Asia/Hebron", from: "2026-10-01", to: "2026-10-21", previousFrom: "", previousTo: "", canApprove: false, actorStoreId: null, products: [], stores: [], availability: [],
    sales: [{ id: "1", reference: "R1", channel: "walkin", productId: 1, name: "Lamp", category: "Decor", quantity: 2, revenueCents: 2000, date: "2026-10-02", at: "" },
      { id: "2", reference: "W9", channel: "online", productId: 2, name: "Old vase", category: "Decor", quantity: 5, revenueCents: null, date: "2026-10-03", at: "" }],
    summary: { knownGrossCents: 2000, unknownRevenueLines: 1, units: 7, transactions: 2 }, previousSummary: { transactions: 0 }, daily: [],
    performance: [perf(1, "Lamp", 2), perf(2, "Old vase", 5, 1)], orders: [], transfers: [], limitations: [], ...extra };
}
function mount(scope: number | undefined, s = state(), actor = "owner-salma") {
  const scoped = scopedState(s, actor, scope);
  return render(<OwnerBranchReports state={scoped} actor={actor} scope={scope} ar={false} t={t} now={now} offline={false} run={async () => ({ state: s })} />);
}
beforeEach(() => { mocks.calls = []; mocks.result = {}; mocks.refetch.mockReset(); });
afterEach(cleanup);

describe("owner branch reports", () => {
  it("maps workspace index to the hydrated database id, never index+1", () => {
    const s = state([41, 7, 99, 12]);
    expect(branchDatabaseId({ state: scopedState(s, "owner-salma", 0), scope: 0 })).toBe(41);
    expect(branchDatabaseId({ state: scopedState(s, "owner-salma", 2), scope: 2 })).toBe(99);
    expect(branchDatabaseId({ state: s, scope: undefined })).toBeUndefined();
    mocks.result = { data: { data: dash(41) }, isError: false };
    mount(0, s);
    expect(mocks.calls.at(-1)).toEqual({ params: { storeId: 41, from: "2026-10-01", to: "2026-10-21" }, enabled: true });
  });
  it("does not query for all branches and shows a choose prompt", () => {
    mount(undefined);
    expect(screen.getByText(/Choose a branch/)).toBeTruthy();
    expect(mocks.calls.every((c) => !c.enabled)).toBe(true);
  });
  it("does not query when the database id is missing", () => {
    mount(0, state([undefined, 42]));
    expect(mocks.calls.every((c) => !c.enabled)).toBe(true);
    expect(screen.getByRole("alert").textContent).toMatch(/no server record/);
  });
  it("ranks best sellers by units including inactive historical products and marks partial revenue", () => {
    mocks.result = { data: { data: dash(42) }, isError: false };
    mount(1);
    expect(mocks.calls.at(-1)?.params.storeId).toBe(42);
    const rows = screen.getAllByTestId(/row-best-/);
    expect(rows[0].textContent).toContain("Old vase");
    expect(screen.getByTestId("metric-revenue").textContent).toMatch(/Partial · 1 lines/);
    expect(screen.getByTestId("metric-units").textContent).toContain("7");
    expect(rankBestSellers([perf(3, "B", 1), perf(4, "A", 1)]).map((r) => r.name)).toEqual(["A", "B"]);
    expect(rankBestSellers([perf(5, "Previous period only", 0)])).toEqual([]);
  });
  it("shows empty state with no performance rows", () => {
    mocks.result = { data: { data: dash(41, { performance: [], sales: [] }) }, isError: false };
    mount(0);
    expect(screen.getByTestId("best-sellers-empty")).toBeTruthy();
  });
  it("hides data on error with retry, and never shows another branch's data", () => {
    mocks.result = { data: { data: dash(41) }, isError: true };
    mount(0);
    expect(screen.queryByTestId("metric-units")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(mocks.refetch).toHaveBeenCalled();
    cleanup();
    mocks.result = { data: { data: dash(41) }, isError: false };
    mount(2);
    expect(screen.queryByTestId("metric-units")).toBeNull();
  });
  it("disables the query on an invalid date range", () => {
    mocks.result = { data: { data: dash(41) }, isError: false };
    mount(0);
    fireEvent.change(screen.getByTestId("input-report-from"), { target: { value: "2026-10-25" } });
    expect(mocks.calls.at(-1)?.enabled).toBe(false);
    expect(screen.getByRole("alert").textContent).toMatch(/valid range/);
  });
  it("renders nothing for non-owners", () => {
    const { container } = mount(0, state(), "store-hala");
    expect(container.innerHTML).toBe("");
  });
});
