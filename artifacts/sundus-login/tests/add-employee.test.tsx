import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AddEmployee } from "../src/workspace/AddEmployee";

const mocks=vi.hoisted(()=>({save:vi.fn()}));
vi.mock("@workspace/api-client-react",()=>({
  useSundusCreateEmployee:()=>({mutateAsync:mocks.save,isPending:false}),
  useSundusAccess:()=>({data:{stores:[{id:"42",name:"Real branch"}]},isError:false}),
  getSundusAccessQueryKey:()=>["access"], getSundusWorkspaceQueryKey:()=>["workspace"],
}));
beforeEach(()=>{mocks.save.mockReset().mockResolvedValue({id:"created"});});
afterEach(cleanup);
function mount(onlineOnly=false){
  const close=vi.fn(),client=new QueryClient();
  const invalidate=vi.spyOn(client,"invalidateQueries");
  render(<QueryClientProvider client={client}><AddEmployee ar={false} onlineOnly={onlineOnly} close={close}/></QueryClientProvider>);
  for(const [label,value] of [["Full name","New teammate"],["Login email","new@example.invalid"],["Six-digit PIN","908172"],["Confirm PIN","908172"]])
    fireEvent.change(screen.getByLabelText(label),{target:{value}});
  return {close,invalidate};
}
it("owner can open and submit the real branch employee form",async()=>{
  const {close,invalidate}=mount();
  expect(screen.getByRole("dialog")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Role"),{target:{value:"store_staff"}});
  fireEvent.change(screen.getByLabelText("Branch"),{target:{value:"42"}});
  fireEvent.click(screen.getByRole("button",{name:"Create employee"}));
  await waitFor(()=>expect(close).toHaveBeenCalledOnce());
  expect(mocks.save.mock.calls[0][0].data).toMatchObject({role:"store_staff",storeId:"42",email:"new@example.invalid"});
  expect(invalidate).toHaveBeenCalledTimes(2);
});
it("online lead gets only the online-agent option and refreshes lists on success",async()=>{
  const {close}=mount(true);
  expect(screen.getByLabelText("Role").querySelectorAll("option")).toHaveLength(1);
  expect(screen.queryByLabelText("Branch")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Create employee"}));
  await waitFor(()=>expect(close).toHaveBeenCalledOnce());
  expect(mocks.save.mock.calls[0][0].data).toMatchObject({role:"online_agent",storeId:null});
});
it("keeps the form open and shows the server rejection",async()=>{
  const {close}=mount(true);
  mocks.save.mockRejectedValue({data:{error:"An account with this email already exists."}});
  fireEvent.click(screen.getByRole("button",{name:"Create employee"}));
  await waitFor(()=>expect(screen.getByRole("alert").textContent).toContain("already exists"));
  expect(close).not.toHaveBeenCalled();
});
