import {beforeEach,afterEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup,waitFor} from "@testing-library/react";
import {StaffCountWorkspace} from "../src/workspace/StaffCountWorkspace";
import {clearStaffCounts,countKey,countDay,readCount} from "../src/workspace/staffCountTools";
import {countFixture} from "./staff-count-fixture";
vi.mock("../src/workspace/OwnerInventory",()=>({OwnerInventory:()=> <div>Existing stock reference</div>}));
beforeEach(()=>{
 clearStaffCounts();sessionStorage.clear();
 HTMLDialogElement.prototype.showModal=function(){this.setAttribute("open","");};
 HTMLDialogElement.prototype.close=function(){this.removeAttribute("open");};
 vi.spyOn(window,"confirm").mockReturnValue(true);
});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
function setup(){
 const p=countFixture(),run=vi.fn(),onOrders=vi.fn(),onSales=vi.fn();
 const view=render(<StaffCountWorkspace {...p} run={run} onOrders={onOrders} onSales={onSales}/>);
 return {p,run,onOrders,onSales,...view,refresh:()=>view.rerender(<StaffCountWorkspace {...p} run={run} onOrders={onOrders} onSales={onSales}/>)};
}
const table=()=>screen.getByLabelText("Physical count Actual table") as HTMLInputElement;
it("faithful heading, real branch/categories and callbacks; managers and foreign scopes do not render count",()=>{
 const view=setup();
 expect(screen.getByText("Count with confidence.")).toBeTruthy();expect(screen.getByText("Actual branch")).toBeTruthy();
 expect(screen.queryByText("INACTIVE")).toBeNull();expect(screen.getByText("/2")).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Order preparation"}));expect(view.onOrders).toHaveBeenCalledOnce();
 fireEvent.click(screen.getByRole("button",{name:"Open in-store sales"}));expect(view.onSales).toHaveBeenCalledOnce();
 view.p.scope=1;view.refresh();expect(screen.queryByText("Count with confidence.")).toBeNull();
 view.p.scope=0;view.p.state.members![0].role="store_manager";view.refresh();expect(screen.queryByText("Count with confidence.")).toBeNull();
 expect(view.run).not.toHaveBeenCalled();
});
it("opening/closing persist separately including queued changes, resume on navigation and never POST",async()=>{
 const view=setup();
 fireEvent.change(table(),{target:{value:"4"}});
 fireEvent.change(screen.getByLabelText("Count session"),{target:{value:"close"}});
 expect(table().value).toBe("");
 fireEvent.change(table(),{target:{value:"2"}});
 fireEvent.change(screen.getByLabelText("Count session"),{target:{value:"open"}});
 expect(table().value).toBe("4");
 view.unmount();
 const again=setup();expect(table().value).toBe("4");
 expect(readCount(sessionStorage,countKey(view.p.actor,0,countDay(view.p.now),"close")).current?.lines["REAL-A"].quantity).toBe("2");
 expect(view.run).not.toHaveBeenCalled();expect(again.run).not.toHaveBeenCalled();
});
it("polling leaves frozen baseline and edits intact; restart explicitly captures latest; blank clears touched",()=>{
 const view=setup();
 fireEvent.click(screen.getByRole("button",{name:"Increase Actual table"}));expect(table().value).toBe("1");
 fireEvent.click(screen.getByRole("button",{name:"Decrease Actual table"}));expect(table().value).toBe("0");
 fireEvent.change(table(),{target:{value:"-1"}});expect(table().value).toBe("0");
 view.p.state.baseline[0].available=9;view.refresh();
 expect(screen.getByText(/Your baseline and entries have NOT changed/)).toBeTruthy();
 expect(table().value).toBe("0");
 fireEvent.change(table(),{target:{value:""}});expect(table().value).toBe("");
 fireEvent.click(screen.getByRole("button",{name:"Restart draft"}));
 expect(window.confirm).toHaveBeenCalled();expect(screen.queryByText(/Your baseline and entries have NOT changed/)).toBeNull();
 expect(screen.getByText("9")).toBeTruthy();
});
it("review cancel preserves draft; reasons gate local review; successful review is read-only and history has CSV",async()=>{
 const view=setup();
 fireEvent.change(table(),{target:{value:"0"}});
 fireEvent.change(screen.getByLabelText("Physical count Actual lamp"),{target:{value:"2"}});
 await waitFor(()=>expect(screen.getAllByText("Saved in this tab")).toHaveLength(2));
 fireEvent.click(screen.getByRole("button",{name:"Review count"}));
 expect((screen.getByRole("button",{name:"Save reviewed draft locally"}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole("button",{name:"Close"}));expect(table().value).toBe("0");
 fireEvent.change(screen.getByLabelText("Reason Actual table"),{target:{value:"Recount needed"}});
 await waitFor(()=>expect(screen.getAllByText("Saved in this tab")).toHaveLength(2));
 fireEvent.click(screen.getByRole("button",{name:"Review count"}));
 fireEvent.click(screen.getByRole("button",{name:"Save reviewed draft locally"}));
 expect(await screen.findByText(/Reviewed draft saved locally. Not sent to manager/)).toBeTruthy();
 expect(table().disabled).toBe(true);expect(view.run).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Session history"}));
 expect(screen.getByRole("button",{name:"Export CSV"})).toBeTruthy();
 expect(screen.getByText(/Read-only local review/)).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Close"}));
 fireEvent.click(screen.getByRole("button",{name:"New revision"}));expect(table().disabled).toBe(false);expect(table().value).toBe("");
});
it("storage failures are explicit, retry preserves edits; logout cleanup cannot be undone by queued unmount writes",async()=>{
 const view=setup(),write=vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("quota");});
 fireEvent.change(table(),{target:{value:"5"}});
 await screen.findByText(/Local storage unavailable or unreadable/);expect(table().value).toBe("5");
 expect(screen.queryByText("Saved in this tab")).toBeNull();
 write.mockRestore();
 fireEvent.click(screen.getByRole("button",{name:"Retry local storage"}));
 await screen.findByText("Saved in this tab");
 fireEvent.change(table(),{target:{value:"6"}});clearStaffCounts();view.unmount();
 expect(Object.keys(sessionStorage).filter(k=>k.startsWith("sundus-staff-count:"))).toEqual([]);
});
it("Arabic mirrors content and isolated account does not read another account draft",()=>{
 const view=setup();fireEvent.change(table(),{target:{value:"3"}});view.unmount();
 const p=countFixture();p.actor="other-staff";p.state.members![0].id=p.actor;p.ar=true;p.t=(_en,ar)=>ar;
 const other=render(<StaffCountWorkspace {...p} onOrders={()=>{}} onSales={()=>{}}/>);
 expect(screen.getByText("عدّ بوضوح. واطمئن.")).toBeTruthy();
 expect(other.container.querySelector(".staff-count-workspace")?.getAttribute("dir")).toBe("rtl");
 expect((screen.getByLabelText("العد الفعلي طاولة فعلية") as HTMLInputElement).value).toBe("");
});
it("failed review never becomes a reviewed history entry, including after remount",async()=>{
 const view=setup();
 fireEvent.change(table(),{target:{value:"7"}});
 fireEvent.change(screen.getByLabelText("Physical count Actual lamp"),{target:{value:"2"}});
 await waitFor(()=>expect(screen.getAllByText("Saved in this tab")).toHaveLength(2));
 fireEvent.click(screen.getByRole("button",{name:"Review count"}));
 const write=vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("quota");});
 fireEvent.click(screen.getByRole("button",{name:"Save reviewed draft locally"}));
 expect(await screen.findByText(/Review was not saved/)).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Close"}));view.unmount();
 const again=setup();expect(table().value).toBe("7");expect(table().disabled).toBe(false);
 fireEvent.click(screen.getByRole("button",{name:"Session history"}));
 expect(screen.getByText("No reviewed drafts in this session yet.")).toBeTruthy();
 expect(again.run).not.toHaveBeenCalled();write.mockRestore();
});
