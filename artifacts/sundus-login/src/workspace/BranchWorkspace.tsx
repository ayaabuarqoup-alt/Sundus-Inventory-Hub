import { useState } from "react";
import { ownerData, isOwner } from "./ownerLogic";
import { branchMember, scopedState, commandInScope } from "./branches";
import { OwnerInventory } from "./OwnerInventory";
import { OwnerOrders } from "./OwnerOrders";
import { OwnerReports, OwnerActivity } from "./OwnerReports";
import { OwnerManage } from "./OwnerManage";
import type { OwnerProps } from "./OwnerUI";
import { approvalMissing } from "./OrderPresentation";
import { ManagerInventoryOverview } from "./ManagerInventoryOverview";
import { showManagerOverview } from "./managerOverviewMetrics";
import { calendarDay } from "./managerInventoryTools";
export function BranchWorkspace(p: OwnerProps) {
  const owner = isOwner(p.state, p.actor),
    member = branchMember(p.state, p.actor),
    d = ownerData(p.state);
  const [selected, setSelected] = useState(""),
    [section, setSection] = useState("inventory");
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
              key={id}
              onClick={() => setSection(id)}
            >
              {p.t(en, ar)}
            </button>
          ))}
        </nav>
        <div
          className="owner-content"
          key={`${scope ?? "all"}-${section}-${p.actor}`}
        >
          {section === "inventory" && (showManagerOverview(state, p.actor, section)
            ? <ManagerInventoryOverview key={`${p.actor}-${scope}-${calendarDay(p.now)}`} {...props}/>
            : <OwnerInventory {...props}/>)}{" "}
          {section === "orders" && <OwnerOrders {...props} />}{" "}
          {section === "employees" &&
            (owner || member?.role === "store_manager") && (
              <OwnerManage {...props} kind="users" />
            )}
          {section === "reports" && <OwnerReports {...props} />}{" "}
          {section === "activity" && <OwnerActivity {...props} />}
        </div>
      </div>
    </>
  );
}
