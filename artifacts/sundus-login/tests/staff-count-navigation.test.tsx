import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { countFixture } from "./staff-count-fixture";
import { BranchWorkspace } from "../src/workspace/BranchWorkspace";
import { clearStaffCounts } from "../src/workspace/staffCountTools";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("../src/workspace/StaffSales",()=>({StaffSales:()=> <p>Staff sales workspace</p>}));
vi.mock("../src/workspace/PreparationWorkspace",()=>({PreparationWorkspace:()=> <p>Assigned preparation workspace</p>}));
beforeEach(()=>{sessionStorage.clear();clearStaffCounts();});
afterEach(cleanup);

it("opens the real Count design from the staff shortcut and existing Inventory navigation",()=>{
  const p=countFixture();p.run=vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><BranchWorkspace {...p}/></QueryClientProvider>);
  expect(screen.getByText("Staff sales workspace")).toBeTruthy();
  expect(screen.queryByText("Count with confidence.")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Open stock count"}));
  expect(screen.getByRole("heading",{name:"Count with confidence."})).toBeTruthy();
  expect(screen.getByText("A clear count. A calmer shift.")).toBeTruthy();
  expect(screen.getByLabelText("Count session")).toBeTruthy();
  const nav=screen.getByRole("navigation",{name:"Branch navigation"});
  expect(within(nav).getByRole("button",{name:"Inventory & Movements"}).getAttribute("aria-current")).toBe("page");
  fireEvent.click(screen.getByRole("button",{name:"Order preparation"}));
  expect(screen.getByText("Assigned preparation workspace")).toBeTruthy();
  fireEvent.click(within(nav).getByRole("button",{name:"Inventory & Movements"}));
  expect(screen.getByRole("heading",{name:"Count with confidence."})).toBeTruthy();
  expect(p.run).not.toHaveBeenCalled();
});
it("keeps the staff shortcut branch-scoped and supports the Arabic count design",()=>{
  const p=countFixture();p.ar=true;p.t=(_en,ar)=>ar;
  const view=render(<BranchWorkspace {...p}/>);
  fireEvent.click(screen.getByRole("button",{name:"فتح جرد المخزون"}));
  expect(screen.getByText("عدّ بوضوح. واطمئن.")).toBeTruthy();
  expect(screen.getAllByText("الفرع الفعلي").length).toBeGreaterThan(0);
  view.unmount();
  p.state.members![0].role="store_manager";
  render(<QueryClientProvider client={new QueryClient()}><BranchWorkspace {...p}/></QueryClientProvider>);
  expect(screen.queryByRole("button",{name:"فتح جرد المخزون"})).toBeNull();
  expect(screen.queryByText("عدّ بوضوح. واطمئن.")).toBeNull();
});
it("does not blank the staff page when embedded browsers lack native dialog methods",()=>{
  const p=countFixture();
  const modal=Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype,"showModal");
  const close=Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype,"close");
  Object.defineProperty(HTMLDialogElement.prototype,"showModal",{value:undefined,configurable:true,writable:true});
  Object.defineProperty(HTMLDialogElement.prototype,"close",{value:undefined,configurable:true,writable:true});
  try {
    render(<BranchWorkspace {...p}/>);
    fireEvent.click(screen.getByRole("button",{name:"Open stock count"}));
    expect(screen.getByRole("heading",{name:"Count with confidence."})).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Session history"}));
    expect(screen.getByRole("dialog").hasAttribute("open")).toBe(true);
    fireEvent.keyDown(document,{key:"Escape"});
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement?.textContent).toMatch(/history/i);
  } finally {
    cleanup();
    if(modal)Object.defineProperty(HTMLDialogElement.prototype,"showModal",modal);else Reflect.deleteProperty(HTMLDialogElement.prototype,"showModal");
    if(close)Object.defineProperty(HTMLDialogElement.prototype,"close",close);else Reflect.deleteProperty(HTMLDialogElement.prototype,"close");
  }
});
