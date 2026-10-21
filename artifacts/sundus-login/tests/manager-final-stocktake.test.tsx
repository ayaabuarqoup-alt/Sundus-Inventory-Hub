import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { ManagerFinalStocktake } from "../src/workspace/ManagerFinalStocktake";
import { calendarDay } from "../src/workspace/managerInventoryTools";
import { countFixture } from "./staff-count-fixture";
import { seed } from "../src/workspace/workflow";
afterEach(cleanup);
function fixture(){
  const p=countFixture(),day=calendarDay(p.now),record=seed(p.now).records[0];
  p.state.members![0].role="store_manager";
  p.state.records=[
    {...record,id:"LOCAL-SENT",status:"Sent",historical:false,changed:p.now,total:75,draft:{...record.draft,store:0,product:0,qty:"2"}},
    {...record,id:"OTHER-SENT",status:"Sent",historical:false,changed:p.now,total:900,draft:{...record.draft,store:1,product:0,qty:"3"}},
  ];
  p.run=vi.fn();
  return {...p,from:day,to:day};
}
it("shows separate final panels with real branch operational revenue and no invented damage losses",()=>{
  const p=fixture();
  render(<ManagerFinalStocktake {...p}/>);
  expect(screen.getByRole("region",{name:"Financial Stocktake"})).toBeTruthy();
  expect(screen.getByRole("region",{name:"Inventory Stocktake"})).toBeTruthy();
  expect(screen.getAllByText("75.00 ILS").length).toBeGreaterThan(0);
  expect(screen.queryByText("975.00 ILS")).toBeNull();
  fireEvent.click(screen.getByRole("tab",{name:/Damaged & returned/}));
  expect(screen.getAllByText("Not recorded")).toHaveLength(2);
  fireEvent.click(screen.getByRole("tab",{name:/Bestsellers/}));
  expect(screen.getAllByText("Actual table").length).toBeGreaterThan(0);
  expect(p.run).not.toHaveBeenCalled();
});
it("recalculates local thresholds, last-piece badges and alerts from changing stock without writes",()=>{
  const p=fixture(),view=render(<ManagerFinalStocktake {...p}/>);
  fireEvent.click(screen.getByRole("tab",{name:/Low stock & shortages/}));
  const input=screen.getByLabelText("Local alert threshold · Available units");
  expect(screen.getByRole("tab",{name:/Low stock & shortages · 1/})).toBeTruthy();
  fireEvent.change(input,{target:{value:"7"}});
  expect(screen.getByRole("tab",{name:/Low stock & shortages · 3/})).toBeTruthy();
  fireEvent.change(input,{target:{value:""}});
  expect(screen.getByRole("alert").textContent).toContain("whole number");
  fireEvent.change(input,{target:{value:"2"}});
  p.state.baseline[0].available=3; // Two Sent units have already left this baseline.
  view.rerender(<ManagerFinalStocktake {...p}/>);
  expect(screen.getByText("Last piece")).toBeTruthy();
  p.state.baseline[0].available=2;
  view.rerender(<ManagerFinalStocktake {...p}/>);
  expect(screen.getByText("No free stock")).toBeTruthy();
  expect(p.run).not.toHaveBeenCalled();
});
it("appends the final panels only once after both Step 2 and the daily workflow",()=>{
  const source=readFileSync("src/workspace/ManagerInventoryOverview.tsx","utf8");
  expect(source.match(/<ManagerFinalStocktake /g)).toHaveLength(1);
  expect(source.indexOf("<ManagerFinalStocktake ")).toBeGreaterThan(source.indexOf("<ManagerDailyDrafts "));
  expect(source.indexOf("<ManagerFinalStocktake ")).toBeGreaterThan(source.indexOf("<ManagerIncomingOrders "));
});
