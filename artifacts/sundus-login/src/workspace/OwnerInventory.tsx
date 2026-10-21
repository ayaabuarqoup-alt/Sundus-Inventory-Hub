import { useState } from "react";
import { ownerData, heldStatus, type Movement } from "./ownerLogic";
import { inventoryFor } from "./workflow";
import { matches } from "./data";
import { statusNames } from "./Team";
import {
  Table,
  Empty,
  Field,
  ReviewDialog,
  Timestamp,
  type OwnerProps,
} from "./OwnerUI";
export function OwnerInventory(p: OwnerProps) {
  const { state, ar, t, actor, run, offline } = p,
    d = ownerData(state),
    inventory = inventoryFor(state);
  const [search, setSearch] = useState(""),
    [store, setStore] = useState(
      p.scope === undefined ? "" : String(p.scope + 1),
    ),
    [filter, setFilter] = useState(""),
    [edit, setEdit] = useState<{
      product: number;
      store: number;
      before: number;
      quantity: string;
      type: Movement["type"];
      reason: string;
      token: string;
    } | null>(null);
  const [resolution, setResolution] = useState<{
    id: string;
    cancel: boolean;
    reason: string;
    token: string;
  } | null>(null);
  const filtered = inventory.filter(
    (i) =>
      (!store || i.store === Number(store) - 1) &&
      matches(d.products[i.product], search) &&
      (!filter || (filter === "low" ? i.available <= 2 : i.available < 0)),
  );
  const shortages = filtered.filter((i) => i.available < 0);
  const result = edit
    ? edit.type === "correction"
      ? Number(edit.quantity)
      : edit.before +
        (edit.type === "increase" ? 1 : -1) * Number(edit.quantity)
    : 0;
  return (
    <section className="card">
      <div className="eyebrow">
        {t("COUNTS & COMMITMENTS", "الجرد والالتزامات")}
      </div>
      <h2>{t("Inventory", "المخزون")}</h2>
      {state.members?.find((m) => m.id === actor)?.role === "store_staff" && (
        <p className="note">
          {t(
            "Staff can view stock and resolve affected reservations. Only the branch manager or Owner can record stock movements.",
            "يمكن للموظف عرض المخزون ومعالجة الحجوزات المتأثرة. مدير الفرع أو المالك فقط يسجل حركات المخزون.",
          )}
        </p>
      )}
      <p className="muted">
        {t(
          "Available = physical on hand − reserved. Negative availability indicates a recorded physical shortage.",
          "المتاح = الفعلي − المحجوز. المتاح السالب يدل على عجز فعلي مسجل.",
        )}
      </p>
      <div className="reservation-filters">
        <Field
          label={t("Name, SKU or category", "الاسم، الرمز أو الفئة")}
          value={search}
          onChange={setSearch}
          required={false}
        />
        <label>
          {t("Store", "الفرع")}
          <select
            disabled={p.scope !== undefined}
            value={store}
            onChange={(e) => setStore(e.target.value)}
          >
            <option value="">{t("All stores", "كل الفروع")}</option>
            {d.stores.map((s) => (
              <option key={s.id} value={s.id + 1}>
                {s.name[ar ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Attention", "المتابعة")}
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">{t("All stock", "كل المخزون")}</option>
            <option value="low">
              {t("Low stock · ≤2 available", "مخزون منخفض · المتاح ≤٢")}
            </option>
            <option value="short">{t("Shortages", "العجز")}</option>
          </select>
        </label>
        <button
          onClick={() => {
            setSearch("");
            setStore(p.scope === undefined ? "" : String(p.scope + 1));
            setFilter("");
          }}
        >
          {t("Reset filters", "إعادة ضبط المرشحات")}
        </button>
      </div>
      {shortages.map((i) => (
        <div className="note warning" key={`${i.product}-${i.store}`}>
          <h3>
            {d.products[i.product].name[ar ? 1 : 0]} ·{" "}
            {d.stores[i.store].name[ar ? 1 : 0]} · {t("Shortage", "العجز")}:{" "}
            {-i.available}
          </h3>
          <p>
            {t(
              "These reservations share the uncovered demand. Keeping one does not make physical stock available.",
              "هذه الحجوزات تشترك في الطلب غير المغطى. إبقاء الحجز لا يوفر مخزوناً فعلياً.",
            )}
          </p>
          {state.records
            .filter(
              (r) =>
                r.draft.product === i.product &&
                r.draft.store === i.store &&
                heldStatus(r.status),
            )
            .map((r) => (
              <div className="reservation-row" key={r.id}>
                <div>
                  <bdi>{r.id}</bdi>
                  <p>
                    {r.draft.name} · {r.draft.qty} {t("units", "قطعة")} ·{" "}
                    {t(...statusNames[r.status])}
                  </p>
                  <small>
                    {t(
                      "Physical coverage is not guaranteed.",
                      "التغطية بالمخزون الفعلي غير مضمونة.",
                    )}
                  </small>
                </div>
                <div className="row">
                  <button
                    disabled={offline}
                    onClick={() =>
                      setResolution({
                        id: r.id,
                        cancel: false,
                        reason: "",
                        token: crypto.randomUUID(),
                      })
                    }
                  >
                    {t("Keep with warning", "إبقاء مع تحذير")}
                  </button>
                  <button
                    disabled={offline}
                    onClick={() =>
                      setResolution({
                        id: r.id,
                        cancel: true,
                        reason: "",
                        token: crypto.randomUUID(),
                      })
                    }
                  >
                    {t("Cancel reservation", "إلغاء الحجز")}
                  </button>
                </div>
              </div>
            ))}
        </div>
      ))}
      <Table
        headers={[
          t("Product / store", "الصنف / الفرع"),
          t("On hand", "الفعلي"),
          t("Reserved", "المحجوز"),
          t("Available", "المتاح"),
          t("Last update", "آخر تحديث"),
          t("Movement", "الحركة"),
        ]}
      >
        {filtered.map((i) => (
          <tr key={`${i.product}-${i.store}`}>
            <td>
              <strong>{d.products[i.product].name[ar ? 1 : 0]}</strong>
              <small>
                {d.products[i.product].sku} ·{" "}
                {d.stores[i.store].name[ar ? 1 : 0]}
              </small>
            </td>
            <td>{i.available + i.reserved}</td>
            <td>{i.reserved}</td>
            <td>
              <span className={i.available <= 2 ? "chip yellow" : ""}>
                {i.available}
                {i.available < 0 ? ` · ${t("Shortage", "عجز")}` : ""}
              </span>
            </td>
            <td>
              <Timestamp time={i.updated} ar={ar} />
            </td>
            <td>
              <button
                disabled={
                  offline ||
                  state.members?.find((m) => m.id === actor)?.role ===
                    "store_staff"
                }
                onClick={() =>
                  setEdit({
                    product: i.product,
                    store: i.store,
                    before: i.available + i.reserved,
                    quantity: "",
                    type: "increase",
                    reason: "",
                    token: crypto.randomUUID(),
                  })
                }
              >
                {t("Record movement", "تسجيل حركة")}
              </button>
            </td>
          </tr>
        ))}
      </Table>
      {!filtered.length && <Empty t={t} />}
      <h3>{t("Movement history", "سجل الحركات")}</h3>
      <Table
        headers={[
          t("When / product", "التاريخ / الصنف"),
          t("Store / type", "الفرع / النوع"),
          t("Before → after", "قبل ← بعد"),
          t("Reason", "السبب"),
        ]}
      >
        {d.movements
          .filter(
            (m) =>
              (!store || m.store === Number(store) - 1) &&
              matches(d.products[m.product], search),
          )
          .slice()
          .reverse()
          .map((m) => (
            <tr key={m.id}>
              <td>
                <Timestamp time={m.time} ar={ar} />
                <small>{d.products[m.product].name[ar ? 1 : 0]}</small>
              </td>
              <td>
                {d.stores[m.store].name[ar ? 1 : 0]}
                <small>
                  {m.type === "increase"
                    ? t("Increase", "زيادة")
                    : m.type === "decrease"
                      ? t("Decrease", "نقص")
                      : t("Physical correction", "تصحيح فعلي")}
                </small>
              </td>
              <td>
                {m.before} → {m.after} ({m.after - m.before > 0 ? "+" : ""}
                {m.after - m.before})
              </td>
              <td>{m.reason}</td>
            </tr>
          ))}
      </Table>
      {!d.movements.length && <Empty t={t} />}
      {edit && (
        <ReviewDialog
          title={t("Record inventory movement", "تسجيل حركة مخزون")}
          t={t}
          offline={offline}
          onClose={() => setEdit(null)}
          onSave={async () =>
            (await run({
              kind: "owner",
              action: "movement",
              actor,
              token: edit.token,
              reason: edit.reason,
              product: edit.product,
              store: edit.store,
              movement: edit.type,
              quantity: Number(edit.quantity),
              expected: edit.before,
            })).error
          }
          review={
            <>
              <p>
                {d.products[edit.product].name[ar ? 1 : 0]} ·{" "}
                {d.stores[edit.store].name[ar ? 1 : 0]}
              </p>
              <p>
                {t(
                  "Previous / movement / resulting physical count",
                  "السابق / الحركة / الجرد الفعلي الناتج",
                )}
                : {edit.before} / {result - edit.before} /{" "}
                <strong>{result}</strong>
              </p>
              <p>
                {t("Reason", "السبب")}: {edit.reason}
              </p>
              {result <
                (inventory.find(
                  (i) => i.product === edit.product && i.store === edit.store,
                )?.reserved ?? 0) && (
                <p className="note warning">
                  {t(
                    "Reserved demand exceeds this physical count. Shortage",
                    "الطلب المحجوز يتجاوز الجرد الفعلي. العجز",
                  )}
                  :{" "}
                  {(inventory.find(
                    (i) => i.product === edit.product && i.store === edit.store,
                  )?.reserved ?? 0) - result}
                  .{" "}
                  {t(
                    "Reservations will not be cancelled automatically. Review each affected reservation after saving.",
                    "لن تُلغى الحجوزات تلقائياً. راجع كل حجز متأثر بعد الحفظ.",
                  )}
                </p>
              )}
            </>
          }
        >
          <p>
            {d.products[edit.product].name[ar ? 1 : 0]} ·{" "}
            {d.stores[edit.store].name[ar ? 1 : 0]} · {t("On hand", "الفعلي")}:{" "}
            {edit.before}
          </p>
          <label>
            {t("Movement type", "نوع الحركة")}
            <select
              value={edit.type}
              onChange={(e) =>
                setEdit({ ...edit, type: e.target.value as Movement["type"] })
              }
            >
              <option value="increase">
                {t("Increase stock", "زيادة المخزون")}
              </option>
              <option value="decrease">
                {t("Decrease stock", "نقص المخزون")}
              </option>
              <option value="correction">
                {t("Physical stock-count correction", "تصحيح الجرد الفعلي")}
              </option>
            </select>
          </label>
          <Field
            label={
              edit.type === "correction"
                ? t("Physically counted quantity", "الكمية المعدودة فعلياً")
                : t("Movement quantity", "كمية الحركة")
            }
            type="number"
            min={edit.type === "correction" ? 0 : 1}
            value={edit.quantity}
            onChange={(quantity) => setEdit({ ...edit, quantity })}
          />
          <Field
            label={t("Reason", "السبب")}
            value={edit.reason}
            onChange={(reason) => setEdit({ ...edit, reason })}
          />
        </ReviewDialog>
      )}
      {resolution && (
        <ReviewDialog
          title={
            resolution.cancel
              ? t("Cancel affected reservation", "إلغاء الحجز المتأثر")
              : t("Keep uncovered reservation", "إبقاء الحجز غير المغطى")
          }
          t={t}
          offline={offline}
          onClose={() => setResolution(null)}
          onSave={async () =>
            resolution.cancel
              ? (await run({
                  kind: "act",
                  actor,
                  id: resolution.id,
                  action: "cancelled",
                  reason: resolution.reason,
                })).error
              : (await run({
                  kind: "owner",
                  actor,
                  token: resolution.token,
                  action: "keep",
                  id: resolution.id,
                  reason: resolution.reason,
                })).error
          }
          review={
            <>
              <bdi>{resolution.id}</bdi>
              <p>
                {resolution.cancel
                  ? t(
                      "This terminal cancellation releases reserved demand exactly once. Physical stock is unchanged.",
                      "هذا الإلغاء النهائي يحرر الطلب المحجوز مرة واحدة. لا يتغير الجرد الفعلي.",
                    )
                  : t(
                      "Status and reserved quantity remain unchanged. The stock shortage remains visible.",
                      "تبقى الحالة والكمية المحجوزة كما هي. يظل عجز المخزون ظاهراً.",
                    )}
              </p>
              <p>{resolution.reason}</p>
            </>
          }
        >
          <bdi>{resolution.id}</bdi>
          <Field
            label={t("Reason", "السبب")}
            value={resolution.reason}
            onChange={(reason) => setResolution({ ...resolution, reason })}
          />
        </ReviewDialog>
      )}
    </section>
  );
}
