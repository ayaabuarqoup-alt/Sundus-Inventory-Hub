import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSundusCreateEmployee, useSundusAccess, getSundusAccessQueryKey, getSundusWorkspaceQueryKey, type EmployeeInput } from "@workspace/api-client-react";

export function AddEmployee({ ar, close, onlineOnly=false }: { ar: boolean; close: () => void; onlineOnly?: boolean }) {
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const dialog = useRef<HTMLDialogElement>(null);
  const mutation = useSundusCreateEmployee();
  const access = useSundusAccess();
  const cache = useQueryClient();
  const [data, setData] = useState<EmployeeInput>({ name: "", email: "", role: "online_agent", pin: "", confirm: "", storeId: null });
  const [error, setError] = useState("");
  useEffect(() => { const element=dialog.current;if(element){if(typeof element.showModal==="function")element.showModal();else element.open=true;} }, []);
  const branch = data.role.startsWith("store_");
  return <dialog ref={dialog} className="member-dialog" aria-labelledby="add-employee-title" onCancel={event => { if (mutation.isPending) event.preventDefault(); else close(); }}>
    <form onSubmit={async event => {
      event.preventDefault(); setError("");
      if (data.pin !== data.confirm) { setError(t("PINs must match.", "يجب تطابق الرمزين.")); return; }
      try {
        await mutation.mutateAsync({ data: { ...data, role: onlineOnly ? "online_agent" : data.role, name: data.name.trim(), email: data.email.trim(), storeId: !onlineOnly && branch ? data.storeId : null } });
        await Promise.all([cache.invalidateQueries({ queryKey: getSundusWorkspaceQueryKey() }), cache.invalidateQueries({ queryKey: getSundusAccessQueryKey() })]);
        close();
      } catch (e) {
        setError((e as { data?: { error?: string } }).data?.error || t("Could not create employee. Please retry.", "تعذر إنشاء الموظف. حاول مجدداً."));
      }
    }}>
      <h2 id="add-employee-title">{t("Add employee", "إضافة موظف")}</h2>
      <p>{t("Create a login account. Share the email and PIN privately with this employee.", "أنشئ حساب دخول. شارك البريد ورمز الدخول مع الموظف بشكل خاص.")}</p>
      {onlineOnly&&<p className="note">{t("You can add online agents to your own team only.","يمكنك إضافة موظفين إلكترونيين إلى فريقك فقط.")}</p>}
      <fieldset disabled={mutation.isPending} style={{ border: 0, padding: 0, display: "grid", gap: 12 }}>
        <label>{t("Full name", "الاسم الكامل")}<input required maxLength={150} value={data.name} onChange={e => setData({ ...data, name: e.target.value })}/></label>
        <label>{t("Login email", "بريد الدخول")}<input required type="email" autoComplete="off" maxLength={254} value={data.email} onChange={e => setData({ ...data, email: e.target.value })}/></label>
        <label>{t("Role", "الدور")}<select value={data.role} onChange={e => setData({ ...data, role: e.target.value as EmployeeInput["role"], storeId: null })}>
          <option value="online_agent">{t("Online agent", "موظف إلكتروني")}</option>
          {!onlineOnly&&<><option value="online_lead">{t("Online lead", "مسؤول الفريق الإلكتروني")}</option>
          <option value="store_manager">{t("Store manager", "مدير فرع")}</option>
          <option value="store_staff">{t("Store staff", "موظف فرع")}</option></>}
        </select></label>
        {branch && <label>{t("Branch", "الفرع")}<select required value={data.storeId ?? ""} onChange={e => setData({ ...data, storeId: e.target.value })}>
          <option value="">{t("Select branch", "اختر الفرع")}</option>
          {access.data?.stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>}
        {(["pin", "confirm"] as const).map(field => <label key={field}>{field === "pin" ? t("Six-digit PIN", "رمز دخول من ستة أرقام") : t("Confirm PIN", "تأكيد الرمز")}<input required type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{6}" minLength={6} maxLength={6} value={data[field]} onChange={e => setData({ ...data, [field]: e.target.value })}/></label>)}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {branch && access.isError && <p role="alert">{t("Could not load branches.", "تعذر تحميل الفروع.")}<button type="button" onClick={() => access.refetch()}>{t("Retry", "إعادة المحاولة")}</button></p>}
      <div className="row" style={{ marginTop: 20 }}>
        <button type="button" disabled={mutation.isPending} onClick={close}>{t("Cancel", "إلغاء")}</button>
        <button className="primary" disabled={mutation.isPending || (branch && !access.data)} type="submit">{mutation.isPending ? t("Saving…", "جارٍ الحفظ…") : t("Create employee", "إنشاء موظف")}</button>
      </div>
    </form>
  </dialog>;
}
