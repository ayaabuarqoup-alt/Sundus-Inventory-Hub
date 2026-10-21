import { afterEach,beforeEach,describe,it,expect,vi } from "vitest";
import { fireEvent,render,screen,waitFor,cleanup } from "@testing-library/react";
import { QueryClient,QueryClientProvider } from "@tanstack/react-query";
const mocks=vi.hoisted(()=>({mutate:vi.fn(),refetch:vi.fn(),price:1235}));
vi.mock("@workspace/api-client-react",async original=>({
  ...await original<object>(),
  useSundusStaffSales:()=>({data:{catalog:[{productId:1,name:["Actual fixture product","صنف"],code:"ITEM-1",category:["Decor","ديكور"],unitCents:mocks.price,available:3,active:true}],branch:["Assigned branch","الفرع"],employee:"Fixture staff",today:"2026-10-21",timezone:"Asia/Hebron",daily:{grossCents:0,transactions:0,units:0},receipts:[],limit:100},isLoading:false,isError:false,refetch:mocks.refetch}),
  useSundusCompleteStaffSale:()=>({mutateAsync:mocks.mutate,isPending:false}),
}));
import { StaffSales } from "../src/workspace/StaffSales";
const receipt={id:"saved-reference",employee:"Fixture staff",branch:"Assigned branch",time:"2026-10-21T10:00:00Z",status:"Completed",totalCents:1235,lines:[{productId:1,name:"Actual fixture product",code:"ITEM-1",quantity:1,unitCents:1235,lineCents:1235}]};
const t=(en:string,_ar:string)=>en;
beforeEach(()=>{
  sessionStorage.clear();mocks.mutate.mockReset();mocks.refetch.mockReset();mocks.price=1235;
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute("open","");};
});
afterEach(cleanup);
function mount(){return render(<QueryClientProvider client={new QueryClient()}><StaffSales actor="fixture-staff" ar={false} t={t} active/></QueryClientProvider>);}
async function review(){
  fireEvent.click(screen.getByRole("button",{name:/Actual fixture product/}));
  fireEvent.click(screen.getByRole("button",{name:"Add to basket"}));
  fireEvent.click(screen.getByRole("button",{name:"Review sale"}));
  await screen.findByRole("button",{name:"Confirm sale"});
}
describe("staff live checkout recovery and explicit review",()=>{
  it("never commits on product click/add; network uncertainty preserves exact payload until real receipt arrives",async()=>{
    mocks.mutate.mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce({receipt});
    mount();await review();expect(mocks.mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Confirm sale"}));
    await screen.findByRole("button",{name:"Retry same request"});
    expect(screen.queryByText("Sale completed.")).toBeNull();
    const first=mocks.mutate.mock.calls[0][0];
    expect(JSON.parse(sessionStorage.getItem("sundus-sale:fixture-staff")!).requestId).toBe(first.data.requestId);
    fireEvent.click(screen.getByRole("button",{name:"Retry same request"}));
    await screen.findByText("Sale completed.");
    expect(mocks.mutate.mock.calls[1][0]).toEqual(first);
    expect(sessionStorage.getItem("sundus-sale:fixture-staff")).toBeNull();
    expect(screen.getByText("saved-reference")).toBeTruthy();
  });
  it("price conflict preserves basket, requires a NEW explicit review, and never silently confirms changed prices",async()=>{
    mocks.mutate.mockRejectedValueOnce({status:409,data:{error:"PRICE_CHANGED"}});
    const view=mount();await review();fireEvent.click(screen.getByRole("button",{name:"Confirm sale"}));
    await screen.findByText(/Prices changed. No sale was saved/);
    expect(screen.queryByRole("button",{name:"Confirm sale"})).toBeNull();
    expect(screen.getByRole("button",{name:"Remove Actual fixture product"})).toBeTruthy();
    const first=mocks.mutate.mock.calls[0][0];
    mocks.price=1500;
    view.rerender(<QueryClientProvider client={new QueryClient()}><StaffSales actor="fixture-staff" ar={false} t={t} active/></QueryClientProvider>);
    mocks.mutate.mockResolvedValueOnce({receipt:{...receipt,totalCents:1500}});
    fireEvent.click(screen.getByRole("button",{name:"Review sale"}));
    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button",{name:"Confirm sale"}));
    await waitFor(()=>expect(mocks.mutate).toHaveBeenCalledTimes(2));
    expect(mocks.mutate.mock.calls[1][0].data.requestId).not.toBe(first.data.requestId);
    expect(mocks.mutate.mock.calls[1][0].data.lines[0].expectedUnitCents).toBe(1500);
  });
  it("reload recovery restores the pending id, locks the basket, and does not claim success before response",async()=>{
    sessionStorage.setItem("sundus-sale:fixture-staff",JSON.stringify({requestId:"persisted-key",lines:[{productId:1,quantity:1,expectedUnitCents:1235}]}));
    mocks.mutate.mockResolvedValue({receipt});mount();
    await screen.findByRole("button",{name:"Retry same request"});
    expect(screen.queryByText("Sale completed.")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Retry same request"}));
    await screen.findByText("Sale completed.");
    expect(mocks.mutate.mock.calls[0][0].data.requestId).toBe("persisted-key");
  });
});
