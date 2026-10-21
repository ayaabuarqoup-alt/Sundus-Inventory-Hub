import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { countFixture } from "./staff-count-fixture";
import { seed } from "../src/workspace/workflow";
import { ManagerIncomingOrders } from "../src/workspace/ManagerIncomingOrders";
import { managerRestockGroups } from "../src/workspace/managerRestockGroups";
import { readFileSync } from "node:fs";
afterEach(cleanup);

function fixture() {
  const p=countFixture(), sample=seed(p.now).records[0];
  p.state.records=[
    {...sample,id:"LINE-A",groupId:"ORDER-A",historical:false,status:"Confirmed",created:p.now,draft:{...sample.draft,product:0,store:0,qty:"2"}},
    {...sample,id:"LINE-B",groupId:"ORDER-A",historical:false,status:"Preparing",created:p.now,draft:{...sample.draft,product:1,store:0,qty:"1"}},
    {...sample,id:"OTHER",groupId:"OTHER",historical:false,status:"Confirmed",draft:{...sample.draft,product:0,store:1,qty:"8"}},
    {...sample,id:"CLOSED",groupId:"CLOSED",historical:false,status:"Sent",draft:{...sample.draft,product:2,store:0,qty:"1"}},
  ];
  p.run=vi.fn();
  return p;
}
it("groups branch incoming lines into orders and separates product count from total units",()=>{
  const p=fixture(),groups=managerRestockGroups(p.state,0);
  expect(groups).toHaveLength(1);
  expect(groups[0]).toMatchObject({id:"ORDER-A",units:3,products:2,coverage:"sufficient"});
  render(<ManagerIncomingOrders {...p}/>);
  expect(screen.getByText("ORDER-A")).toBeTruthy();
  expect(screen.queryByText("OTHER")).toBeNull();
  fireEvent.click(screen.getByText("View products & stock coverage"));
  expect(screen.getByText("Actual table × 2")).toBeTruthy();
  expect(p.run).not.toHaveBeenCalled();
});
it("reacts immediately to stock and quantity changes without mutation calls, preserving own held coverage",()=>{
  const p=fixture();
  p.state.baseline[0].available=2; // Exactly enough for its own hold; free stock is zero.
  const view=render(<ManagerIncomingOrders {...p}/>);
  const order=screen.getByText("ORDER-A").closest("li")!;
  expect(within(order).getByText("Sufficient Stock")).toBeTruthy();
  p.state.baseline[0].available=1;
  view.rerender(<ManagerIncomingOrders {...p}/>);
  expect(within(order).getByText("Restock Needed")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/Sufficient Stock · 0/}));
  expect(screen.getByText("No orders match this stock filter.")).toBeTruthy();
  p.state.baseline[0].available=5;
  p.state.records[0].draft.qty="3";
  view.rerender(<ManagerIncomingOrders {...p}/>);
  expect(screen.getByText("ORDER-A")).toBeTruthy();
  expect(screen.getByText(/2 product types · 4 units/)).toBeTruthy();
  expect(p.run).not.toHaveBeenCalled();
});
it("marks absent stock unknown rather than promising fulfillment",()=>{
  const p=fixture();p.state.baseline=p.state.baseline.filter(line=>line.product!==1);
  expect(managerRestockGroups(p.state,0)[0].coverage).toBe("unknown");
  render(<ManagerIncomingOrders {...p} ar t={(_en,ar)=>ar}/>);
  expect(screen.getByText("طلبات الأونلاين وحالة التموين")).toBeTruthy();
  expect(screen.getAllByText(/المخزون غير معروف/).length).toBeGreaterThan(0);
});
it("renders Step 2 exactly once after the Step 1 modules, outside the older tabs",()=>{
  const source=readFileSync("src/workspace/ManagerInventoryOverview.tsx","utf8");
  expect(source.match(/<ManagerIncomingOrders /g)).toHaveLength(1);
  expect(source.indexOf("<ManagerIncomingOrders ")).toBeGreaterThan(source.indexOf("<ManagerExchangeDrafts "));
  expect(source.indexOf("<ManagerIncomingOrders ")).toBeLessThan(source.indexOf("<ManagerFinalStocktake "));
});
