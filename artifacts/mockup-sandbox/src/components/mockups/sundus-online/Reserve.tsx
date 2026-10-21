import { useState } from "react";
import { useCatalog } from "./CatalogContext";
import { useContext } from "react";
import { CatalogContext } from "./CatalogContext";
import { Check, Clock, ArrowLeft, AlertCircle } from "lucide-react";
import {
  customers,
  conversations,
  validQuantity,
  type Draft,
  type Inventory,
  type Reservation,
} from "./data";
import { Fresh, Summary, dateText, type T } from "./ui";
import { mockDistances } from "./allocations";
type Props = {
  draft: Draft;
  setDraft: (d: Draft) => void;
  inventory: Inventory[];
  ar: boolean;
  t: T;
  offline: boolean;
  scenario: string;
  onStock: () => void;
  onAnother: () => void;
  onAllocate?: () => void;
  commit: () => { record?: Reservation; error?: string };
};
export function Reserve({
  draft,
  setDraft,
  inventory,
  ar,
  t,
  offline,
  scenario,
  onStock,
  onAnother,
  onAllocate,
  commit,
}: Props) {
  const catalog = useCatalog();
  const { products, stores, duration } = catalog;
  const activeStores = useContext(CatalogContext).stores;
  const distances = mockDistances(draft.city ?? "");
  const suggestion = distances
    ? activeStores
        .filter(
          (s) =>
            s.active &&
            distances[s.id] !== undefined &&
            inventory.some(
              (i) =>
                i.store === s.id &&
                i.product === draft.product &&
                validQuantity(draft.qty, i.available),
            ),
        )
        .sort((a, b) => distances[a.id] - distances[b.id])[0]
    : undefined;
  const [step, setStep] = useState<"edit" | "review" | "done">("edit");
  const [error, setError] = useState("");
  const [record, setRecord] = useState<Reservation>();
  const item = inventory.find(
    (i) => i.product === draft.product && i.store === draft.store,
  )!;
  const change = (patch: Partial<Draft>) => {
    setDraft({ ...draft, ...patch });
    setError("");
  };
  const validate = () => {
    if (!draft.city?.trim()) return "city";
    if (!validQuantity(draft.qty, item.available)) return "quantity";
    if (!draft.name.trim() || !draft.contact.trim()) return "customer";
    return "";
  };
  const errors: Record<string, string> = {
    city: t(
      "Enter the customer's city or area manually.",
      "أدخل مدينة أو منطقة الزبون يدوياً.",
    ),
    inactive: t(
      "This product, category or store is inactive. Choose an active option.",
      "الصنف أو الفئة أو الفرع غير فعال. اختر خياراً فعالاً.",
    ),
    quantity: t(
      "Enter a positive whole quantity within current availability.",
      "أدخل كمية صحيحة موجبة ضمن المخزون المتوفر حالياً.",
    ),
    customer: t(
      "Add a customer name and demo contact.",
      "أضف اسم الزبون وبيانات تواصل تجريبية.",
    ),
    offline: t(
      "Offline: reconnect before creating. Nothing was reserved.",
      "غير متصل: أعد الاتصال قبل الإنشاء. لم يتم الحجز.",
    ),
    error: t(
      "Simulated creation error. Nothing changed. Set Creation simulation to Normal, then retry safely.",
      "خطأ إنشاء تجريبي. لم يتغير شيء. اختر الحالة العادية في محاكاة الإنشاء ثم حاول مجدداً بأمان.",
    ),
    conflict: t(
      "Simulated stock conflict: nothing reserved. Edit the store or quantity, and set Creation simulation to Normal to retry.",
      "تعارض مخزون تجريبي: لم يتم الحجز. عدّل الفرع أو الكمية واختر الحالة العادية في محاكاة الإنشاء للمحاولة مجدداً.",
    ),
  };
  return (
    <div className="split">
      <section className={`card ${step === "done" ? "confirmation" : ""}`}>
        {step === "done" && record ? (
          <>
            <span className="iconbox">
              <Check size={30} />
            </span>
            <h2>{t("Set aside. With care.", "حجزناها بكل عناية.")}</h2>
            <p className="muted">
              {t("Demo reservation", "حجز تجريبي")} <b dir="ltr">{record.id}</b>
            </p>
            <p className="note">
              {t(
                "Created as Reserved, awaiting customer confirmation. Open reservations for the live status and order actions.",
                "أُنشئ كمحجوز بانتظار تأكيد الزبون. افتح الحجوزات للحالة الحالية وإجراءات الطلب.",
              )}
            </p>
            <Summary draft={record.draft} ar={ar} t={t} total={record.total} />
            <div className="note stack" style={{ marginTop: 20 }}>
              <strong>
                {t("Initial expiry", "الانتهاء الأولي")} ·{" "}
                {dateText(record.expires, ar)}
              </strong>
              <span>
                {t("Created", "أُنشئ")} · {dateText(record.created, ar)}
              </span>
              <span>
                {t(
                  `${(record.expires - record.created) / 3600000} hours from creation, using the demo clock.`,
                  `${(record.expires - record.created) / 3600000} ساعة من الإنشاء، حسب الساعة التجريبية.`,
                )}
              </span>
            </div>
            <p style={{ marginTop: 20 }}>
              {t(
                "Mock stock has been updated in this page only. No real reservation was placed.",
                "تم تحديث المخزون التجريبي في هذه الصفحة فقط. لم يُسجل حجز حقيقي.",
              )}
            </p>
            <div className="row form-actions">
              <button className="primary" onClick={onStock}>
                {t("Return to stock", "العودة للمخزون")}
              </button>
              <button onClick={onAnother}>
                {t("Create another", "إنشاء حجز آخر")}
              </button>
            </div>
          </>
        ) : (
          <>
            <button onClick={onStock}>
              <ArrowLeft size={16} />
              {t("Back to stock · keep draft", "العودة للمخزون · حفظ المسودة")}
            </button>
            <div className="spacer" />
            <div className="steps">
              <span className={step === "edit" ? "current" : ""}>
                01 · {t("Details", "التفاصيل")}
              </span>
              <span className={step === "review" ? "current" : ""}>
                02 · {t("Review", "المراجعة")}
              </span>
              <span>03 · {t("Reserved", "محجوز")}</span>
            </div>
            <h2>
              {step === "edit"
                ? t("Keep it for your customer.", "احجزها لزبونك.")
                : t("One last check.", "تحقّق للمرة الأخيرة.")}
            </h2>
            <div className="spacer" />
            {error && (
              <div role="alert" className="note error row">
                <AlertCircle size={20} />
                {errors[error]}
              </div>
            )}
            {step === "edit" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const err = validate();
                  setError(err);
                  if (!err) setStep("review");
                }}
              >
                <label>
                  {t("Product", "الصنف")}
                  <select
                    value={draft.product}
                    onChange={(e) =>
                      change({ product: Number(e.target.value) })
                    }
                  >
                    {products
                      .filter(
                        (p) =>
                          p.active &&
                          catalog.categories.some(
                            (c) => c.active && c.name[0] === p.category[0],
                          ),
                      )
                      .map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.name[ar ? 1 : 0]} · {p.sku}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {t(
                    "Customer city / area · manual",
                    "مدينة / منطقة الزبون · يدوي",
                  )}
                  <input
                    required
                    value={draft.city ?? ""}
                    onChange={(e) => change({ city: e.target.value })}
                  />
                </label>
                <div className="note">
                  <strong>
                    {t(
                      "Mock distance suggestion · not real routing",
                      "اقتراح مسافة تجريبي · ليس مساراً حقيقياً",
                    )}
                  </strong>
                  <p>
                    {suggestion
                      ? `${t("Nearest eligible branch", "أقرب فرع مؤهل")}: ${suggestion.name[ar ? 1 : 0]} · ${distances![suggestion.id]} ${t("demo km", "كم تجريبي")}`
                      : distances
                        ? t(
                            "No single branch can fulfill this quantity. Try a multi-branch order.",
                            "لا يستطيع فرع واحد تلبية هذه الكمية. جرّب طلباً متعدد الفروع.",
                          )
                        : t(
                            "Enter Ramallah, Nablus, Hebron or Bethlehem for mock distances. Other areas use manual branch selection.",
                            "أدخل رام الله أو نابلس أو الخليل أو بيت لحم لمسافات تجريبية. المناطق الأخرى تستخدم اختيار الفرع يدوياً.",
                          )}
                  </p>
                  <small>
                    {t(
                      "Suggestion only. Your selected branch is never changed automatically.",
                      "اقتراح فقط. لا يتغير فرعك المحدد تلقائياً.",
                    )}
                  </small>
                  {onAllocate && (
                    <button type="button" onClick={onAllocate}>
                      {t(
                        "Use multi-branch allocation",
                        "استخدام التوزيع متعدد الفروع",
                      )}
                    </button>
                  )}
                </div>
                <label>
                  {t("Store", "الفرع")}
                  <select
                    value={draft.store}
                    onChange={(e) => change({ store: Number(e.target.value) })}
                  >
                    {stores.map((s, i) => (
                      <option
                        value={i}
                        key={s[0]}
                        disabled={!activeStores[i].active}
                      >
                        {s[ar ? 1 : 0]}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="two">
                  <label>
                    {t("Quantity", "الكمية")}
                    <input
                      required
                      type="number"
                      min="1"
                      step="1"
                      max={item.available}
                      value={draft.qty}
                      onChange={(e) => change({ qty: e.target.value })}
                    />
                  </label>
                  <div>
                    <strong>
                      {item.available} {t("available", "متوفر")}
                    </strong>
                    <Fresh updated={item.updated} ar={ar} t={t} />
                  </div>
                </div>
                <label>
                  {t("Customer", "الزبون")}
                  <select
                    value={draft.customerId}
                    onChange={(e) => {
                      const c = customers.find((c) => c.id === e.target.value);
                      change({
                        customerId: e.target.value,
                        name: c ? c.name[ar ? 1 : 0] : "",
                        contact: c?.contact || "",
                        conversation: "",
                      });
                    }}
                  >
                    <option value="">
                      {t(
                        "Enter demo details manually",
                        "إدخال بيانات تجريبية يدوياً",
                      )}
                    </option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name[ar ? 1 : 0]}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="two">
                  <label>
                    {t("Customer name", "اسم الزبون")}
                    <input
                      required
                      maxLength={80}
                      readOnly={!!draft.customerId}
                      value={draft.name}
                      onChange={(e) => change({ name: e.target.value })}
                    />
                  </label>
                  <label>
                    {t("Demo contact", "التواصل التجريبي")}
                    <input
                      required
                      maxLength={100}
                      readOnly={!!draft.customerId}
                      placeholder="name@example.invalid"
                      value={draft.contact}
                      onChange={(e) => change({ contact: e.target.value })}
                    />
                  </label>
                </div>
                <label>
                  {t(
                    "Associated conversation · optional",
                    "المحادثة المرتبطة · اختياري",
                  )}
                  <select
                    value={draft.conversation}
                    onChange={(e) => change({ conversation: e.target.value })}
                  >
                    <option value="">
                      {t("No conversation linked", "بدون محادثة مرتبطة")}
                    </option>
                    {conversations
                      .filter((c) => c.customer === draft.customerId)
                      .map((c) => (
                        <option key={c.id} value={`${c.channel} · ${c.id}`}>
                          {c.channel} · {c.id}
                        </option>
                      ))}
                  </select>
                  <small>
                    {t(
                      "Only conversations belonging to the selected demo customer appear. Manual customers have no existing conversations.",
                      "تظهر محادثات الزبون التجريبي المحدد فقط. الزبون اليدوي ليست لديه محادثات سابقة.",
                    )}
                  </small>
                </label>
                <p className="note">
                  {t(
                    "Use fictional details only. Nothing is sent to Instagram or WhatsApp.",
                    "استخدم بيانات وهمية فقط. لا يُرسل شيء لإنستغرام أو واتساب.",
                  )}
                </p>
                <button className="primary full form-actions" type="submit">
                  {t("Review reservation", "مراجعة الحجز")}
                </button>
              </form>
            ) : (
              <>
                <Summary draft={draft} ar={ar} t={t} />
                <p className="note" style={{ marginTop: 20 }}>
                  {t(
                    `Creating starts a ${duration}-hour Reserved hold, not a confirmed order. Confirm separately in reservations. Availability is checked again on creation.`,
                    `الإنشاء يبدأ حجزاً لمدة ${duration} ساعة وليس طلباً مؤكداً. أكّد الطلب بشكل منفصل في الحجوزات. يُفحص التوفر مجدداً عند الإنشاء.`,
                  )}
                </p>
                <div className="row form-actions">
                  <button
                    onClick={() => {
                      setStep("edit");
                      setError("");
                    }}
                  >
                    {t("Back / edit details", "العودة / تعديل التفاصيل")}
                  </button>
                  <button
                    className="primary"
                    disabled={offline}
                    onClick={() => {
                      const err = validate();
                      if (err) {
                        setError(err);
                        return;
                      }
                      const result = commit();
                      if (result.error) setError(result.error);
                      else if (result.record) {
                        setRecord(result.record);
                        setStep("done");
                        setError("");
                      }
                    }}
                  >
                    {t("Create reservation · demo", "إنشاء الحجز · تجريبي")}
                  </button>
                </div>
              </>
            )}
          </>
        )}
        {offline && (
          <p className="note warning" style={{ marginTop: 20 }}>
            {t(
              "Offline: creation is blocked. Your draft is kept.",
              "غير متصل: الإنشاء محظور. مسودتك محفوظة.",
            )}
          </p>
        )}
      </section>
      <aside className="card sage stack">
        <div className="eyebrow">{t("One small promise", "وعد صغير")}</div>
        <h2>{t("Check. Reserve. Relax.", "تحقّق. احجز. اطمئن.")}</h2>
        <p>
          {t(
            "Available stock already leaves out reservations. No mental maths needed.",
            "المتوفر لا يشمل الحجوزات. لا حاجة للحساب بنفسك.",
          )}
        </p>
        <div className="note row" style={{ background: "var(--cream)" }}>
          <Clock size={24} />
          <div>
            <strong>
              {t(`Held for ${duration} hours`, `حجز لمدة ${duration} ساعات`)}
            </strong>
            <p>
              {t(
                "Expiry is calculated at creation using the demo clock. Confirm the order separately in reservations.",
                "يُحسب الانتهاء عند الإنشاء حسب الساعة التجريبية. أكّد الطلب لاحقاً في الحجوزات.",
              )}
            </p>
          </div>
        </div>
        <p>
          {t(
            "This demo holds data in memory only. Reloading resets the catalog, drafts and reservations.",
            "تحتفظ هذه التجربة بالبيانات في الذاكرة فقط. إعادة تحميل الصفحة تعيد ضبط المخزون والمسودات والحجوزات.",
          )}
        </p>
        {scenario !== "normal" && (
          <p className="note warning">
            {t(
              "Creation simulation is active. No stock changes will occur until Normal is selected.",
              "محاكاة الإنشاء مفعلة. لن يتغير المخزون حتى اختيار الحالة العادية.",
            )}
          </p>
        )}
      </aside>
    </div>
  );
}
