import type { PoolClient } from "@workspace/db";
import type { State } from "@workspace/sundus-domain/workflow";
import { inventoryFor } from "@workspace/sundus-domain/workflow";
import type { Reservation } from "@workspace/sundus-domain/data";
import type { OwnerData } from "@workspace/sundus-domain/ownerLogic";
import type { Member } from "@workspace/sundus-domain/members";
import { sumRequests } from "@workspace/sundus-domain/orderEditing";
import type { Account } from "./sundus-auth";
import type { Preparation } from "./preparation";

export type Metadata = {
  preparation?: Record<string,Preparation>;
  state?: State;
  reservationIds?: Record<string, number>;
  salesIds?: Record<string, number>;
  retired?: number[];
};
export type Loaded = { state: State; meta: Metadata; storeIds: number[]; productIds: number[]; users: Record<string, number>; preparationSources?:Record<string,unknown> };
const millis = (value: unknown) => new Date(value as string).getTime();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Relational tables are re-read on every transaction. JSON stores only missing
// workflow semantics (groups, snapshots, translations, status detail, audit).
export async function hydrate(db: PoolClient, meta: Metadata): Promise<Loaded> {
  const stores = (await db.query("SELECT * FROM stores ORDER BY store_id")).rows;
  const products = (await db.query("SELECT * FROM items ORDER BY item_id")).rows;
  const users = (await db.query(`SELECT a.id,a.team,a.legacy_user_id,u.full_name,u.email,u.phone,u.role,u.store_id,u.active,u.created_at
    FROM sundus_auth_accounts a JOIN app_users u ON u.user_id=a.legacy_user_id ORDER BY u.user_id`)).rows;
  const stock = (await db.query("SELECT * FROM store_inventory ORDER BY store_id,item_id")).rows;
  const transferHolds = (await db.query(`SELECT h.source_store_id,l.item_id,SUM(l.quantity-l.dispatched)::integer AS held
    FROM sundus_transfers h JOIN sundus_transfer_lines l ON l.transfer_id=h.id
    WHERE h.status NOT IN ('PendingApproval','Rejected','Cancelled') GROUP BY h.source_store_id,l.item_id`)).rows;
  const reservations = (await db.query("SELECT * FROM reservations ORDER BY reservation_id")).rows;
  const sales = (await db.query(`SELECT o.*,d.customer_handle,d.handled_by FROM sales_orders o
    LEFT JOIN instagram_dms d ON d.dm_id=o.dm_id
    WHERE NOT EXISTS (SELECT 1 FROM sundus_walkin_lines w WHERE w.order_id=o.order_id)
    ORDER BY o.order_id`)).rows;
  const old = meta.state;
  const storeIds = stores.map(s => s.store_id as number), productIds = products.map(p => p.item_id as number);
  const categories = [...new Set(products.map(p => p.category as string))];
  const owner: OwnerData = {
    duration: old?.owner?.duration ?? 6, notifications: old?.owner?.notifications ?? false,
    tokens: old?.owner?.tokens ?? [], movements: old?.owner?.movements ?? [],
    categories: [
      ...(old?.owner?.categories ?? []),
      ...categories.filter(name => !old?.owner?.categories.some(c => c.name[0] === name))
        .map((name, index) => ({ id: (old?.owner?.categories.length ?? 0) + index, name: [name, name], active: true })),
    ],
    products: products.map((p, id) => {
      const before = old?.owner?.products.find(item => item.id === id);
      return { id, sku: before?.sku ?? `ITEM-${p.item_id}`, name: [p.item_name, before?.name[1] ?? p.item_name],
        category: [p.category, before?.category[1] ?? p.category], price: Number(p.price_ils), active: before?.active ?? true };
    }),
    stores: stores.map((s, id) => {
      const before = old?.owner?.stores.find(item => item.id === id);
      return { id, databaseId: Number(s.store_id), name: [s.store_name, before?.name[1] ?? s.store_name], address: before?.address ?? s.city, active: before?.active ?? true };
    }),
  };
  const members: Member[] = users.map(u => ({
    id: u.id, name: [u.full_name, old?.members?.find(m => m.id === u.id)?.name[1] ?? u.full_name],
    role: u.role, store: u.store_id == null ? undefined : storeIds.indexOf(u.store_id), team: u.team ?? "",
    status: u.active ? "active" : "inactive", method: "email", email: u.email ?? "", phone: u.phone ?? "",
    notes: old?.members?.find(m => m.id === u.id)?.notes ?? "", added: millis(u.created_at), addedBy: "",
  }));
  const userIds = Object.fromEntries(users.map(u => [u.id, Number(u.legacy_user_id)]));
  const authForLegacy = (id: number) => users.find(u => u.legacy_user_id === id)?.id ?? "legacy-history";
  const records: Reservation[] = [];
  for (const row of reservations) {
    if (meta.retired?.includes(row.reservation_id)) continue;
    const key = Object.entries(meta.reservationIds ?? {}).find(([, id]) => id === row.reservation_id)?.[0] ?? `R-${row.reservation_id}`;
    const before = old?.records.find(r => r.id === key);
    const status: Reservation["status"] = row.status === "ready"
      ? before?.status === "Preparing" ? "Preparing" : "Confirmed"
      : row.status === "delivered" ? "Sent" : row.status === "cancelled" ? "Cancelled" : row.status === "expired" ? "Expired" : "Reserved";
    records.push({ ...before, id: key, actorId: authForLegacy(row.created_by), status, created: millis(row.created_at),
      priceEstimated: before?.priceEstimated ?? (!before || key === `R-${row.reservation_id}`),
      changed: before?.changed ?? millis(row.closed_at ?? row.ready_at ?? row.created_at), expires: millis(row.expires_at),
      total: before?.total ?? Number(products.find(p => p.item_id === row.item_id)?.price_ils ?? 0) * row.qty,
      draft: { customerId: "", name: "", contact: "", conversation: "", ...before?.draft, product: productIds.indexOf(row.item_id), store: storeIds.indexOf(row.store_id), qty: String(row.qty) } });
    (meta.reservationIds ??= {})[key] = row.reservation_id;
  }
  // Seeded historical sales are immutable imports, not invented reservations.
  // They do not hold/consume inventory a second time. Their original status is
  // represented faithfully; unknown historical prices use the known catalog rate.
  for (const row of sales) {
    if (Object.values(meta.salesIds ?? {}).includes(row.order_id)) continue;
    const product = productIds.indexOf(row.item_id), store = storeIds.indexOf(row.store_id);
    records.push({ id: `SALE-${row.order_id}`, historical: true, actorId: users.find(u => u.full_name === row.handled_by)?.id ?? "legacy-history",
      status: row.status === "fulfilled" ? "Sent" : row.status === "confirmed" ? "Confirmed" : "Cancelled",
      created: millis(row.order_date), changed: millis(row.fulfilled_date ?? row.order_date), expires: 0,
      total: Number(products[product]?.price_ils ?? 0) * row.qty,
      draft: { product, store, qty: String(row.qty), customerId: "", name: row.customer_handle ?? "", contact: row.customer_handle ?? "", conversation: row.dm_id ? String(row.dm_id) : "" } });
  }
  const state: State = { owner, members, records, activities: old?.activities ?? [], groups: old?.groups ?? [],
    baseline: stock.map(item => {
      const product = productIds.indexOf(item.item_id), store = storeIds.indexOf(item.store_id);
      const sent = records.filter(r => !r.historical && r.status === "Sent" && r.draft.product === product && r.draft.store === store).reduce((n, r) => n + Number(r.draft.qty), 0);
      return { product, store, available: item.qty_on_hand + sent, reserved: 0,
        transferHeld: transferHolds.find(h=>h.source_store_id===item.store_id&&h.item_id===item.item_id)?.held ?? 0,
        updated: millis(item.last_updated) };
    }) };
  return { state, meta, storeIds, productIds, users: userIds };
}

export async function mirror(db: PoolClient, loaded: Loaded, next: State, actor: Account, now: number) {
  const { state: old, meta, productIds, storeIds, users } = loaded;
  for (const p of next.owner!.products) {
    const prior = old.owner!.products.find(x => x.id === p.id);
    if (same(prior, p)) continue;
    if (productIds[p.id] === undefined) {
      const { rows: [row] } = await db.query("SELECT COALESCE(max(item_id),0)+1 AS id FROM items");
      productIds[p.id] = row.id;
      await db.query("INSERT INTO items(item_id,item_name,category,price_ils) VALUES($1,$2,$3,$4)", [row.id, p.name[0], p.category[0], p.price]);
    } else await db.query("UPDATE items SET item_name=$2,category=$3,price_ils=$4 WHERE item_id=$1", [productIds[p.id], p.name[0], p.category[0], p.price]);
  }
  for (const s of next.owner!.stores) {
    const prior = old.owner!.stores.find(x => x.id === s.id);
    if (same(prior, s)) continue;
    if (storeIds[s.id] === undefined) {
      const { rows: [row] } = await db.query("SELECT COALESCE(max(store_id),0)+1 AS id FROM stores");
      storeIds[s.id] = row.id;
      await db.query("INSERT INTO stores(store_id,store_name,city) VALUES($1,$2,$3)", [row.id, s.name[0], s.address]);
    } else await db.query("UPDATE stores SET store_name=$2,city=$3 WHERE store_id=$1", [storeIds[s.id], s.name[0], s.address]);
  }
  for (const member of next.members ?? []) {
    const prior = old.members?.find(m => m.id === member.id);
    if (!prior || same(prior, member)) continue;
    await db.query("UPDATE app_users SET full_name=$2,email=$3,phone=$4,role=$5,store_id=$6,active=$7 WHERE user_id=$1",
      [users[member.id], member.name[0], member.email || null, member.phone || null, member.role, member.store === undefined ? null : storeIds[member.store], member.status === "active"]);
    await db.query("UPDATE sundus_auth_accounts SET name=$2,role=$3,store_id=$4,team=$5,active=$6 WHERE id=$1",
      [member.id, member.name[0], member.role, member.store === undefined ? null : String(storeIds[member.store]), member.role.startsWith("online_") ? member.team : null, member.status === "active"]);
    if (prior.role !== member.role || prior.store !== member.store || prior.status !== member.status || prior.team !== member.team) {
      await db.query("DELETE FROM sundus_auth_sessions WHERE user_id=$1", [member.id]);
      await db.query("UPDATE sundus_auth_links SET revoked_at=now() WHERE user_id=$1 OR created_by=$1", [member.id]);
    }
  }
  const projection = inventoryFor(next);
  for (const item of projection) {
    const previous = inventoryFor(old).find(i => i.store === item.store && i.product === item.product);
    const onHand = item.available + item.reserved;
    const oldHand = previous ? previous.available + previous.reserved : 0;
    if (previous && onHand === oldHand && item.updated === previous.updated) continue;
    await db.query(`INSERT INTO store_inventory(store_id,item_id,qty_on_hand,last_updated,updated_by) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(store_id,item_id) DO UPDATE SET qty_on_hand=EXCLUDED.qty_on_hand,last_updated=EXCLUDED.last_updated,updated_by=EXCLUDED.updated_by`,
      [storeIds[item.store], productIds[item.product], onHand, new Date(now), actor.legacy_user_id]);
    if (onHand !== oldHand) await db.query("INSERT INTO stock_updates(store_id,item_id,old_qty,new_qty,reason,user_id) VALUES($1,$2,$3,$4,$5,$6)",
      [storeIds[item.store], productIds[item.product], oldHand, onHand, next.owner!.movements.length > old.owner!.movements.length ? "correction" : "sale", actor.legacy_user_id]);
  }
  for (const record of old.records.filter(r => !r.historical && !next.records.some(n => n.id === r.id))) {
    const id = meta.reservationIds?.[record.id];
    if (id) {
      await db.query("UPDATE reservations SET status='cancelled',closed_at=$2 WHERE reservation_id=$1", [id, new Date(now)]);
      (meta.retired ??= []).push(id);
    }
  }
  for (const r of next.records.filter(r => !r.historical)) {
    const prior = old.records.find(p => p.id === r.id);
    if (same(prior, r) && meta.reservationIds?.[r.id]) continue;
    const status = ({ Reserved: "reserved", Confirmed: "ready", Preparing: "ready", Sent: "delivered", Cancelled: "cancelled", Expired: "expired" })[r.status];
    const params = [storeIds[r.draft.store], productIds[r.draft.product], Number(r.draft.qty), status, users[r.actorId],
      new Date(r.created), new Date(r.expires), ["Confirmed","Preparing","Sent"].includes(r.status) ? new Date(r.changed) : null,
      ["Sent","Cancelled","Expired"].includes(r.status) ? new Date(r.changed) : null];
    let id = meta.reservationIds?.[r.id];
    if (!id) {
      const result = await db.query(`INSERT INTO reservations(store_id,item_id,qty,status,created_by,created_at,expires_at,ready_at,closed_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING reservation_id`, params);
      id = result.rows[0].reservation_id;
      (meta.reservationIds ??= {})[r.id] = id!;
    } else await db.query(`UPDATE reservations SET store_id=$1,item_id=$2,qty=$3,status=$4,created_by=$5,created_at=$6,expires_at=$7,ready_at=$8,closed_at=$9 WHERE reservation_id=$10`, [...params, id]);
    if (r.status === "Sent" && !meta.salesIds?.[r.id]) {
      const { rows: [row] } = await db.query("SELECT COALESCE(max(order_id),0)+1 AS id FROM sales_orders");
      await db.query("INSERT INTO sales_orders(order_id,store_id,item_id,qty,order_date,fulfilled_date,status) VALUES($1,$2,$3,$4,$5,$6,'fulfilled')",
        [row.id, storeIds[r.draft.store], productIds[r.draft.product], Number(r.draft.qty), new Date(r.created), new Date(r.changed)]);
      (meta.salesIds ??= {})[r.id] = row.id;
    }
  }
  meta.state = { ...next, records: next.records.filter(r => !r.historical) };
  await db.query("UPDATE sundus_live_state SET metadata=$1,revision=revision+1 WHERE id=1", [JSON.stringify(meta)]);
}

export function scopedState(state: State, actor: Account): State {
  if (actor.role === "owner") return state;
  const member = state.members!.find(m => m.id === actor.id)!;
  const branch = actor.role.startsWith("store_");
  const records = state.records.filter(r => branch ? r.draft.store === member.store
    : actor.role === "online_lead" ? r.historical || state.members!.some(m => m.id === r.actorId && m.team === member.team) : r.actorId === actor.id);
  const ids = new Set(records.map(r => r.groupId ?? r.id));
  const staff = actor.role === "store_staff";
  return { ...state, records: staff ? records.map(r => ({...r, draft:{...r.draft,name:"",contact:"",customerId:"",conversation:"",city:""}})) : records,
    baseline: branch ? state.baseline.filter(i => i.store === member.store) : state.baseline,
    groups: state.groups?.filter(g => ids.has(g.id)).map(g => {
      if (!branch) return g;
      const lines = records.filter(r => r.groupId === g.id);
      return { ...g, ...(staff ? {customer:undefined,city:""} : {}), edits: undefined, requested: sumRequests(lines), currentRequested: sumRequests(lines), approved: sumRequests(lines),
        originalApproval: undefined, editBlocked: state.records.some(r => r.groupId === g.id && (r.historical || !["Reserved","Confirmed","Preparing"].includes(r.status))) };
    }),
    activities: state.activities.filter(e => branch ? e.store === member.store : e.user === actor.id || ids.has(e.groupId ?? e.ref)).map(e => staff
      ? {id:e.id,ref:e.ref,groupId:e.groupId,action:e.action,actorRole:e.actorRole,store:e.store,product:e.product,user:e.user,time:e.time}
      : e),
    owner: { ...state.owner!, tokens: [], movements: state.owner!.movements.filter(m => branch ? m.store === member.store : false) },
    members: state.members!.map(m => {
      const allowed = m.id === actor.id || actor.role === "store_manager" && m.role === "store_staff" && m.store === member.store
        || actor.role === "online_lead" && m.role === "online_agent" && m.team === member.team;
      return { ...m, email: allowed ? m.email : "", phone: allowed ? m.phone : "", notes: allowed ? m.notes : "" };
    }),
  };
}
