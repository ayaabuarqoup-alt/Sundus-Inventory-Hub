import { useEffect, useRef, useState } from "react";
import { AllocateOrder, type EditCart } from "./AllocateOrder";
import {
  canEditOrder,
  editableLines,
  editVersion,
  sumRequests,
} from "./orderEditing";
import type { OwnerProps } from "./OwnerUI";
import type { State } from "./workflow";
import { OrderCancelControl } from "./OrderCancelControl";
export function editSnapshot(
  p: Pick<OwnerProps, "actor" | "scope">,
  state: State,
  id: string,
): EditCart {
  const lines = editableLines(state, id, p.actor, p.scope),
    group = state.groups?.find((g) => g.id === id);
  return {
    id,
    version: editVersion(state, id, p.actor, p.scope),
    lines,
    requested:
      p.scope === undefined
        ? (group?.currentRequested ?? group?.requested ?? sumRequests(lines))
        : sumRequests(lines),
  };
}
export function OrderEditControl(
  p: OwnerProps & { id: string; onWorkspaceChange?: (id?: string) => void },
) {
  const [edit, setEdit] = useState<EditCart>();
  const [notice, setNotice] = useState("");
  const [session, setSession] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (edit) dialog.current?.showModal();
    return () => dialog.current?.close();
  }, [!!edit]);
  if (edit)
    return (
      <dialog
        ref={dialog}
        className="member-dialog order-edit-dialog"
        onCancel={() => {
          setEdit(undefined);
          p.onWorkspaceChange?.();
        }}
        aria-label={p.t("Edit order", "تعديل الطلب")}
      >
        <div className="row between">
          <h2>
            {p.t("Order workspace", "مساحة الطلب")} · <bdi>{p.id}</bdi>
          </h2>
          <button
            onClick={() => {
              setEdit(undefined);
              p.onWorkspaceChange?.();
            }}
          >
            {p.t(
              "Close · discard unsaved changes",
              "إغلاق · تجاهل التغييرات غير المحفوظة",
            )}
          </button>
        </div>
        {notice && (
          <p className="note" role="status">
            {notice}
          </p>
        )}
        <OrderCancelControl
          {...p}
          id={p.id}
          inline
          onChanged={(state) => {
            setEdit(editSnapshot(p, state, p.id));
            setNotice(
              p.t(
                "Cancellation saved. Remaining allocations are shown below.",
                "حُفظ الإلغاء. تظهر التوزيعات المتبقية أدناه.",
              ),
            );
          }}
        />
        <AllocateOrder
          {...p}
          key={`${session}:${edit.version}`}
          edit={edit}
          scenario="normal"
          onOrders={() => {
            setEdit(undefined);
            p.onWorkspaceChange?.();
          }}
          onSaved={(state) => {
            setEdit(editSnapshot(p, state, p.id));
            setNotice(
              p.t(
                "Changes saved. Further edits remain drafts until you save again.",
                "حُفظت التغييرات. التعديلات التالية تبقى مسودة حتى تحفظ مجدداً.",
              ),
            );
          }}
          onReload={() => {
            setEdit(editSnapshot(p, p.state, p.id));
            setSession((n) => n + 1);
            setNotice(
              p.t(
                "Latest order loaded. Unsaved draft changes were discarded.",
                "حُمّل أحدث طلب. تم تجاهل تغييرات المسودة غير المحفوظة.",
              ),
            );
          }}
        />
      </dialog>
    );
  if (!canEditOrder(p.state, p.id, p.actor, p.scope)) return null;
  return (
    <button
      className="primary"
      onClick={() => {
        setNotice("");
        p.onWorkspaceChange?.(p.id);
        setEdit(editSnapshot(p, p.state, p.id));
      }}
    >
      {p.t(
        p.scope === undefined ? "Edit order" : "Edit this branch’s allocation",
        p.scope === undefined ? "تعديل الطلب" : "تعديل توزيع هذا الفرع",
      )}
    </button>
  );
}
export function OrderRowActions(
  p: OwnerProps & { id: string; onWorkspaceChange?: (id?: string) => void },
) {
  if (p.state.members?.find(m=>m.id===p.actor)?.role==="store_staff") return <OrderCancelControl {...p}/>;
  return (
    <>
      <OrderEditControl {...p} />
      <OrderCancelControl {...p} />
    </>
  );
}
