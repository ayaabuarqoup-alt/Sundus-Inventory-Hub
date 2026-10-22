import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { BranchTransfer, ManagerDashboard } from "@workspace/sundus-domain/managerTypes";
import { countFixture } from "./staff-count-fixture";
import { ManagerConsole } from "../src/workspace/ManagerConsole";
import { ManagerTransfers } from "../src/workspace/ManagerTransfers";
import { actionAllowed, csvCell, rangeValid } from "../src/workspace/managerConsoleTools";

const mocks=vi.hoisted(()=>({dashboard:null as unknown,mutate:vi.fn(),refetch:vi.fn(),queries:[] as {params:unknown;options:any}[]}));
vi.mock("@workspace/api-client-react",async original=>({...await original<object>(),
  useSundusManagerDashboard:(params:unknown,options:any)=>{mocks.queries.push({params,options});return {data:mocks.dashboard?{data:mocks.dashboard}:undefined,isError:false,isFetching:false,refetch:mocks.refetch};},
  useSundusTransferCommand:()=>({mutateAsync:mocks.mutate,isPending:false}),
}));
vi.mock("../src/workspace/ManagerTrend",()=>({ManagerTrend:()=> <p>Daily trend and accessible table</p>}));
function transfer():BranchTransfer{return {id:"transfer-fixture",type:"loan",sourceId:1,destinationId:2,sourceName:"Source branch",destinationName:"Receiving branch",reason:"Customer order",returnDate:"2027-01-14",status:"Approved",version:3,createdAt:"2026-10-21T10:00:00Z",overdue:false,lines:[{productId:1,name:"Saved table",sku:"TABLE-1",quantity:6,dispatched:2,received:1,returnDispatched:0,returned:0}],events:[]};}
function dashboard():ManagerDashboard{
  const summary={knownGrossCents:4725,unknownRevenueLines:1,units:4,transactions:2,grossCents:null,discountsCents:null,returnsCents:null,netCents:null,cogsCents:null,grossProfitCents:null,grossMargin:null,expensesCents:null,netProfitCents:null};
  return {branch:{id:1,name:"Assigned real branch"},timezone:"Asia/Hebron",from:"2026-10-21",to:"2026-10-21",previousFrom:"2026-10-20",previousTo:"2026-10-20",canApprove:false,actorStoreId:1,summary,previousSummary:{...summary,transactions:0},stores:[{id:1,name:"Source branch"},{id:2,name:"Receiving branch"}],products:[{id:1,sku:"TABLE-1",name:"Saved table",category:"Furniture",active:true,onHand:7,reserved:2,available:5,updated:"2026-10-21"},{id:2,sku:"LAMP-2",name:"Saved lamp",category:"Lighting",active:true,onHand:0,reserved:0,available:0,updated:"2026-10-21"}],availability:[{storeId:1,productId:1,available:5}],sales:[{id:"sale-1",reference:"walkin-saved",channel:"walkin",productId:1,name:"Saved table",category:"Furniture",quantity:3,revenueCents:4725,date:"2026-10-21",at:"2026-10-21T10:00:00Z"},{id:"sale-2",reference:"online-saved",channel:"online",productId:1,name:"Saved table",category:"Furniture",quantity:1,revenueCents:null,date:"2026-10-21",at:"2026-10-21T11:00:00Z"}],daily:[],performance:[{productId:1,name:"Saved table",category:"Furniture",units:4,knownRevenueCents:4725,unknownRevenueLines:1,previousUnits:0,previousRevenueCents:0}],orders:[],transfers:[transfer()],limitations:["Saved price missing for one historical line."]};
}
function props(owner=false){const p=countFixture();p.actor="manager-fixture";p.now=Date.parse("2026-10-21T10:00:00Z");p.state.members![0]={...p.state.members![0],id:p.actor,role:owner?"owner":"store_manager"};return p;}
function mount(owner=false){return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><ManagerConsole {...props(owner)}/></QueryClientProvider>);}
beforeEach(()=>{mocks.dashboard=dashboard();mocks.queries=[];mocks.mutate.mockReset();mocks.refetch.mockReset();mocks.refetch.mockResolvedValue({});sessionStorage.clear();HTMLDialogElement.prototype.showModal=function(){this.setAttribute("open","");};HTMLDialogElement.prototype.close=function(){this.removeAttribute("open");};});
afterEach(cleanup);

describe("manager console authorized data and navigation",()=>{
  it("labels incomplete saved revenue and leaves costs and profit unavailable",()=>{
    mount();expect(screen.getByText("Partial saved sales subtotal")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Financial Reports"}));
    expect(screen.getByText(/Complete gross sales unavailable/)).toBeTruthy();
    expect(screen.getAllByText("Unavailable · not reliably recorded")).toHaveLength(8);
    expect(screen.queryByText(/profit.*47.25/i)).toBeNull();
  });
  it("filters actual saved sales by channel and never inserts a missing price",()=>{
    mount();fireEvent.click(screen.getByRole("button",{name:"Sales"}));
    expect(screen.getByText("Unavailable · no saved price")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Channel"),{target:{value:"walkin"}});
    expect(screen.queryByText("online-saved")).toBeNull();expect(screen.getByText("walkin-saved")).toBeTruthy();
  });
  it("links stock alert to low-stock inventory and exposes no-sales active catalog",()=>{
    mount();fireEvent.click(screen.getByRole("button",{name:/Stock needs attention/}));
    expect((screen.getByLabelText("Show") as HTMLSelectElement).value).toBe("low");
    expect(screen.getByText("Saved lamp")).toBeTruthy();expect(screen.queryByText("Saved table")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Product Performance"}));
    fireEvent.change(screen.getByLabelText("Show"),{target:{value:"slow"}});
    expect(screen.getByText("No sales recorded in this period")).toBeTruthy();
    expect(screen.getByText("No previous sales data")).toBeTruthy();
  });
  it("bootstraps the authorized owner directory but hides reports until branch selection",()=>{
    mount(true);expect(mocks.queries.at(-1)!.options.query.enabled).toBe(true);
    expect(screen.queryByText("Partial saved sales subtotal")).toBeNull();
    fireEvent.change(screen.getByLabelText("Authorized branch"),{target:{value:"1"}});
    expect(mocks.queries.at(-1)!.options.query.enabled).toBe(true);
    expect(mocks.queries.at(-1)!.params).toMatchObject({storeId:1});
  });
  it("uses real non-sequential database branch IDs for Owner selection and approval",async()=>{
    const data=dashboard();
    data.branch={id:22486097,name:"Appended branch"};
    data.stores=[data.branch,{id:22486098,name:"Destination"}];
    data.canApprove=true;data.actorStoreId=null;
    data.transfers=[{...transfer(),status:"PendingApproval",version:0,sourceId:22486097,destinationId:22486098}];
    mocks.dashboard=data;mount(true);
    fireEvent.change(screen.getByLabelText("Authorized branch"),{target:{value:"22486097"}});
    expect(mocks.queries.at(-1)!.params).toMatchObject({storeId:22486097});
    expect(screen.getByText("Partial saved sales subtotal")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Branch Transfers"}));
    fireEvent.click(screen.getByRole("button",{name:"Approve & reserve"}));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Approve & reserve"}));
    await waitFor(()=>expect(mocks.mutate).toHaveBeenCalledOnce());
    expect(mocks.mutate.mock.calls[0][0].data).toMatchObject({action:"approve",transferId:"transfer-fixture",version:0});
  });
  it("never supplies a manager-selected storeId and hides invalid-range reports",()=>{
    mount();expect(mocks.queries.at(-1)!.params).not.toHaveProperty("storeId");
    fireEvent.change(screen.getByLabelText("From · Asia/Hebron"),{target:{value:"2027-01-01"}});
    expect(mocks.queries.at(-1)!.options.query.enabled).toBe(false);expect(screen.queryByText("Partial saved sales subtotal")).toBeNull();
  });
});
describe("transfer permissions, checked counts and recovery",()=>{
  it("gates approval and destination actions while allowing only source dispatch",()=>{
    const data=dashboard();render(<ManagerTransfers data={data} disabled={false} submit={vi.fn()}/>);
    fireEvent.click(screen.getByText(/Source branch → Receiving branch/));
    expect((screen.getByRole("button",{name:"Approve & reserve"}) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button",{name:"Confirm actual receipt"}) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button",{name:"Confirm dispatch"}) as HTMLButtonElement).disabled).toBe(false);
  });
  it("requires actual positive quantities and retains server revision in the confirmed command",async()=>{
    const submit=vi.fn().mockResolvedValue(true),data=dashboard();
    render(<ManagerTransfers data={data} disabled={false} submit={submit}/>);
    fireEvent.click(screen.getByRole("button",{name:"Confirm dispatch"}));
    const modal=screen.getByRole("dialog"),confirm=within(modal).getByRole("button",{name:"Confirm dispatch"});
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(modal).getByRole("spinbutton"),{target:{value:"2"}});
    expect(submit).not.toHaveBeenCalled();fireEvent.click(confirm);
    await waitFor(()=>expect(submit).toHaveBeenCalledOnce());
    expect(submit.mock.calls[0][0]).toMatchObject({action:"dispatch",transferId:"transfer-fixture",version:3,lines:[{productId:1,quantity:2}]});
  });
  it("retains and retries the exact actor-scoped body after uncertainty",async()=>{
    const command={requestId:"exact-uuid",action:"dispatch",transferId:"transfer-fixture",version:3,lines:[{productId:1,quantity:2}]};
    sessionStorage.setItem("sundus-transfer-pending:manager-fixture",JSON.stringify(command));mocks.mutate.mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce({transferId:"transfer-fixture"});
    mount();fireEvent.click(screen.getByRole("button",{name:"Retry exact saved request"}));
    await screen.findByText(/Confirmation unavailable/);
    expect(screen.queryByText(/confirmed by the server/)).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Retry exact saved request"}));
    await screen.findByText(/confirmed by the server/);
    expect(mocks.mutate.mock.calls.map(c=>c[0].data)).toEqual([command,command]);
    expect(sessionStorage.getItem("sundus-transfer-pending:manager-fixture")).toBeNull();
  });
  it("does not blindly retry stale conflicts and requires fresh review",async()=>{
    const command={requestId:"conflict-uuid",action:"approve",transferId:"transfer-fixture",version:2};
    sessionStorage.setItem("sundus-transfer-pending:manager-fixture",JSON.stringify(command));mocks.mutate.mockRejectedValue({status:409,data:{error:"stale"}});
    mount();fireEvent.click(screen.getByRole("button",{name:"Retry exact saved request"}));
    await screen.findByText(/The transfer changed/);
    expect(mocks.mutate).toHaveBeenCalledOnce();expect(mocks.refetch).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button",{name:"Retry exact saved request"})).toBeNull();
  });
  it("requires a real product, integer quantity, reason and a non-past loan return date",()=>{
    const submit=vi.fn();render(<ManagerTransfers data={dashboard()} disabled={false} submit={submit}/>);
    fireEvent.click(screen.getByText("New transfer or loan request"));
    const review=screen.getByRole("button",{name:"Review request"}) as HTMLButtonElement;
    expect(review.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Product 1/),{target:{value:"1"}});
    fireEvent.change(screen.getByLabelText("Requested units"),{target:{value:"2"}});
    fireEvent.change(screen.getByLabelText("Reason"),{target:{value:"Restock customer display"}});
    expect(review.disabled).toBe(false);
    const formType=screen.getAllByLabelText("Type").find(el=>el.closest("form"))!;
    fireEvent.change(formType,{target:{value:"loan"}});
    expect(review.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Expected return date · Asia/Hebron"),{target:{value:"2001-01-01"}});
    expect(review.disabled).toBe(true);expect(submit).not.toHaveBeenCalled();
  });
  it("does not show stale owner branch data while another branch is selected",()=>{
    (mocks.dashboard as ManagerDashboard).stores.push({id:2,name:"Other authorized branch"});
    const p=props(true);p.state.owner!.stores.push({id:1,name:["Other authorized branch","فرع"],active:true,address:""});
    render(<QueryClientProvider client={new QueryClient()}><ManagerConsole {...p}/></QueryClientProvider>);
    fireEvent.change(screen.getByLabelText("Authorized branch"),{target:{value:"1"}});
    expect(screen.getByText("Partial saved sales subtotal")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Authorized branch"),{target:{value:"2"}});
    expect(screen.queryByText("Partial saved sales subtotal")).toBeNull();
    expect(screen.queryByText("Assigned real branch")).toBeNull();
  });
  it("fails safely before POST when recovery storage cannot persist the exact body",async()=>{
    const storage=vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("disabled");});
    mount();fireEvent.click(screen.getByRole("button",{name:"Branch Transfers"}));
    fireEvent.click(screen.getByRole("button",{name:"Confirm dispatch"}));
    const modal=screen.getByRole("dialog");
    fireEvent.change(within(modal).getByRole("spinbutton"),{target:{value:"1"}});
    fireEvent.click(within(modal).getByRole("button",{name:"Confirm dispatch"}));
    await waitFor(()=>expect(screen.getAllByText(/No request has been sent/).length).toBeGreaterThan(0));
    expect(mocks.mutate).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByRole("button",{name:"Back"}));
    expect(screen.queryByRole("button",{name:"Retry exact saved request"})).toBeNull();
    expect((screen.getByRole("button",{name:"Confirm dispatch"}) as HTMLButtonElement).disabled).toBe(true);
    storage.mockRestore();fireEvent.click(screen.getByRole("button",{name:"Check recovery storage"}));
    expect((screen.getByRole("button",{name:"Confirm dispatch"}) as HTMLButtonElement).disabled).toBe(false);
  });
  it("disables consequential actions if initial recovery storage cannot be read",()=>{
    const storage=vi.spyOn(Storage.prototype,"getItem").mockImplementation(()=>{throw new Error("disabled");});
    mount();expect(screen.getByText("Browser recovery storage unavailable")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Branch Transfers"}));
    expect((screen.getByRole("button",{name:"Confirm dispatch"}) as HTMLButtonElement).disabled).toBe(true);
    expect(mocks.mutate).not.toHaveBeenCalled();storage.mockRestore();
  });
  it("uses the existing Arabic toggle for RTL navigation, finance and transfer actions",()=>{
    const p=props();p.ar=true;p.t=(_en,ar)=>ar;
    const view=render(<QueryClientProvider client={new QueryClient()}><ManagerConsole {...p}/></QueryClientProvider>);
    expect(view.container.querySelector(".manager-console")?.getAttribute("dir")).toBe("rtl");
    fireEvent.click(screen.getByRole("button",{name:"التقارير المالية"}));
    expect(screen.getByText("تكلفة البضاعة المباعة")).toBeTruthy();
    expect(screen.getAllByText("غير متاح · غير مسجل بشكل موثوق")).toHaveLength(8);
    fireEvent.click(screen.getByRole("button",{name:"التحويلات بين الفروع"}));
    expect(screen.getByText("طلب تحويل أو إعارة جديد")).toBeTruthy();
    expect((screen.getByRole("button",{name:"الموافقة والحجز"}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button",{name:"تأكيد الإرسال"}));
    expect(screen.getByRole("dialog",{name:"تأكيد الإرسال"})).toBeTruthy();
    expect(screen.getByRole("button",{name:"رجوع"})).toBeTruthy();
  });
  it("allows only correct branch return legs and escapes CSV formulas",()=>{
    const t=transfer();t.status="Received";t.lines[0].received=2;t.lines[0].returnDispatched=1;
    expect(actionAllowed(t,"returnDispatch",1,false)).toBe(false);expect(actionAllowed(t,"returnDispatch",2,false)).toBe(true);
    expect(actionAllowed(t,"returnReceive",1,false)).toBe(true);expect(actionAllowed(t,"approve",2,false)).toBe(false);
    expect(csvCell(" =SUM(A1:A2)")).toBe('"\' =SUM(A1:A2)"');
    expect(rangeValid("2026-02-30","2026-03-01")).toBe(false);
  });
});
