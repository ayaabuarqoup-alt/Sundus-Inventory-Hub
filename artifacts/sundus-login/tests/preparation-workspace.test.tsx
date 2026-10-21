import { beforeEach,afterEach,it,expect,vi } from "vitest";
import { render,screen,fireEvent,cleanup,waitFor } from "@testing-library/react";
import { QueryClient,QueryClientProvider } from "@tanstack/react-query";
import type { PreparationOrder } from "@workspace/api-client-react";
import type { OwnerProps } from "../src/workspace/OwnerUI";
import { preparationFixture } from "./preparation-fixture";
const mocks=vi.hoisted(()=>({orders:[] as PreparationOrder[],mutate:vi.fn(),refetch:vi.fn()}));
vi.mock("@workspace/api-client-react",async original=>({
  ...await original<object>(),
  useSundusPreparation:()=>({data:{orders:mocks.orders,timezone:"Asia/Hebron"},isLoading:false,isError:false,refetch:mocks.refetch}),
  useSundusPreparationCommand:()=>({mutateAsync:mocks.mutate,isPending:false}),
}));
import { PreparationWorkspace } from "../src/workspace/PreparationWorkspace";
const props={actor:"fixture-staff",ar:false,t:(en:string,_ar:string)=>en,scope:0} as OwnerProps;
beforeEach(()=>{
  mocks.orders=[preparationFixture()];mocks.mutate.mockReset();mocks.refetch.mockReset();
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute("open","");};
  vi.spyOn(window,"confirm").mockReturnValue(true);
});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
function mount(){
  const client=new QueryClient();
  const node=()=> <QueryClientProvider client={client}><PreparationWorkspace {...props}/></QueryClientProvider>;
  const view=render(node());
  return {...view,refresh:()=>view.rerender(node())};
}
it("shows actual scoped customer/contact, prominent quantities and missing fields without invented data",()=>{
  mount();fireEvent.click(screen.getByRole("button",{name:"Open preparation"}));
  expect(screen.getByText("Fixture customer")).toBeTruthy();
  expect(screen.getByRole("link",{name:"Call customer"}).getAttribute("href")).toBe("tel:+970599000111");
  expect([...document.querySelectorAll(".prep-quantity strong")].map(n=>n.textContent)).toEqual(["2","1","4"]);
  expect(screen.getByText(/3 product types · 7 total units/)).toBeTruthy();
  expect(screen.getByText(/Keep upright/)).toBeTruthy();expect(screen.getAllByText("Not supplied").length).toBeGreaterThan(3);
  expect(mocks.mutate).not.toHaveBeenCalled();
});
it("polling detects stale versions without clobbering dirty checklist; explicit reload discards only with consent",async()=>{
  const view=mount();fireEvent.click(screen.getByRole("button",{name:"Open preparation"}));
  fireEvent.change(screen.getByLabelText("Status Fixture product 1"),{target:{value:"Prepared"}});
  fireEvent.change(screen.getByLabelText("Note Fixture product 1"),{target:{value:"My unsaved note"}});
  mocks.orders=[{...mocks.orders[0],version:"v2",lines:mocks.orders[0].lines.map((l,i)=>i===0?{...l,status:"Preparing",note:"Another employee saved"}:l)}];
  view.refresh();
  expect(await screen.findByText(/Your local checklist has NOT been overwritten/)).toBeTruthy();
  expect((screen.getByLabelText("Note Fixture product 1") as HTMLTextAreaElement).value).toBe("My unsaved note");
  expect((screen.getByRole("button",{name:"Save preparation progress"}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button",{name:"Discard draft and load latest"}));
  expect(window.confirm).toHaveBeenCalled();
  await waitFor(()=>expect((screen.getByLabelText("Note Fixture product 1") as HTMLTextAreaElement).value).toBe("Another employee saved"));
  expect(mocks.mutate).not.toHaveBeenCalled();
});
it("ready confirmation is explicit and independent from actual handover",async()=>{
  mocks.orders[0].lines.forEach(l=>l.status="Prepared");mocks.orders[0].preparedLines=3;
  mocks.mutate.mockImplementation(async({data})=>{
    const order={...mocks.orders[0],version:"v2",prepStatus:"Ready"};mocks.orders=[order];
    return {order,replayed:false};
  });
  mount();fireEvent.click(screen.getByRole("button",{name:"Open preparation"}));
  fireEvent.click(screen.getByRole("button",{name:"Mark ready for handover"}));
  expect(mocks.mutate).not.toHaveBeenCalled();
  expect(screen.getByText(/It does not charge, dispatch, or complete/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Confirm"}));
  await waitFor(()=>expect(mocks.mutate).toHaveBeenCalledTimes(1));
  expect(mocks.mutate.mock.calls[0][0].data.action).toBe("ready");
  expect((await screen.findByRole("button",{name:"Record actual handover"}) as HTMLButtonElement).disabled).toBe(false);
  expect(mocks.orders[0].lines.every(l=>l.orderStatus==="Preparing")).toBe(true);
});
it("unknown response retains draft and retries identical request; issue note is mandatory",async()=>{
  mocks.mutate.mockRejectedValueOnce(new TypeError("offline")).mockImplementationOnce(async({data})=>{
    const order={...mocks.orders[0],version:"v2",lines:mocks.orders[0].lines.map(l=>({...l,...data.lines.find((p:any)=>p.id===l.id)}))};
    mocks.orders=[order];return {order,replayed:false};
  });
  mount();fireEvent.click(screen.getByRole("button",{name:"Open preparation"}));
  fireEvent.change(screen.getByLabelText("Status Fixture product 1"),{target:{value:"Needs attention"}});
  expect((screen.getByRole("button",{name:"Save preparation progress"}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Note Fixture product 1"),{target:{value:"One damaged box"}});
  fireEvent.click(screen.getByRole("button",{name:"Save preparation progress"}));
  await screen.findByRole("button",{name:"Retry same request"});
  expect((screen.getByLabelText("Note Fixture product 1") as HTMLTextAreaElement).value).toBe("One damaged box");
  const first=mocks.mutate.mock.calls[0][0];
  fireEvent.click(screen.getByRole("button",{name:"Retry same request"}));
  await screen.findByText("Saved in the database.");
  expect(mocks.mutate.mock.calls[1][0]).toEqual(first);
});
