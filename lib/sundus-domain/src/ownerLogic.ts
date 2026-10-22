import { products, stores } from "./data";
import { membersFor, validateMember, type Member } from "./members";
import { inventoryFor, type State, type Activity } from "./workflow";
import { mayManageBranchCommand } from "./branches";

export type Product = (typeof products)[number] & { active: boolean };
export type Place = {
  id: number;
  /** Server-supplied database ID; the workspace id remains an array index. */
  databaseId?: number;
  name: string[];
  active: boolean;
  address: string;
};
export type Category = { id: number; name: string[]; active: boolean };
export type Movement = {
  id: string;
  product: number;
  store: number;
  type: "increase" | "decrease" | "correction";
  quantity: number;
  before: number;
  after: number;
  reason: string;
  time: number;
  actor: string;
};
export type OwnerData = {
  products: Product[];
  stores: Place[];
  categories: Category[];
  movements: Movement[];
  duration: number;
  notifications: boolean;
  tokens: string[];
};
export const ownerData = (s: State): OwnerData =>
  s.owner ?? {
    products: products.map((p) => ({ ...p, active: true })),
    stores: stores.map((name, id) => ({
      id,
      name: [...name],
      active: true,
      address: "",
    })),
    categories: [
      ...new Map(products.map((p) => [p.category[0], p.category])).values(),
    ].map((name, id) => ({ id, name: [...name], active: true })),
    movements: [],
    duration: 6,
    notifications: true,
    tokens: [],
  };
export const roleNames: Record<Member["role"], [string, string]> = {
  owner: ["Owner", "المالك"],
  online_lead: ["Online Lead", "مسؤول الأونلاين"],
  online_agent: ["Online Agent", "موظف الأونلاين"],
  store_manager: ["Store Manager", "مدير الفرع"],
  store_staff: ["Store Staff", "موظف الفرع"],
};
export const ownerActions: Record<string, [string, string]> = {
  user_saved: ["User updated", "تحديث المستخدم"],
  product_saved: ["Product updated", "تحديث الصنف"],
  category_saved: ["Category updated", "تحديث الفئة"],
  store_saved: ["Store updated", "تحديث الفرع"],
  user_created: ["User created · simulated", "إنشاء مستخدم · تجريبي"],
  user_role: ["User role changed", "تغيير دور المستخدم"],
  user_status: ["User status changed", "تغيير حالة المستخدم"],
  product_created: ["Product created", "إنشاء صنف"],
  category_created: ["Category created", "إنشاء فئة"],
  store_created: ["Store created", "إنشاء فرع"],
  product_status: ["Product activation changed", "تغيير تفعيل الصنف"],
  category_status: ["Category activation changed", "تغيير تفعيل الفئة"],
  store_status: ["Store activation changed", "تغيير تفعيل الفرع"],
  increase: ["Stock increased", "زيادة المخزون"],
  decrease: ["Stock decreased", "نقص المخزون"],
  correction: ["Physical count recorded", "تسجيل الجرد الفعلي"],
  shortage: ["Stock shortage", "عجز المخزون"],
  kept: ["Reservation kept with shortage", "إبقاء حجز مع عجز"],
  settings: ["Settings changed", "تغيير الإعدادات"],
};
export type OwnerCommand = {
  kind: "owner";
  actor: string;
  token: string;
  reason: string;
} & (
  | {
      action: "movement";
      product: number;
      store: number;
      movement: Movement["type"];
      quantity: number;
      expected: number;
    }
  | { action: "settings"; duration: number; notifications: boolean }
  | { action: "keep"; id: string }
  | { action: "user"; member: Member }
  | { action: "product"; product: Product }
  | { action: "category"; category: Category }
  | { action: "store"; store: Place }
);
export const isOwner = (s: State, id: string) =>
  membersFor(s).some(
    (m) => m.id === id && m.role === "owner" && m.status === "active",
  );
export const heldStatus = (status: string) =>
  ["Reserved", "Confirmed", "Preparing"].includes(status);
const bilingual = (name: readonly string[]) =>
  name.length === 2 &&
  name.every((n) => typeof n === "string" && n.trim().length > 0);
export function ownerTransition(
  state: State,
  c: OwnerCommand,
  now: number,
): { state: State; error?: string } {
  if (!isOwner(state, c.actor) && !mayManageBranchCommand(state, c))
    return { state, error: "permission" };
  const actorRole = membersFor(state).find((m) => m.id === c.actor)!.role;
  const d = ownerData(state);
  if (d.tokens.includes(c.token)) return { state };
  if (!c.reason.trim()) return { state, error: "reason" };
  let next: State = {
    ...state,
    owner: { ...d, tokens: [...d.tokens, c.token] },
  };
  let ref = "",
    action = "",
    before: unknown,
    after: unknown,
    store: number | undefined,
    product: number | undefined;
  const fail = (error: string) => ({ state, error });
  if (c.action === "movement") {
    const item = inventoryFor(state).find(
      (i) => i.product === c.product && i.store === c.store,
    );
    if (
      !item ||
      !Number.isSafeInteger(c.quantity) ||
      c.quantity < 0 ||
      (c.movement !== "correction" && c.quantity === 0)
    )
      return fail("quantity");
    const onHand = item.available + item.reserved;
    if (c.expected !== onHand) return fail("stale");
    const result =
      c.movement === "correction"
        ? c.quantity
        : onHand + (c.movement === "increase" ? c.quantity : -c.quantity);
    if (result < 0 || !Number.isSafeInteger(result)) return fail("quantity");
    if (c.movement === "decrease" && result < item.reserved)
      return fail("shortage");
    const movement: Movement = {
      id: `move-${c.token}`,
      product: c.product,
      store: c.store,
      type: c.movement,
      quantity: c.quantity,
      before: onHand,
      after: result,
      reason: c.reason.trim(),
      time: now,
      actor: c.actor,
    };
    next.baseline = state.baseline.map((i) =>
      i.product === c.product && i.store === c.store
        ? { ...i, available: i.available + result - onHand, updated: now }
        : i,
    );
    next.owner = { ...next.owner!, movements: [...d.movements, movement] };
    ref = movement.id;
    action = c.movement;
    before = onHand;
    after = result;
    store = c.store;
    product = c.product;
    if (result < item.reserved)
      next.activities = [
        ...next.activities,
        {
          id: `short-${c.token}`,
          ref,
          action: "owner",
          description: ownerActions.shortage,
          user: c.actor,
          actorRole,
          time: now,
          store,
          product,
          before: result,
          after: item.reserved,
          reason: c.reason,
        },
      ];
  } else if (c.action === "settings") {
    if (!Number.isSafeInteger(c.duration) || c.duration < 1 || c.duration > 72)
      return fail("duration");
    before = { duration: d.duration, notifications: d.notifications };
    after = { duration: c.duration, notifications: c.notifications };
    next.owner = {
      ...next.owner!,
      duration: c.duration,
      notifications: c.notifications,
    };
    ref = "settings";
    action = "settings";
  } else if (c.action === "keep") {
    const r = state.records.find((r) => r.id === c.id);
    if (
      !r ||
      !heldStatus(r.status) ||
      !inventoryFor(state).some(
        (i) =>
          i.product === r.draft.product &&
          i.store === r.draft.store &&
          i.available < 0,
      )
    )
      return fail("transition");
    ref = r.id;
    store = r.draft.store;
    product = r.draft.product;
    before = r.status;
    after = r.status;
    action = "kept";
  } else if (c.action === "user") {
    const m = c.member;
    const old = membersFor(state).find((u) => u.id === m.id);
    if (m.id === c.actor && (m.role !== "owner" || m.status !== "active"))
      return fail("self");
    if (
      !roleNames[m.role] ||
      !["active", "inactive", "pending"].includes(m.status)
    )
      return fail("permission");
    const error = validateMember({ ...m, name: m.name[0] });
    if (error) return fail(error);
    if (!bilingual(m.name)) return fail("name");
    if (
      membersFor(state).some(
        (u) =>
          u.id !== m.id &&
          ((m.email && u.email.toLowerCase() === m.email.toLowerCase()) ||
            (m.phone &&
              u.phone.replace(/\D/g, "") === m.phone.replace(/\D/g, ""))),
      )
    )
      return fail("duplicate");
    if (
      m.role.startsWith("store_") &&
      !d.stores.some((s) => s.id === m.store && s.active)
    )
      return fail("association");
    if (m.role.startsWith("online_") && !m.team.trim())
      return fail("association");
    next.members = old
      ? membersFor(state).map((u) => (u.id === m.id ? { ...old, ...m } : u))
      : [...membersFor(state), { ...m, added: now, addedBy: c.actor }];
    ref = m.id;
    action = !old
      ? "user_created"
      : old.role !== m.role
        ? "user_role"
        : old.status !== m.status
          ? "user_status"
          : "user_saved";
    before = old;
    after = m;
    store = m.store;
  } else if (c.action === "product") {
    const p = c.product;
    const old = d.products.find((p0) => p0.id === p.id);
    if (
      p.id !== (old?.id ?? d.products.length) ||
      !bilingual(p.name) ||
      !p.sku.trim() ||
      !Number.isFinite(p.price) ||
      p.price < 0
    )
      return fail("fields");
    if (
      d.products.some(
        (p0) => p0.id !== p.id && p0.sku.toLowerCase() === p.sku.toLowerCase(),
      )
    )
      return fail("duplicate");
    if (
      !d.categories.some(
        (cat) =>
          cat.name[0] === p.category[0] &&
          (cat.active || old?.category[0] === cat.name[0]),
      )
    )
      return fail("association");
    next.owner = {
      ...next.owner!,
      products: old
        ? d.products.map((p0) => (p0.id === p.id ? p : p0))
        : [...d.products, p],
    };
    if (!old)
      next.baseline = [
        ...state.baseline,
        ...d.stores.map((s) => ({
          product: p.id,
          store: s.id,
          available: 0,
          reserved: 0,
          updated: now,
        })),
      ];
    ref = `product-${p.id}`;
    action = !old
      ? "product_created"
      : old.active !== p.active
        ? "product_status"
        : "product_saved";
    before = old;
    after = p;
    product = p.id;
  } else if (c.action === "category") {
    const cat = c.category;
    const old = d.categories.find((x) => x.id === cat.id);
    if (cat.id !== (old?.id ?? d.categories.length) || !bilingual(cat.name))
      return fail("fields");
    if (
      d.categories.some(
        (x) =>
          x.id !== cat.id &&
          x.name[0].toLowerCase() === cat.name[0].toLowerCase(),
      )
    )
      return fail("duplicate");
    next.owner = {
      ...next.owner!,
      categories: old
        ? d.categories.map((x) => (x.id === cat.id ? cat : x))
        : [...d.categories, cat],
      products: d.products.map((p) =>
        old && p.category[0] === old.name[0]
          ? { ...p, category: [...cat.name] }
          : p,
      ),
    };
    ref = `category-${cat.id}`;
    action = !old
      ? "category_created"
      : old.active !== cat.active
        ? "category_status"
        : "category_saved";
    before = old;
    after = cat;
  } else {
    const s = c.store;
    const old = d.stores.find((x) => x.id === s.id);
    if (s.id !== (old?.id ?? d.stores.length) || !bilingual(s.name))
      return fail("fields");
    if (
      d.stores.some(
        (x) =>
          x.id !== s.id && x.name[0].toLowerCase() === s.name[0].toLowerCase(),
      )
    )
      return fail("duplicate");
    next.owner = {
      ...next.owner!,
      stores: old
        ? d.stores.map((x) => (x.id === s.id ? s : x))
        : [...d.stores, s],
    };
    if (!old)
      next.baseline = [
        ...state.baseline,
        ...d.products.map((p) => ({
          product: p.id,
          store: s.id,
          available: 0,
          reserved: 0,
          updated: now,
        })),
      ];
    ref = `store-${s.id}`;
    action = !old
      ? "store_created"
      : old.active !== s.active
        ? "store_status"
        : "store_saved";
    before = old;
    after = s;
    store = s.id;
  }
  const entry: Activity = {
    id: `owner-${c.token}`,
    ref,
    action: "owner",
    description: ownerActions[action],
    user: c.actor,
    actorName: [...membersFor(state).find((m) => m.id === c.actor)!.name],
    actorRole,
    time: now,
    reason: c.reason.trim(),
    before: before ?? null,
    after: after ?? null,
    store,
    product,
  };
  return { state: { ...next, activities: [...next.activities, entry] } };
}
export function csvCell(value: unknown) {
  let s = String(value ?? "");
  if (/^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}
export const csvText = (headers: string[], rows: unknown[][]) =>
  "\uFEFF" +
  [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
export type ReportFilters = {
  store: string;
  product: string;
  category: string;
  user: string;
  role: string;
  status: string;
  from: string;
  to: string;
};
export function filterReportRows<
  R extends {
    time: number;
    store: number;
    product: number;
    user: string;
    status: string;
  },
>(rows: R[], f: ReportFilters, state: State): R[] {
  const d = ownerData(state);
  return rows.filter(
    (r) =>
      (!f.store || r.store === Number(f.store) - 1) &&
      (!f.product || r.product === Number(f.product) - 1) &&
      (!f.category || d.products[r.product]?.category[0] === f.category) &&
      (!f.user || r.user === f.user) &&
      (!f.role ||
        membersFor(state).find((m) => m.id === r.user)?.role === f.role) &&
      (!f.status || r.status === f.status) &&
      (!f.from || r.time >= new Date(`${f.from}T00:00:00`).getTime()) &&
      (!f.to || r.time <= new Date(`${f.to}T23:59:59.999`).getTime()),
  );
}
