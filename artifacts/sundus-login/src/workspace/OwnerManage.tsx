import { useState } from "react";
import { AddEmployee } from "./AddEmployee";
import { membersFor, type Member } from "./members";
import {
  ownerData,
  heldStatus,
  roleNames,
  type OwnerCommand,
} from "./ownerLogic";
import { inventoryFor } from "./workflow";
import {
  Table,
  Empty,
  ReviewDialog,
  Field,
  Roles,
  type OwnerProps,
} from "./OwnerUI";

type Kind = "users" | "products" | "categories" | "stores";
type Form = {
  id: string;
  en: string;
  ar: string;
  active: boolean;
  role: Member["role"];
  team: string;
  store: string;
  email: string;
  phone: string;
  notes: string;
  sku: string;
  price: string;
  category: string;
  address: string;
  reason: string;
  status: Member["status"];
};
export function OwnerManage(p: OwnerProps & { kind: Kind }) {
  const { state, t, ar, actor, offline, run, kind } = p,
    d = ownerData(state),
    members = membersFor(state).filter(
      (m) =>
        !p.branchEmployees ||
        (m.role.startsWith("store_") &&
          (p.scope === undefined || m.store === p.scope)),
    ),
    inv = inventoryFor(state);
  const manager =
    membersFor(state).find((m) => m.id === actor)?.role === "store_manager";
  const isOwner = membersFor(state).find(m => m.id === actor)?.role === "owner";
  const [addingEmployee, setAddingEmployee] = useState(false);
  const [search, setSearch] = useState(""),
    [role, setRole] = useState(""),
    [status, setStatus] = useState(""),
    [edit, setEdit] = useState<Form | null>(null),
    [token, setToken] = useState(""),
    [selected, setSelected] = useState<number | null>(null);
  const open = (id?: string) => {
    const f: Form = {
      id: id ?? "",
      en: "",
      ar: "",
      active: true,
      role: p.branchEmployees ? "store_staff" : "online_agent",
      team: p.branchEmployees ? "" : "online-a",
      store: String(p.scope ?? 0),
      email: "",
      phone: "",
      notes: "",
      sku: "",
      price: "0",
      category: d.categories.find((c) => c.active)?.name[0] ?? "",
      address: "",
      reason: "",
      status: "active",
    };
    if (id !== undefined) {
      if (kind === "users") {
        const m = members.find((m) => m.id === id)!;
        Object.assign(f, {
          en: m.name[0],
          ar: m.name[1],
          active: m.status === "active",
          role: m.role,
          team: m.team,
          store: String(m.store ?? 0),
          email: m.email,
          phone: m.phone,
          notes: m.notes,
          status: m.status,
        });
      } else if (kind === "products") {
        const x = d.products[Number(id)];
        Object.assign(f, {
          en: x.name[0],
          ar: x.name[1],
          active: x.active,
          sku: x.sku,
          price: String(x.price),
          category: x.category[0],
        });
      } else {
        const x = (kind === "categories" ? d.categories : d.stores)[Number(id)];
        Object.assign(f, {
          en: x.name[0],
          ar: x.name[1],
          active: x.active,
          address: "address" in x ? x.address : "",
        });
      }
    }
    setEdit(f);
    setToken(crypto.randomUUID());
  };
  const change = (key: keyof Form, value: string | boolean) =>
    setEdit((f) => (f ? { ...f, [key]: value } : f));
  const rows =
    kind === "users"
      ? members.map((m) => ({
          id: m.id,
          name: m.name,
          active: m.status === "active",
          extra: `${t(...roleNames[m.role])} · ${m.role.startsWith("store_") ? d.stores[m.store ?? 0]?.name[ar ? 1 : 0] : m.team}`,
          search: `${m.email} ${m.phone}`,
          role: m.role,
          status: m.status,
        }))
      : (kind === "products"
          ? d.products
          : kind === "categories"
            ? d.categories
            : d.stores
        ).map((x) => ({
          id: String(x.id),
          name: x.name,
          active: x.active,
          extra:
            kind === "products"
              ? `${d.products[x.id].sku} · ${d.products[x.id].category[ar ? 1 : 0]} · ${d.products[x.id].price} ILS`
              : kind === "stores"
                ? d.stores[x.id].address
                : "",
          search:
            kind === "products"
              ? `${d.products[x.id].sku} ${d.products[x.id].category.join(" ")}`
              : "",
          role: "",
          status: x.active ? "active" : "inactive",
        }));
  const filtered = rows.filter(
    (r) =>
      (!role || r.role === role) &&
      (!status || r.status === status) &&
      `${r.name.join(" ")} ${r.search} ${r.extra}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const titles = {
    users: p.branchEmployees
      ? t("Branch Employees", "موظفو الفرع")
      : t("User Management", "إدارة المستخدمين"),
    products: t("Products", "الأصناف"),
    categories: t("Categories", "الفئات"),
    stores: t("Stores", "الفروع"),
  };
  const save = async () => {
    if (!edit) return "fields";
    const f = edit,
      base = { kind: "owner" as const, actor, token, reason: f.reason };
    let command: OwnerCommand;
    if (kind === "users") {
      const old = members.find((m) => m.id === f.id);
      const member: Member = {
        id: old?.id ?? `user-${token}`,
        name: [f.en.trim(), f.ar.trim()],
        role: f.role,
        team: f.team.trim(),
        store: f.role.startsWith("store_") ? Number(f.store) : undefined,
        status: f.status,
        method: f.email ? "email" : "phone",
        email: f.email.trim(),
        phone: f.phone.trim(),
        notes: f.notes,
        added: old?.added ?? p.now,
        addedBy: old?.addedBy ?? actor,
      };
      // Manager profile drafts never change account access, branch or login contacts.
      if (manager && old) {
        Object.assign(member, { role: old.role, status: old.status, store: old.store, team: old.team, email: old.email, phone: old.phone, method: old.method });
      }
      command = { ...base, action: "user", member };
    } else if (kind === "products")
      command = {
        ...base,
        action: "product",
        product: {
          id: f.id === "" ? d.products.length : Number(f.id),
          name: [f.en.trim(), f.ar.trim()],
          active: f.active,
          sku: f.sku.trim(),
          price: Number(f.price),
          category:
            d.categories.find((c) => c.name[0] === f.category)?.name ?? [],
        },
      };
    else if (kind === "categories")
      command = {
        ...base,
        action: "category",
        category: {
          id: f.id === "" ? d.categories.length : Number(f.id),
          name: [f.en.trim(), f.ar.trim()],
          active: f.active,
        },
      };
    else
      command = {
        ...base,
        action: "store",
        store: {
          id: f.id === "" ? d.stores.length : Number(f.id),
          name: [f.en.trim(), f.ar.trim()],
          active: f.active,
          address: f.address,
        },
      };
    return (await run(command)).error;
  };
  return (
    <section className="card">
      <div className="row between">
        <div>
          <div className="eyebrow">{t("COMPANY DIRECTORY", "دليل الشركة")}</div>
          <h2>{titles[kind]}</h2>
        </div>
        <button className="primary" disabled={offline || (kind === "users" && !isOwner)} onClick={() => kind === "users" ? setAddingEmployee(true) : open()}>
          {t("Add new", "إضافة جديد")}
        </button>
      </div>
      <p className="muted">
        {t(
          "Saved to the shared database. Only the owner can add employee login accounts. Public signup is disabled.",
          "تُحفظ في قاعدة البيانات المشتركة. المالك فقط يمكنه إضافة حسابات دخول للموظفين. التسجيل العام معطّل.",
        )}
      </p>
      {addingEmployee && isOwner && <AddEmployee ar={ar} close={() => setAddingEmployee(false)}/>}
      {manager && (
        <p className="note">
          {t(
            "Manage staff in your assigned branch only. Managers, roles and branch assignments are protected.",
            "إدارة موظفي فرعك المعيّن فقط. حسابات المديرين والأدوار وتعيينات الفروع محمية.",
          )}
        </p>
      )}
      <div className="reservation-filters">
        <Field
          label={t("Search", "بحث")}
          value={search}
          onChange={setSearch}
          required={false}
        />
        {kind === "users" && (
          <Roles value={role} onChange={setRole} t={t} all />
        )}
        <label>
          {t("Status", "الحالة")}
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t("All statuses", "كل الحالات")}</option>
            <option value="active">{t("Active", "فعال")}</option>
            <option value="inactive">{t("Inactive", "غير فعال")}</option>
            {kind === "users" && (
              <option value="pending">{t("Pending", "معلق")}</option>
            )}
          </select>
        </label>
        <button
          onClick={() => {
            setSearch("");
            setRole("");
            setStatus("");
          }}
        >
          {t("Reset filters", "إعادة ضبط المرشحات")}
        </button>
      </div>
      <Table
        headers={[
          t("Name / details", "الاسم / التفاصيل"),
          t("Status", "الحالة"),
          t("Manage", "إدارة"),
        ]}
      >
        {filtered.map((r) => (
          <tr key={r.id}>
            <td>
              <strong>{r.name[ar ? 1 : 0]}</strong>
              <small>{r.extra}</small>
              {kind === "users" && <small>{r.search}</small>}
            </td>
            <td>
              <span className={`chip ${r.active ? "" : "neutral"}`}>
                {r.status === "pending"
                  ? t("Pending", "معلق")
                  : r.active
                    ? t("Active", "فعال")
                    : t("Inactive", "غير فعال")}
              </span>
            </td>
            <td>
              <div className="row">
                <button
                  disabled={offline || (manager && r.role !== "store_staff")}
                  onClick={() => open(r.id)}
                >
                  {t("Edit / status", "تعديل / الحالة")}
                </button>
                {kind === "stores" && (
                  <button onClick={() => setSelected(Number(r.id))}>
                    {t("View inventory", "عرض المخزون")}
                  </button>
                )}
              </div>
            </td>
          </tr>
        ))}
      </Table>
      {!filtered.length && <Empty t={t} />}
      {kind === "stores" && selected !== null && (
        <section className="note">
          <div className="row between">
            <h3>{d.stores[selected].name[ar ? 1 : 0]}</h3>
            <button onClick={() => setSelected(null)}>
              {t("Close details", "إغلاق التفاصيل")}
            </button>
          </div>
          <p>
            {t(
              "Active reservations / pending orders",
              "الحجوزات الفعالة / الطلبات المعلقة",
            )}
            :{" "}
            {
              state.records.filter(
                (r) => r.draft.store === selected && heldStatus(r.status),
              ).length
            }
          </p>
          <Table
            headers={[
              t("Product", "الصنف"),
              t("On hand", "الفعلي"),
              t("Reserved", "المحجوز"),
              t("Available", "المتاح"),
            ]}
          >
            {inv
              .filter((i) => i.store === selected)
              .map((i) => (
                <tr key={i.product}>
                  <td>{d.products[i.product].name[ar ? 1 : 0]}</td>
                  <td>{i.available + i.reserved}</td>
                  <td>{i.reserved}</td>
                  <td>{i.available}</td>
                </tr>
              ))}
          </Table>
        </section>
      )}
      {edit && (
        <ReviewDialog
          title={`${edit.id ? t("Edit", "تعديل") : t("Add", "إضافة")} · ${titles[kind]}`}
          t={t}
          offline={offline}
          onClose={() => setEdit(null)}
          onSave={save}
          review={
            <>
              <p>
                <strong>
                  {edit.en} / {edit.ar}
                </strong>
              </p>
              <p>
                {t("Status", "الحالة")}:{" "}
                {(kind === "users" ? edit.status === "active" : edit.active)
                  ? t("Active", "فعال")
                  : edit.status === "pending" && kind === "users"
                    ? t("Pending", "معلق")
                    : t("Inactive", "غير فعال")}
              </p>
              {kind === "users" && (
                <p>
                  {t(...roleNames[edit.role])} · {edit.team} · {edit.email} ·{" "}
                  {edit.phone}
                </p>
              )}
              {kind === "products" && (
                <p>
                  {edit.sku} · {edit.price} ILS ·{" "}
                  {
                    d.categories.find((c) => c.name[0] === edit.category)?.name[
                      ar ? 1 : 0
                    ]
                  }
                </p>
              )}
              {kind === "stores" && !edit.active && (
                <p className="note warning">
                  {t(
                    "Deactivation blocks new reservations. Existing reservations and pending orders remain:",
                    "التعطيل يمنع الحجوزات الجديدة. الحجوزات والطلبات القائمة تبقى:",
                  )}{" "}
                  {
                    state.records.filter(
                      (r) =>
                        r.draft.store === Number(edit.id) &&
                        heldStatus(r.status),
                    ).length
                  }
                </p>
              )}
              <p>
                {t("Reason", "السبب")}: {edit.reason}
              </p>
              <p>
                {t(
                  "Historical records remain unchanged.",
                  "تبقى السجلات التاريخية محفوظة.",
                )}
              </p>
            </>
          }
        >
          <Field
            label={manager && kind === "users" ? t("Full Name (English)", "الاسم الكامل (بالإنجليزية)") : t("English name", "الاسم الإنجليزي")}
            value={edit.en}
            onChange={(v) => change("en", v)}
          />
          <Field
            label={manager && kind === "users" ? t("Full Name (Arabic)", "الاسم الكامل (بالعربية)") : t("Arabic name", "الاسم العربي")}
            value={edit.ar}
            onChange={(v) => change("ar", v)}
          />
          {kind === "users" ? (
            <>
              <Roles
                value={edit.role}
                onChange={(v) => change("role", v)}
                t={t}
                disabled={edit.id === actor || manager}
                allowed={
                  p.branchEmployees
                    ? ["store_manager", "store_staff"]
                    : undefined
                }
              />
              <label>
                {t("Account status", "حالة الحساب")}
                <select
                  disabled={edit.id === actor || manager}
                  value={edit.status}
                  onChange={(e) => change("status", e.target.value)}
                >
                  <option value="active">{t("Active", "فعال")}</option>
                  <option value="inactive">{t("Inactive", "غير فعال")}</option>
                  <option value="pending">{t("Pending", "معلق")}</option>
                </select>
              </label>
              {edit.id === actor && (
                <p className="note">
                  {t(
                    "Your Owner role and active status are protected.",
                    "دور المالك وحالة حسابك الفعالة محميان.",
                  )}
                </p>
              )}
              <Field
                label={t("Email", "البريد الإلكتروني")}
                type="email"
                readOnly
                value={edit.email}
                required={!edit.phone}
                onChange={(v) => change("email", v)}
              />
              <Field
                label={manager ? t("Phone Number", "رقم الهاتف") : t("Phone", "الهاتف")}
                readOnly
                value={edit.phone}
                required={!edit.email}
                onChange={(v) => change("phone", v)}
              />
              {edit.role.startsWith("online_") && (
                <Field
                  label={t("Team", "الفريق")}
                  value={edit.team}
                  onChange={(v) => change("team", v)}
                />
              )}{" "}
              {edit.role.startsWith("store_") && (
                <label>
                  {manager ? t("Store Branch", "فرع الموظف") : t("Store", "الفرع")}
                  <select
                    disabled={p.scope !== undefined || manager}
                    value={edit.store}
                    onChange={(e) => change("store", e.target.value)}
                  >
                    {d.stores
                      .filter(
                        (s) =>
                          (s.active || (manager && s.id === Number(edit.store))) &&
                          (p.scope === undefined || s.id === p.scope),
                      )
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name[ar ? 1 : 0]}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {manager && <p className="note text-sm">
                {t("The Owner must change an employee’s branch or access. Email and phone are login contact details and cannot be edited here. Only permitted profile fields are saved; no transfer is simulated.", "يجب أن يغيّر المالك فرع الموظف أو صلاحياته. البريد والهاتف بيانات دخول ولا يمكن تعديلهما هنا. تُحفظ حقول الملف المسموحة فقط؛ لا تُحاكى أي عملية نقل.")}
              </p>}
              <Field
                label={t("Notes", "ملاحظات")}
                required={false}
                value={edit.notes}
                onChange={(v) => change("notes", v)}
              />
            </>
          ) : (
            <label>
              {t("Status", "الحالة")}
              <select
                value={String(edit.active)}
                onChange={(e) => change("active", e.target.value === "true")}
              >
                <option value="true">{t("Active", "فعال")}</option>
                <option value="false">{t("Inactive", "غير فعال")}</option>
              </select>
            </label>
          )}
          {kind === "products" && (
            <>
              <Field
                label={t("SKU", "رمز الصنف")}
                value={edit.sku}
                onChange={(v) => change("sku", v)}
              />
              <Field
                label={t(
                  "Unit price · ILS",
                  "سعر الوحدة · شيكل · تجريبي",
                )}
                type="number"
                min={0}
                value={edit.price}
                onChange={(v) => change("price", v)}
              />
              <label>
                {t("Category", "الفئة")}
                <select
                  value={edit.category}
                  onChange={(e) => change("category", e.target.value)}
                >
                  {d.categories
                    .filter((c) => c.active || c.name[0] === edit.category)
                    .map((c) => (
                      <option key={c.id} value={c.name[0]}>
                        {c.name[ar ? 1 : 0]}
                      </option>
                    ))}
                </select>
              </label>
            </>
          )}
          {kind === "stores" && (
            <Field
              label={t("Address / details", "العنوان / التفاصيل")}
              required={false}
              value={edit.address}
              onChange={(v) => change("address", v)}
            />
          )}
          <Field
            label={t("Reason for change", "سبب التغيير")}
            value={edit.reason}
            onChange={(v) => change("reason", v)}
          />
        </ReviewDialog>
      )}
    </section>
  );
}
