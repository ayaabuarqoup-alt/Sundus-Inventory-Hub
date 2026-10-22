import { useState } from "react";
import { ownerData, isOwner } from "./ownerLogic";
import { branchMember, scopedState, commandInScope } from "./branches";
import { OwnerInventory } from "./OwnerInventory";
import { OwnerOrders } from "./OwnerOrders";
import { OwnerReports, OwnerActivity } from "./OwnerReports";
import { OwnerManage } from "./OwnerManage";
import { OwnerBranchReports } from "./OwnerBranchReports";
import type { OwnerProps } from "./OwnerUI";
import { approvalMissing } from "./OrderPresentation";
import { ManagerInventoryOverview } from "./ManagerInventoryOverview";
import { showManagerOverview } from "./managerOverviewMetrics";
import { calendarDay } from "./managerInventoryTools";
import { StaffSales } from "./StaffSales";
import { PreparationWorkspace } from "./PreparationWorkspace";
import { StaffCountWorkspace } from "./StaffCountWorkspace";
export function BranchWorkspace(p: OwnerProps) {
  const owner = isOwner(p.state, p.actor),
    member = branchMember(p.state, p.actor),
    d = ownerData(p.state);
  const [selected, setSelected] = useState(""),
    [section, setSection] = useState(member?.role==="store_staff"?"sales":"inventory");
  const scope = owner
    ? selected === ""
      ? undefined
      : Number(selected)
    : member?.store;
  if (!owner && (!member || scope === undefined))
    return (
      <p className="note warning">
        {p.t(
          "No assigned branch. Ask the Owner to update your account.",
          "لا يوجد فرع مُعيّن. اطلب من المالك تحديث حسابك.",
        )}
      </p>
    );
  const state = scopedState(p.state, p.actor, scope);
  const props: OwnerProps = {
    ...p,
    state,
    scope,
    branchEmployees: true,
    blockedConfirmation: state.records
      .filter((r) => approvalMissing(r, p.state.groups))
      .map((r) => r.id),
    run: async (c) => {
      if (scope !== undefined && !commandInScope(p.state, c, scope))
        return { state: p.state, error: "permission" };
      return p.run(c);
    },
  };
  const items = [
    ...(member?.role === "store_staff" ? [["sales","In-store Sales & Daily History","المبيعات داخل الفرع والسجل اليومي"]] : []),
    ["inventory", "Inventory & Movements", "المخزون والحركات"],
    ["orders", "Orders & Reservations", "الطلبات والحجوزات"],
    ["employees", "Branch Employees", "موظفو الفرع"],
    ["reports", "Branch Reports", "تقارير الفرع"],
    ["activity", "Branch Activity Log", "سجل نشاط الفرع"],
  ].filter(
    ([id]) => id !== "employees" || owner || member?.role === "store_manager",
  );
  return (
    <>
      <div className="branch-banner">
        <div>
          <div className="eyebrow">
            {p.t("BRANCH WORKSPACE", "مساحة عمل الفرع")}
          </div>
          <h2>
            {scope === undefined
              ? p.t("All branches", "كل الفروع")
              : d.stores[scope]?.name[p.ar ? 1 : 0]}
          </h2>
          <small>
            {owner
              ? p.t(
                  "Owner access · shared catalog, independent branch stock.",
                  "وصول المالك · كتالوج مشترك، ومخزون مستقل للفروع.",
                )
              : p.t(
                  "Locked to your assigned branch. Other branches are not accessible.",
                  "مقيد بفرعك المعيّن. لا يمكن الوصول إلى الفروع الأخرى.",
                )}
          </small>
        </div>
        {member?.role==="store_staff"&&<button type="button" className={section==="inventory"?"primary":""} aria-pressed={section==="inventory"} onClick={()=>setSection("inventory")}>
          {p.t("Open stock count","فتح جرد المخزون")}
        </button>}
        {owner && (
          <label>
            {p.t("Selected branch", "الفرع المحدد")}
            <select
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">{p.t("All branches", "كل الفروع")}</option>
              {d.stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name[p.ar ? 1 : 0]}
                  {!s.active ? ` · ${p.t("Inactive", "غير فعال")}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="owner-layout">
        <nav
          className="owner-nav"
          aria-label={p.t("Branch navigation", "تنقل الفرع")}
        >
          {items.map(([id, en, ar]) => (
            <button
              className={section === id ? "active" : ""}
              aria-current={member?.role==="store_staff"&&section===id?"page":undefined}
              key={id}
              onClick={() => setSection(id)}
            >
              {!owner&&id==="orders"?p.t("Online Orders / Orders to Prepare","الطلبات الإلكترونية / طلبات التجهيز"):p.t(en, ar)}
            </button>
          ))}
        </nav>
        <div
          className="owner-content"
          key={`${scope ?? "all"}-${member?.role==="store_staff"?"staff":section}-${p.actor}`}
        >
          {member?.role==="store_staff"&&<div hidden={section!=="sales"}><StaffSales actor={p.actor} branchScope={scope} ar={p.ar} t={p.t} active={section==="sales"}/></div>}
          {section === "inventory" && (member?.role==="store_staff"
            ? <StaffCountWorkspace {...props} onOrders={()=>setSection("orders")} onSales={()=>setSection("sales")}/>
            : showManagerOverview(state, p.actor, section)
            ? <ManagerInventoryOverview key={`${p.actor}-${scope}-${calendarDay(p.now)}`} {...props} onOrders={()=>setSection("orders")}/>
            : <OwnerInventory {...props}/>)}{" "}
          {section === "orders" && (owner&&scope===undefined?<OwnerOrders {...props}/>:<PreparationWorkspace {...props}/>)}{" "}
          {section === "employees" &&
            (owner || member?.role === "store_manager") && (
              <OwnerManage {...props} kind="users" />
            )}
          {section === "reports" && (owner ? <><OwnerBranchReports {...props} /><details className="obr-legacy" data-testid="legacy-reports"><summary>{p.t("Legacy operational reports · historical price estimates", "التقارير التشغيلية القديمة · تقديرات أسعار تاريخية")}</summary><p className="note">{p.t("These older reports estimate revenue from catalog prices and may differ from the saved-price statistics above. Use the branch report above for actual saved sales.", "تقدّر هذه التقارير القديمة الإيراد من أسعار الكتالوج وقد تختلف عن الإحصاءات المحفوظة أعلاه. استخدم تقرير الفرع أعلاه للمبيعات المحفوظة الفعلية.")}</p><OwnerReports {...props} /></details></> : <OwnerReports {...props} />)}{" "}
          {section === "activity" && <OwnerActivity {...props} />}
        </div>
      </div>
    </>
  );
}
