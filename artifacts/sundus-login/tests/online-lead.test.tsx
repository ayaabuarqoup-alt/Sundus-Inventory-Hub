import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OnlineEmployees } from "../src/workspace/OnlineEmployees";
import { OnlineSales, rangeError } from "../src/workspace/OnlineSales";

const m=vi.hoisted(()=>({action:vi.fn(),sales:vi.fn()}));
const users=[{id:"a1",name:"Rana Haddad",identifier:"rana@x.invalid",role:"online_agent",storeId:null,team:"t",active:true},
  {id:"a2",name:"Omar Saleh",identifier:"omar@x.invalid",role:"online_agent",storeId:null,team:"t",active:false},
  {id:"l1",name:"Lead",identifier:"lead@x.invalid",role:"online_lead",storeId:null,team:"t",active:true}];
vi.mock("@workspace/api-client-react",()=>({
  useSundusAccess:()=>({data:{users,stores:[]},isLoading:false,isError:false,refetch:vi.fn()}),
  useSundusUserAction:()=>({mutateAsync:m.action,isPending:false}),
  useSundusCreateEmployee:()=>({mutateAsync:vi.fn(),isPending:false}),
  useSundusOnlineSales:(p:unknown,o:unknown)=>m.sales(p,o),
  getSundusAccessQueryKey:()=>["access"],getSundusWorkspaceQueryKey:()=>["workspace"],getSundusOnlineSalesQueryKey:(p?:unknown)=>p?["sales",p]:["sales"],
}));
const t=(en:string)=>en;
beforeEach(()=>{m.action.mockReset().mockResolvedValue({});m.sales.mockReset();});
afterEach(cleanup);
const wrap=(ui:React.ReactNode)=>{const c=new QueryClient();const inv=vi.spyOn(c,"invalidateQueries");render(<QueryClientProvider client={c}>{ui}</QueryClientProvider>);return inv;};

it("lists only online agents, filters by status and search",()=>{
  wrap(<OnlineEmployees actor="l1" ar={false} t={t} offline={false}/>);
  expect(screen.getByText("Rana Haddad")).toBeTruthy();expect(screen.queryByText("Lead")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Inactive"}));
  expect(screen.queryByText("Rana Haddad")).toBeNull();expect(screen.getByText("Omar Saleh")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Search employees"),{target:{value:"zzz"}});
  expect(screen.getByText("No employee matches.")).toBeTruthy();
});
it("remove confirms by name, deactivates and invalidates; stays open on failure",async()=>{
  m.action.mockRejectedValueOnce({data:{error:"Scope rejected"}});
  const inv=wrap(<OnlineEmployees actor="l1" ar={false} t={t} offline={false}/>);
  fireEvent.click(screen.getByRole("button",{name:"Remove Rana Haddad"}));
  expect(screen.getByText(/not a permanent delete/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Deactivate access"}));
  await screen.findByText("Scope rejected");
  fireEvent.click(screen.getByRole("button",{name:"Deactivate access"}));
  await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
  expect(m.action).toHaveBeenLastCalledWith({data:{id:"a1",action:"deactivate"}});
  expect(inv).toHaveBeenCalledTimes(3);
});
it("edits name only",async()=>{
  wrap(<OnlineEmployees actor="l1" ar={false} t={t} offline={false}/>);
  fireEvent.click(screen.getByRole("button",{name:"Edit Rana Haddad"}));
  fireEvent.change(screen.getByLabelText("Full name"),{target:{value:" Rana H "}});
  fireEvent.click(screen.getByRole("button",{name:"Save name"}));
  await waitFor(()=>expect(m.action).toHaveBeenCalledWith({data:{id:"a1",action:"profile",name:"Rana H"}}));
});
const report={from:"2025-01-01",to:"2025-01-31",timezone:"Asia/Hebron",team:"t",
  summary:{orders:5,salesOrders:3,units:7,knownRevenueCents:12550,unpricedLines:1,revenueCents:null},
  statuses:[{status:"Sent",orders:3},{status:"Mixed",orders:1}],
  daily:[{date:"2025-01-02",salesOrders:3,units:7,knownRevenueCents:12550,unpricedLines:1}],
  employees:[{id:"a1",name:"Rana Haddad",salesOrders:2,units:5,knownRevenueCents:12550,unpricedLines:0},{id:"legacy-history",name:"x",salesOrders:1,units:2,knownRevenueCents:0,unpricedLines:1}],
  sales:[{id:"s1",orderId:"O1",employeeId:"a1",employeeName:"Rana Haddad",productName:"Lamp",branchName:"Ramallah",quantity:5,revenueCents:12550,date:"2025-01-02"},
    {id:"s2",orderId:"O2",employeeId:"legacy-history",employeeName:"Earlier",productName:"Rug",branchName:"Nablus",quantity:2,revenueCents:null,date:"2025-01-02"}],limitations:[]};
it("renders stats without inventing gross when prices are missing; table filter labelled",()=>{
  m.sales.mockReturnValue({data:{data:report},isLoading:false,isError:false});
  wrap(<OnlineSales actor="l1" t={t}/>);
  expect(screen.getByText("Incomplete")).toBeTruthy();
  expect(screen.getByText("No price")).toBeTruthy();
  expect(m.sales.mock.calls[0][1].query.queryKey).toContain("l1");
  fireEvent.change(screen.getByLabelText("Table filter"),{target:{value:"a1"}});
  expect(screen.queryByText("Rug")).toBeNull();
  expect(screen.getByText(/affects the table below only/)).toBeTruthy();
});
it("invalid ranges hide report and disable the query",()=>{
  m.sales.mockReturnValue({data:{data:report},isLoading:false,isError:false});
  wrap(<OnlineSales actor="l1" t={t}/>);
  fireEvent.change(screen.getByLabelText("From"),{target:{value:"2020-01-01"}});
  expect(screen.getByText(/366 days/)).toBeTruthy();
  expect(screen.queryByText("Incomplete")).toBeNull();
  expect(m.sales.mock.lastCall![1].query.enabled).toBe(false);
  expect(rangeError("2025-02-01","2025-01-01")).toBe("order");
});
it("shows error with retry, no fake values",()=>{
  m.sales.mockReturnValue({data:undefined,isLoading:false,isError:true,error:null,refetch:vi.fn()});
  wrap(<OnlineSales actor="l1" t={t}/>);
  expect(screen.getByRole("alert").textContent).toContain("Could not load");
});
