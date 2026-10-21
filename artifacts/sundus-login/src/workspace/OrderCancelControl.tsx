import { useEffect, useRef, useState } from "react";
import { eligible, type State } from "./workflow";
import { membersFor } from "./members";
import { orderKey } from "./branches";
import { ownerData } from "./ownerLogic";
import { errorText, type OwnerProps } from "./OwnerUI";
export function cancellableLines(
  state: State,
  id: string,
  actor: string,
  now: number,
) {
  const m = membersFor(state).find(
    (m) => m.id === actor && m.status === "active",
  );
  if (!m) return [];
  return state.records.filter(
    (r) =>
      orderKey(r) === id &&
      eligible(r, "cancelled", now) &&
      (m.role === "owner" ||
        (m.role === "store_manager" || m.role === "store_staff"
          ? m.store === r.draft.store
          : r.actorId === actor ||
            (m.role === "online_lead" &&
              membersFor(state).some(
                (a) => a.id === r.actorId && a.team === m.team,
              )))),
  );
}
export function OrderCancelControl(
  p: OwnerProps & {
    id: string;
    inline?: boolean;
    onChanged?: (s: State) => void;
  },
) {
  const [open, setOpen] = useState(false),
    [selected, setSelected] = useState(""),
    [reason, setReason] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [feedback, setFeedback] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !p.inline) ref.current?.showModal();
    return () => ref.current?.close();
  }, [open, p.inline]);
  const lines = cancellableLines(p.state, p.id, p.actor, p.now),
    d = ownerData(p.state);
  const multiple =
    p.state.records.filter((r) => orderKey(r) === p.id).length > 1;
  const content = (
    <form
      className="order-cancel-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          p.offline ||
          !reason.trim() ||
          !confirmed ||
          !lines.some((r) => r.id === selected)
        )
          return;
        const result = await p.run({
          kind: "act",
          actor: p.actor,
          id: selected,
          action: "cancelled",
          reason,
        });
        if (result.error) {
          setFeedback(errorText(result.error, p.t));
          return;
        }
        setOpen(false);
        setFeedback(
          p.t(
            "Selected allocation cancelled. Other allocations are unchanged.",
            "أُلغي التوزيع المحدد. التوزيعات الأخرى لم تتغير.",
          ),
        );
        p.onChanged?.(result.state);
      }}
    >
      <h3>
        {p.t("Cancel · confirm the exact scope", "إلغاء · تأكيد النطاق المحدد")}
      </h3>
      <p>
        {p.t(
          "Cancellation is permanent and releases only the selected line’s held quantity once. There is no automatic whole-order cancellation.",
          "الإلغاء نهائي ويحرر حجز السطر المحدد فقط مرة واحدة. لا يُلغى الطلب كاملاً تلقائياً.",
        )}
      </p>
      <label>
        {p.t("Allocation to cancel", "التوزيع المطلوب إلغاؤه")}
        <select
          value={selected}
          onChange={(e) => {
            setSelected(e.target.value);
            setConfirmed(false);
          }}
        >
          {lines.map((r) => (
            <option key={r.id} value={r.id}>
              {d.products[r.draft.product].name[p.ar ? 1 : 0]} × {r.draft.qty} ·{" "}
              {d.stores[r.draft.store].name[p.ar ? 1 : 0]} · {r.id}
            </option>
          ))}
        </select>
      </label>
      <label>
        {p.t("Reason · required", "السبب · مطلوب")}
        <textarea
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
        />
      </label>
      <label className="agreement">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        <span>
          {multiple
            ? p.t(
                "Cancel only this allocation. All other products and branches remain unchanged.",
                "إلغاء هذا التوزيع فقط. تبقى بقية الأصناف والفروع دون تغيير.",
              )
            : p.t(
                "I confirm cancelling this allocation permanently.",
                "أؤكد إلغاء هذا التوزيع نهائياً.",
              )}
        </span>
      </label>
      {feedback && <p role="alert">{feedback}</p>}
      <div className="row">
        <button type="button" onClick={() => setOpen(false)}>
          {p.t("Keep order", "الإبقاء على الطلب")}
        </button>
        <button
          className="danger"
          disabled={
            p.offline ||
            !confirmed ||
            !reason.trim() ||
            !lines.some((r) => r.id === selected)
          }
        >
          {p.t("Cancel selected allocation", "إلغاء التوزيع المحدد")}
        </button>
      </div>
    </form>
  );
  if (!lines.length && !open)
    return feedback ? <small role="status">{feedback}</small> : null;
  return (
    <>
      <button
        className="danger"
        disabled={p.offline || !lines.length}
        onClick={() => {
          setSelected(lines[0]?.id ?? "");
          setReason("");
          setConfirmed(false);
          setFeedback("");
          setOpen(true);
        }}
      >
        {p.t("Cancel", "إلغاء")}
      </button>
      {open &&
        (p.inline ? (
          <div className="inline-cancel">{content}</div>
        ) : (
          <dialog
            ref={ref}
            className="member-dialog order-cancel-dialog"
            onCancel={() => setOpen(false)}
            aria-label={p.t("Cancel allocation", "إلغاء التوزيع")}
          >
            {content}
          </dialog>
        ))}
      {!open && feedback && <small role="status">{feedback}</small>}
    </>
  );
}
