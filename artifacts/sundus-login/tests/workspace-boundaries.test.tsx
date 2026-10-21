import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup,fireEvent,render,screen,waitFor } from "@testing-library/react";
import type { Person } from "@workspace/api-client-react";
import type { State } from "@workspace/sundus-domain/workflow";
const auth=vi.hoisted(()=>({
  user:null as Person|null,failed:false,state:null as State|null,
  logout:vi.fn(async()=>{auth.user=null;}),mutate:vi.fn(async()=>({})),refetch:vi.fn(async()=>({})),
}));
vi.mock("@workspace/api-client-react",async original=>({
  ...await original<object>(),
  useSundusAccount:()=>({data:{user:auth.user},isLoading:false,isError:auth.failed,refetch:auth.refetch}),
  useSundusLogout:()=>({mutateAsync:auth.logout,isPending:false}),
  useSundusLogin:()=>({mutateAsync:auth.mutate,isPending:false}),
  useSundusValidateLink:()=>({mutate:auth.mutate,reset:vi.fn()}),
  useSundusAcceptLink:()=>({mutateAsync:auth.mutate,isPending:false}),
  useSundusChangePin:()=>({mutateAsync:auth.mutate,isPending:false}),
  useSundusAccess:()=>({data:{users:[],invitations:[],stores:[]}}),
  useSundusUserAction:()=>({mutateAsync:auth.mutate,isPending:false}),
  useSundusWorkspace:()=>({data:{state:{...auth.state,members:auth.state?.members?.map(m=>({...m,id:auth.user?.id}))},actor:auth.user?.id,now:Date.now(),revision:1},isLoading:false,isError:false,refetch:auth.refetch}),
  useSundusWorkspaceCommand:()=>({mutateAsync:auth.mutate,isPending:false}),
}));
import App from "../src/App";
const person=(id="real-agent"):Person=>({id,name:"Assigned agent",identifier:"fixture@example.invalid",role:"online_agent",storeId:null,team:"central",active:true});
beforeEach(()=>{
  localStorage.clear();auth.user=person();auth.failed=false;auth.logout.mockClear();auth.mutate.mockClear();
  auth.state={baseline:[{store:0,product:0,available:3,reserved:0,updated:Date.now()}],records:[],activities:[],groups:[],
    members:[{id:auth.user.id,name:["Assigned agent","موظف"],role:"online_agent",team:"central",status:"active",method:"email",email:auth.user.identifier,phone:"",notes:"",added:0,addedBy:""}],
    owner:{products:[{id:0,sku:"TEST",name:["Test product","صنف اختبار"],category:["Test","اختبار"],price:20,active:true}],stores:[{id:0,name:["Test branch","فرع اختبار"],active:true,address:""}],categories:[{id:0,name:["Test","اختبار"],active:true}],movements:[],tokens:[],duration:6,notifications:false}};
});
afterEach(()=>cleanup());
describe("live workspace authentication boundaries",()=>{
  it("opens cart, keeps unsaved draft across Account, synchronizes languages and has no simulated roles",async()=>{
    render(<App/>);await screen.findByRole("heading",{name:"One customer. One order cart."});
    expect(screen.queryByLabelText("Switch demo role")).toBeNull();
    expect(screen.queryByText("FRONTEND DEMO")).toBeNull();
    fireEvent.change(screen.getByLabelText("Customer name"),{target:{value:"Unsaved draft"}});
    fireEvent.click(screen.getByRole("button",{name:"العربية"}));fireEvent.click(screen.getByRole("button",{name:"حسابي"}));
    expect(screen.getByRole("heading",{name:"حسابي"})).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"English"}));
    expect(screen.queryByRole("heading",{name:"Team access"})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Workspace"}));
    expect((screen.getByLabelText("Customer name")as HTMLInputElement).value).toBe("Unsaved draft");
    expect(auth.mutate).not.toHaveBeenCalled();
  });
  it("logout/account changes discard drafts, and anonymous or errored auth cannot render live pages",async()=>{
    const view=render(<App/>);await screen.findByRole("heading",{name:"One customer. One order cart."});
    fireEvent.change(screen.getByLabelText("Customer name"),{target:{value:"Discard me"}});
    auth.user=person("different-account");view.rerender(<App/>);
    await waitFor(()=>expect((screen.getByLabelText("Customer name")as HTMLInputElement).value).toBe(""));
    fireEvent.click(screen.getByRole("button",{name:"Sign out"}));
    await waitFor(()=>expect(auth.logout).toHaveBeenCalledTimes(1));view.rerender(<App/>);
    expect(await screen.findByRole("heading",{name:"Welcome back."})).toBeTruthy();
    expect(screen.queryByRole("heading",{name:"One customer. One order cart."})).toBeNull();
    expect(screen.queryByText("Accept an invitation")).toBeNull();
    const pin=screen.getByLabelText("Your 6-digit PIN")as HTMLInputElement;
    expect(pin.maxLength).toBe(6);expect(pin.pattern).toBe("[0-9]{6}");
    auth.user=person();auth.failed=true;view.rerender(<App/>);
    expect(screen.queryByRole("heading",{name:"One customer. One order cart."})).toBeNull();
  });
});
