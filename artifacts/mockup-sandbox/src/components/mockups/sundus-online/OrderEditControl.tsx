import { useEffect, useRef, useState } from "react";
import { AllocateOrder, type EditCart } from "./AllocateOrder";
import {
  canEditOrder,
  editableLines,
  editVersion,
  sumRequests,
} from "./orderEditing";
import type { OwnerProps } from "./OwnerUI";
export function OrderEditControl(p: OwnerProps & { id: string }) {
  const [edit, setEdit] = useState<EditCart>();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (edit) dialog.current?.showModal();
    return () => dialog.current?.close();
  }, [edit]);
  if (edit)
    return (
      <dialog
        ref={dialog}
        className="member-dialog order-edit-dialog"
        onCancel={() => setEdit(undefined)}
        aria-label={p.t("Edit order", "تعديل الطلب")}
      >
        <button onClick={() => setEdit(undefined)}>
          {p.t(
            "Cancel editing · discard draft",
            "إلغاء التعديل · تجاهل المسودة",
          )}
        </button>
        <AllocateOrder
          {...p}
          edit={edit}
          scenario="normal"
          onOrders={() => setEdit(undefined)}
        />
      </dialog>
    );
  if (!canEditOrder(p.state, p.id, p.actor, p.scope)) return null;
  return (
    <button
      onClick={() => {
        const lines = editableLines(p.state, p.id, p.actor, p.scope),
          group = p.state.groups?.find((g) => g.id === p.id);
        setEdit({
          id: p.id,
          version: editVersion(p.state, p.id, p.actor, p.scope),
          lines,
          requested:
            p.scope === undefined
              ? (group?.currentRequested ??
                group?.requested ??
                sumRequests(lines))
              : sumRequests(lines),
        });
      }}
    >
      {p.t(
        p.scope === undefined ? "Edit order" : "Edit this branch’s allocation",
        p.scope === undefined ? "تعديل الطلب" : "تعديل توزيع هذا الفرع",
      )}
    </button>
  );
}
