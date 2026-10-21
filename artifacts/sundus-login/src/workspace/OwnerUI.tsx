import { useEffect, useRef, useState, type ReactNode } from "react";
import { dateText, type T } from "./ui";
import { type State, type Command } from "./workflow";
import { roleNames } from "./ownerLogic";
import type { Member } from "./members";
import type { RunCommand } from "./useInventory";
export type OwnerProps = {
  blockedConfirmation?: string[];
  scope?: number;
  branchEmployees?: boolean;
  state: State;
  actor: string;
  ar: boolean;
  t: T;
  now: number;
  offline: boolean;
  run: RunCommand;
};
export function Table({
  headers,
  children,
}: {
  headers: string[];
  children: ReactNode;
}) {
  return (
    <div className="owner-table-wrap">
      <table className="owner-table">
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function Empty({ t }: { t: T }) {
  return (
    <div className="note">
      <h3>{t("No matching records.", "لا توجد سجلات مطابقة.")}</h3>
      <p>
        {t(
          "Try a wider date range or reset the filters. Historical data is never deleted.",
          "جرّب فترة أوسع أو أعد ضبط المرشحات. لا تُحذف البيانات التاريخية.",
        )}
      </p>
    </div>
  );
}
export const errorText = (error: string, t: T) =>
  ({
    agreement: t(
      "Explicit customer agreement is required for the partial order.",
      "موافقة الزبون الصريحة مطلوبة للطلب الجزئي.",
    ),
    self: t(
      "You cannot deactivate or demote your own Owner account.",
      "لا يمكنك تعطيل حساب المالك الحالي أو تغيير دوره.",
    ),
    quantity: t(
      "Enter a valid whole quantity. Stock cannot be negative.",
      "أدخل كمية صحيحة صالحة. لا يمكن أن يكون الجرد سالباً.",
    ),
    shortage: t(
      "A decrease cannot consume reserved stock. Use a physical count correction to record a shortage.",
      "لا يمكن للنقص استهلاك المحجوز. استخدم تصحيح الجرد الفعلي لتسجيل العجز.",
    ),
    stale: t(
      "Stock changed. Close and reopen the form to review the latest count.",
      "تغير المخزون. أغلق النموذج وافتحه لمراجعة الجرد الأحدث.",
    ),
    reason: t("A reason is required.", "السبب مطلوب."),
    duration: t(
      "Duration must be a whole number from 1 to 72 hours.",
      "المدة عدد صحيح من ١ إلى ٧٢ ساعة.",
    ),
    duplicate: t(
      "This SKU, name or contact already exists.",
      "هذا الرمز أو الاسم أو وسيلة الاتصال موجودة بالفعل.",
    ),
    email: t("Enter a valid email address.", "أدخل بريداً إلكترونياً صالحاً."),
    phone: t("Enter a valid phone number.", "أدخل رقم هاتف صالحاً."),
    association: t(
      "Choose an active store/category or enter a team.",
      "اختر فرعاً أو فئة فعالة أو أدخل الفريق.",
    ),
    fields: t(
      "Complete both names and enter valid values.",
      "أكمل الاسمين وأدخل قيماً صالحة.",
    ),
    name: t(
      "Both English and Arabic names are required.",
      "الاسمان العربي والإنجليزي مطلوبان.",
    ),
    permission: t(
      "Your role cannot perform this action.",
      "لا يسمح دورك بهذا الإجراء.",
    ),
    transition: t(
      "This record changed or the action is not eligible.",
      "تغير السجل أو الإجراء غير مسموح.",
    ),
    offline: t(
      "Reconnect before saving changes.",
      "أعد الاتصال قبل حفظ التغييرات.",
    ),
  })[error] ??
  t("Review the fields and try again.", "راجع الحقول وحاول مجدداً.");
export function ReviewDialog({
  title,
  t,
  children,
  onClose,
  onSave,
  review,
  offline,
  finalActions,
  validationError,
}: {
  title: string;
  t: T;
  children: ReactNode;
  onClose: () => void;
  onSave: () => Promise<string | undefined>;
  review: ReactNode;
  offline: boolean;
  finalActions?: ReactNode;
  validationError?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(!!finalActions);
  const [error, setError] = useState("");
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="member-dialog"
      onCancel={onClose}
      aria-label={title}
    >
      <div className="row between">
        <h2>{title}</h2>
        <button type="button" onClick={onClose}>
          {t("Close", "إغلاق")}
        </button>
      </div>
      <form
        className="owner-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (validationError) {
            setError(validationError);
            return;
          }
          if (!step) {
            setStep(true);
            return;
          }
          if (offline) {
            setError("offline");
            return;
          }
          if (finalActions) return;
          const err = await onSave();
          if (err) setError(err);
          else onClose();
        }}
      >
        {step ? (
          <>
            <h3>{t("Review before confirming", "المراجعة قبل التأكيد")}</h3>
            {review}
            <p className="note">
              {t(
                "Simulated change. History is preserved; no messages are sent.",
                "تغيير تجريبي. يُحفظ السجل؛ لا تُرسل رسائل.",
              )}
            </p>
          </>
        ) : (
          children
        )}
        {(validationError || error) && (
          <p className="note warning" role="alert">
            {errorText(validationError || error, t)}
          </p>
        )}
        <div className="row">
          {step && (
            <button
              type="button"
              onClick={() => {
                if (finalActions) {
                  onClose();
                  return;
                }
                setStep(false);
                setError("");
              }}
            >
              {t("Back to edit", "العودة للتعديل")}
            </button>
          )}
          {step && finalActions ? (
            finalActions
          ) : (
            <button className="primary" disabled={offline || !!validationError}>
              {step
                ? t("Confirm change", "تأكيد التغيير")
                : t("Review change", "مراجعة التغيير")}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
export function Field({
  label,
  value,
  onChange,
  type = "text",
  required = true,
  readOnly = false,
  min,
  max,
}: {
  label: string;
  value: string | number;
  onChange: (s: string) => void;
  type?: string;
  required?: boolean;
  readOnly?: boolean;
  min?: number;
  max?: number;
}) {
  return (
    <label>
      {label}
      <input
        type={type}
        value={value}
        required={required}
        readOnly={readOnly}
        min={min}
        max={max}
        step={type === "number" ? "any" : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function Roles({
  value,
  onChange,
  t,
  all = false,
  disabled = false,
  allowed,
}: {
  value: string;
  onChange: (s: string) => void;
  t: T;
  all?: boolean;
  disabled?: boolean;
  allowed?: string[];
}) {
  return (
    <label>
      {t("Role", "الدور")}
      <select
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {all && <option value="">{t("All roles", "كل الأدوار")}</option>}
        {Object.entries(roleNames)
          .filter(([id]) => !allowed || allowed.includes(id))
          .map(([id, n]) => (
            <option key={id} value={id}>
              {t(...n)}
            </option>
          ))}
      </select>
    </label>
  );
}
export const memberName = (
  members: Member[] | undefined,
  id: string,
  ar: boolean,
) =>
  members?.find((m) => m.id === id)?.name[ar ? 1 : 0] ??
  (id === "system" ? (ar ? "النظام" : "System") : id);
export function Timestamp({ time, ar }: { time: number; ar: boolean }) {
  return (
    <time dateTime={new Date(time).toISOString()}>{dateText(time, ar)}</time>
  );
}
