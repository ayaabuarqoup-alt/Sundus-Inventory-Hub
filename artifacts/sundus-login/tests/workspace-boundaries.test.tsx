import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Person } from "@workspace/api-client-react";

const auth = vi.hoisted(() => ({
  user: null as Person | null,
  failed: false,
  logout: vi.fn(async () => { auth.user = null; }),
  mutate: vi.fn(async () => ({})),
  refetch: vi.fn(async () => ({})),
}));
vi.mock("@workspace/api-client-react", async importOriginal => ({
  ...await importOriginal<object>(),
  useSundusAccount: () => ({ data: { user: auth.user }, isLoading: false, isError: auth.failed, refetch: auth.refetch }),
  useSundusLogout: () => ({ mutateAsync: auth.logout, isPending: false }),
  useSundusLogin: () => ({ mutateAsync: auth.mutate, isPending: false }),
  useSundusValidateLink: () => ({ mutate: auth.mutate, reset: vi.fn() }),
  useSundusAcceptLink: () => ({ mutateAsync: auth.mutate, isPending: false }),
  useSundusChangePin: () => ({ mutateAsync: auth.mutate, isPending: false }),
  useSundusAccess: () => ({ data: { users: [], invitations: [], stores: [] } }),
  useSundusInvite: () => ({ mutateAsync: auth.mutate, isPending: false }),
  useSundusInvitationAction: () => ({ mutateAsync: auth.mutate, isPending: false }),
  useSundusUserAction: () => ({ mutateAsync: auth.mutate, isPending: false }),
}));
import App from "../src/App";

const person = (id = "real-staff"): Person => ({
  id, name: "Real signed-in staff", identifier: "fixture@example.invalid",
  role: "store_staff", storeId: "1", team: null, active: true,
});
beforeEach(() => {
  localStorage.clear();
  auth.user = person(); auth.failed = false;
  auth.logout.mockClear(); auth.mutate.mockClear(); auth.refetch.mockClear();
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Demo must never make a network write"); }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("authenticated local-demo integration", () => {
  it("opens the actual approved order cart, keeps drafts while visiting real Account, and synchronizes language both ways", async () => {
    render(<App/>);
    await screen.findByRole("heading", { name: "One customer. One order cart." });
    const input = screen.getByLabelText("Customer name") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Local draft only" } });
    fireEvent.click(screen.getByRole("button", { name: "العربية" }));
    fireEvent.click(screen.getByRole("button", { name: "حسابي" }));
    expect(screen.getByRole("heading", { name: "حسابي" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("heading", { name: "My account" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Demo workspace" }));
    expect((screen.getByLabelText("Customer name") as HTMLInputElement).value).toBe("Local draft only");
    expect(document.documentElement.lang).toBe("en");
    expect(auth.mutate).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("demo owner exploration cannot grant real management rights or invoke auth mutations", async () => {
    render(<App/>);
    await screen.findByRole("heading", { name: "One customer. One order cart." });
    const selector = screen.getByLabelText("Switch demo role") as HTMLSelectElement;
    const owner = Array.from(selector.options).find(option => option.text.includes("Owner"))!;
    fireEvent.change(selector, { target: { value: owner.value } });
    expect(await screen.findByRole("heading", { name: "Sundus Stock. The company view." })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "My account" }));
    expect(screen.queryByRole("heading", { name: "Team access" })).toBeNull();
    expect(screen.getByText("Store staff")).toBeTruthy();
    expect(auth.user?.role).toBe("store_staff");
    expect(auth.mutate).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("account changes and sign-out discard in-memory demo; anonymous and failed authentication never render it", async () => {
    const view = render(<App/>);
    await screen.findByRole("heading", { name: "One customer. One order cart." });
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "Must be cleared" } });
    auth.user = person("different-real-account"); view.rerender(<App/>);
    await waitFor(() => expect((screen.getByLabelText("Customer name") as HTMLInputElement).value).toBe(""));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(auth.logout).toHaveBeenCalledTimes(1));
    view.rerender(<App/>);
    expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeTruthy();
    expect(screen.queryByText("FRONTEND DEMO")).toBeNull();
    auth.user = person(); auth.failed = true; view.rerender(<App/>);
    expect(screen.queryByText("FRONTEND DEMO")).toBeNull();
    auth.failed = false; view.rerender(<App/>);
    await screen.findByRole("heading", { name: "One customer. One order cart." });
    expect((screen.getByLabelText("Customer name") as HTMLInputElement).value).toBe("");
  });
});
