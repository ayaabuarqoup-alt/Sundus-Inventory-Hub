import { useEffect, useState } from "react";
import { matches } from "./data";
import { ownerData } from "./ownerLogic";
import { inventoryFor } from "./workflow";
import {
  mockDistances,
  recommendBranches,
  validateAllocation,
  type RequestLine,
  type Allocation,
  type AllocationCommand,
} from "./allocations";
import { Field, ReviewDialog, Table, Empty, type OwnerProps } from "./OwnerUI";
import { OrderGroups } from "./OrderGroups";
export function AllocateOrder(
  p: OwnerProps & { onOrders: () => void; scenario: string; entry?: {id:string; product:number; quantity:number} },
) {
  const { state, ar, t, actor, run, offline } = p,
    d = ownerData(state),
    inventory = inventoryFor(state);
  const [search, setSearch] = useState(""),
    [city, setCity] = useState(""),
    [name, setName] = useState(""),
    [contact, setContact] = useState("");
  const [requested, setRequested] = useState<RequestLine[]>([]),
    [allocations, setAllocations] = useState<Allocation[]>([]),
    [agreement, setAgreement] = useState(false),
    [review, setReview] = useState(false),
    [feedback, setFeedback] = useState(""),
    [success, setSuccess] = useState(""),
    [token, setToken] = useState(() => crypto.randomUUID());
  useEffect(()=>{
    if (!p.entry) return;
    const entry=p.entry;
    setSuccess("");
    setRequested(old=>old.some(r=>r.product===entry.product)
      ?old.map(r=>r.product===entry.product?{...r,requested:r.requested+entry.quantity}:r)
      :[...old,{product:entry.product,requested:entry.quantity}]);
    setAgreement(false);
    setFeedback("");
  },[p.entry]);
  const filtered = d.products.filter(
    (p) =>
      p.active &&
      d.categories.some((c) => c.active && c.name[0] === p.category[0]) &&
      matches(p, search),
  );
  const distances = mockDistances(city),
    recommendations = recommendBranches(state, city, requested),
    nearest = recommendations.find((r) => r.eligible);
  const quantity = (product: number) =>
    allocations
      .filter((a) => a.product === product)
      .reduce((n, a) => n + a.quantity, 0);
  const partial = requested.some((r) => quantity(r.product) < r.requested);
  const command: AllocationCommand = {
    kind: "allocate",
    actor,
    token,
    city,
    customer: { name, contact, customerId: "", conversation: "" },
    requested,
    allocations: allocations.filter((a) => a.quantity !== 0),
    agreement,
  };
  const error = validateAllocation(state, command);
  const total = requested.reduce((sum,r)=>sum+quantity(r.product)*d.products[r.product].price,0);
  const submit = (mode: "Reserved" | "Confirmed") => {
    if (offline) {setFeedback("offline");setReview(false);return;}
    if (p.scenario !== "normal") {
      setFeedback(p.scenario === "conflict" ? "stock" : "error");
      setReview(false);return;
    }
    const result=run({...command,mode});
    setReview(false);
    if(result.error){setFeedback(result.error);return;}
    setSuccess(result.state.groups?.find(g=>g.token===token)?.id??"");
    setToken(crypto.randomUUID());
    setRequested([]);
    setAllocations([]);
    setAgreement(false);
    setFeedback("");
  };
  const errors: Record<string, string> = {
    customer: t(
      "Enter the customer name, fictional contact and city / area.",
      "أدخل اسم الزبون وبيانات تواصل وهمية والمدينة / المنطقة.",
    ),
    request: t(
      "Choose at least one active product with a positive whole requested quantity.",
      "اختر صنفاً فعالاً واحداً على الأقل بكمية مطلوبة صحيحة موجبة.",
    ),
    allocation: t(
      "Assign positive whole quantities, no more than requested. At least one unit must be allocated.",
      "وزّع كميات صحيحة موجبة لا تتجاوز الطلب. يجب توزيع وحدة واحدة على الأقل.",
    ),
    stock: t(
      "Allocated stock is no longer available. Review quantities; nothing has been reserved.",
      "المخزون الموزع لم يعد متاحاً. راجع الكميات؛ لم يتم حجز أي شيء.",
    ),
    agreement: t(
      "Partial quantities need explicit customer agreement before any stock is reserved.",
      "الكميات الجزئية تتطلب موافقة الزبون الصريحة قبل حجز أي مخزون.",
    ),
    offline: t(
      "Reconnect before reserving stock.",
      "أعد الاتصال قبل حجز المخزون.",
    ),
    error: t(
      "Simulated submission error. No stock was reserved. Retry.",
      "خطأ إرسال تجريبي. لم يُحجز مخزون. أعد المحاولة.",
    ),
  };
  const setAmount = (product: number, store: number, text: string) => {
    setAgreement(false);
    setFeedback("");
    setAllocations((old) => [
      ...old.filter((a) => a.product !== product || a.store !== store),
      { product, store, quantity: text === "" ? 0 : Number(text) },
    ]);
  };
  const reset = () => {
    setSuccess("");
    setRequested([]);
    setAllocations([]);
    setAgreement(false);
    setToken(crypto.randomUUID());
    setFeedback("");
  };
  if (success)
    return (
      <section className="card confirmation">
        <h2>{t("One order. Clearly allocated.", "طلب واحد. موزع بوضوح.")}</h2>
        <p className="note">
          {t(
            "All approved quantities were reserved atomically. Each branch progresses only its own lines through the existing workflow.",
            "حُجزت جميع الكميات المعتمدة معاً. يتابع كل فرع أسطره فقط ضمن سير العمل القائم.",
          )}
        </p>
        <OrderGroups
          records={state.records.filter((r) => r.groupId === success)}
          groups={state.groups}
          t={t}
          ar={ar}
        />
        <div className="row">
          <button className="primary" onClick={p.onOrders}>
            {t("Open orders & reservations", "فتح الطلبات والحجوزات")}
          </button>
          <button onClick={reset}>
            {t("Create another order", "إنشاء طلب آخر")}
          </button>
        </div>
      </section>
    );
  return (
    <section className="card">
      <div className="eyebrow">
        {t(
          "CENTRAL ONLINE TEAM / BRANCH ALLOCATION",
          "فريق الأونلاين المركزي / التوزيع على الفروع",
        )}
      </div>
      <h2>{t("One customer. One order cart.", "زبون واحد. سلة طلب واحدة.")}</h2>
      <p className="note">
        {t(
          "Manual branch assignments only. No delivery, transportation or pickup logistics. Nothing is held until the reviewed allocation is saved.",
          "توزيع يدوي على الفروع فقط. لا توصيل أو نقل أو ترتيبات استلام. لا يُحجز شيء قبل حفظ التوزيع بعد المراجعة.",
        )}
      </p>
      <div className="reservation-filters">
        <Field
          label={t("Customer name", "اسم الزبون")}
          value={name}
          onChange={(v) => {
            setName(v);
            setAgreement(false);
          }}
        />
        <Field
          label={t("Fictional contact", "تواصل وهمي")}
          value={contact}
          onChange={(v) => {
            setContact(v);
            setAgreement(false);
          }}
        />
        <Field
          label={t(
            "Customer city / area · enter manually",
            "مدينة / منطقة الزبون · إدخال يدوي",
          )}
          value={city}
          onChange={(v) => {
            setCity(v);
            setAgreement(false);
          }}
        />
      </div>
      <div className="note">
        <strong>
          {t(
            "Mock distance suggestion · not real routing",
            "اقتراح مسافة تجريبي · ليس مساراً حقيقياً",
          )}
        </strong>
        <p>
          {!city
            ? t(
                "Enter a city to see mock distances.",
                "أدخل مدينة لعرض المسافات التجريبية.",
              )
            : !distances
              ? t(
                  "No mock distance data for this area. Choose branches manually; no location is inferred.",
                  "لا توجد مسافات تجريبية لهذه المنطقة. اختر الفروع يدوياً؛ لا يُستنتج الموقع.",
                )
              : nearest
                ? `${t("Nearest branch able to fulfill the entire request", "أقرب فرع قادر على تلبية الطلب كاملاً")}: ${d.stores[nearest.store].name[ar ? 1 : 0]} · ${nearest.km} ${t("demo km", "كم تجريبي")}`
                : t(
                    "No single branch can fulfill this request. Split it manually using the availability below.",
                    "لا يستطيع فرع واحد تلبية الطلب. وزّعه يدوياً حسب المتاح أدناه.",
                  )}
        </p>
        {distances && (
          <div className="row">
            {recommendations.map((r) => (
              <span className="chip" key={r.store}>
                {d.stores[r.store].name[ar ? 1 : 0]} · {r.km}{" "}
                {t("demo km", "كم تجريبي")}
              </span>
            ))}
          </div>
        )}
        <small>
          {t(
            "Recognized demo cities: Ramallah, Nablus, Hebron, Bethlehem (Arabic or English). Suggestions never change your allocations.",
            "مدن التجربة المعروفة: رام الله، نابلس، الخليل، بيت لحم (بالعربية أو الإنجليزية). الاقتراحات لا تغيّر توزيعك.",
          )}
        </small>
      </div>
      <Field
        label={t(
          "Find products by name, SKU or category",
          "بحث الأصناف بالاسم أو الرمز أو الفئة",
        )}
        value={search}
        onChange={setSearch}
        required={false}
      />
      <Table
        headers={[
          t("Product / SKU", "الصنف / الرمز"),
          t("Company available / reserved", "المتاح / المحجوز بالشركة"),
          t("Add", "إضافة"),
        ]}
      >
        {filtered.map((product) => (
          <tr key={product.id}>
            <td>
              {product.name[ar ? 1 : 0]}
              <small>
                {product.sku} · {product.category[ar ? 1 : 0]} · {product.price.toLocaleString()} ILS
              </small>
            </td>
            <td>
              {inventory
                .filter(
                  (i) => i.product === product.id && d.stores[i.store].active,
                )
                .reduce((n, i) => n + Math.max(0, i.available), 0)}{" "}
              /{" "}
              {inventory
                .filter((i) => i.product === product.id)
                .reduce((n, i) => n + i.reserved, 0)}
            </td>
            <td>
              <button
                disabled={requested.some((r) => r.product === product.id)}
                onClick={() => {
                  setRequested((old) => [
                    ...old,
                    { product: product.id, requested: 1 },
                  ]);
                  setAgreement(false);
                }}
              >
                {t("Add product", "إضافة صنف")}
              </button>
            </td>
          </tr>
        ))}
      </Table>
      {!filtered.length && <Empty t={t} />}
      {requested.map((line) => {
        const available = inventory
            .filter(
              (i) => i.product === line.product && d.stores[i.store].active,
            )
            .reduce((n, i) => n + Math.max(0, i.available), 0),
          assigned = quantity(line.product);
        return (
          <article className="allocation-line" key={line.product}>
            <div className="row between">
              <h3>{d.products[line.product].name[ar ? 1 : 0]}</h3>
              <button
                onClick={() => {
                  setRequested((old) =>
                    old.filter((r) => r.product !== line.product),
                  );
                  setAllocations((old) =>
                    old.filter((a) => a.product !== line.product),
                  );
                  setAgreement(false);
                }}
              >
                {t("Remove product", "إزالة الصنف")}
              </button>
            </div>
            <Field
              label={t(
                "Original requested quantity",
                "الكمية المطلوبة الأصلية",
              )}
              type="number"
              min={1}
              value={line.requested}
              onChange={(v) => {
                setRequested((old) =>
                  old.map((r) =>
                    r.product === line.product
                      ? { ...r, requested: Number(v) }
                      : r,
                  ),
                );
                setAgreement(false);
              }}
            />
            <p>
              {t("Unit price / allocated subtotal","سعر الوحدة / مجموع التوزيع")}: {d.products[line.product].price.toLocaleString()} / {(assigned*d.products[line.product].price).toLocaleString()} ILS ·{" "}
              {t("Combined available", "إجمالي المتاح")}: {available} ·{" "}
              {t("Assigned / proposed approved", "الموزع / المقترح للموافقة")}:{" "}
              {assigned} · {t("Unallocated request", "الطلب غير الموزع")}:{" "}
              {Math.max(0, line.requested - assigned)}
            </p>
            {available < line.requested && (
              <p className="note warning">
                {t("Company stock shortage", "عجز مخزون الشركة")}:{" "}
                {line.requested - available}.{" "}
                {t(
                  "Modify the request or agree a partial order with the customer.",
                  "عدّل الطلب أو اتفق مع الزبون على طلب جزئي.",
                )}
              </p>
            )}
            <div className="allocation-branches">
              {d.stores
                .filter((s) => s.active)
                .map((s) => {
                  const stock = inventory.find(
                    (i) => i.product === line.product && i.store === s.id,
                  );
                  return (
                    <label key={s.id}>
                      {s.name[ar ? 1 : 0]}
                      <small>
                        {t("Available / reserved", "المتاح / المحجوز")}:{" "}
                        {stock?.available ?? 0} / {stock?.reserved ?? 0}
                      </small>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        aria-label={`${t("Assign quantity", "توزيع كمية")} ${d.products[line.product].name[ar ? 1 : 0]} ${s.name[ar ? 1 : 0]}`}
                        value={
                          allocations.find(
                            (a) =>
                              a.product === line.product && a.store === s.id,
                          )?.quantity ?? 0
                        }
                        onChange={(e) =>
                          setAmount(line.product, s.id, e.target.value)
                        }
                      />
                      {distances?.[s.id] !== undefined && (
                        <small>
                          {distances[s.id]} {t("demo km", "كم تجريبي")}
                        </small>
                      )}
                    </label>
                  );
                })}
            </div>
          </article>
        );
      })}
      {partial && requested.length > 0 && (
        <label className="agreement">
          <input
            type="checkbox"
            checked={agreement}
            onChange={(e) => {setAgreement(e.target.checked);setFeedback("");}}
          />
          <span>
            {t(
              "The customer explicitly agreed to these revised quantities (including omitted products). Reserve only these approved allocations.",
              "وافق الزبون صراحةً على هذه الكميات المعدلة (بما فيها الأصناف المستبعدة). يُحجز فقط هذا التوزيع المعتمد.",
            )}
          </span>
        </label>
      )}
      {feedback && (
        <p className="note warning" role="alert">
          {errors[feedback] ??
            t(
              "Could not save. Review the allocation and retry.",
              "تعذّر الحفظ. راجع التوزيع وحاول مجدداً.",
            )}
        </p>
      )}
      <div className="row form-actions">
        <strong>{t("Cart total · allocated quantities","إجمالي السلة · الكميات الموزعة")}: {total.toLocaleString()} ILS</strong>
        <button
          className="primary"
          disabled={offline || requested.length === 0}
          onClick={() => {
            if (error) {
              setFeedback(error);
              return;
            }
            setFeedback("");
            setReview(true);
          }}
        >
          {t("Review approved allocation", "مراجعة التوزيع المعتمد")}
        </button>
        <small>
          {t("Reservation duration", "مدة الحجز")}: {d.duration}{" "}
          {t("hours; extensions remain +6h.", "ساعة؛ التمديد يبقى +٦ ساعات.")}
        </small>
      </div>
      {review && (
        <ReviewDialog
          title={t(
            "Review complete order",
            "مراجعة الطلب كاملاً",
          )}
          t={t}
          offline={offline}
          finalActions={<>
            <button type="button" disabled={offline} onClick={()=>submit("Reserved")}>{t("Reserve for customer","حجز للزبون")}</button>
            <button type="button" className="primary" disabled={offline} onClick={()=>submit("Confirmed")}>{t("Confirm order for preparation","تأكيد الطلب للتحضير")}</button>
          </>}
          onClose={() => setReview(false)}
          onSave={() => undefined}
          review={
            <>
              <p>
                {name} · {contact} · {city}
              </p>
              <p>
                {partial
                  ? t(
                      "Customer agreed to partial quantities.",
                      "وافق الزبون على الكميات الجزئية.",
                    )
                  : t("Full requested quantities.", "كامل الكميات المطلوبة.")}
              </p>
              <Table
                headers={[
                  t("Product", "الصنف"),
                  t("Requested", "المطلوب"),
                  t("Approved", "المعتمد"),
                ]}
              >
                {requested.map((r) => (
                  <tr key={r.product}>
                    <td>{d.products[r.product].name[ar ? 1 : 0]}</td>
                    <td>{r.requested}</td>
                    <td>{quantity(r.product)}</td>
                  </tr>
                ))}
              </Table>
              <p><strong>{t("Approved order total","إجمالي الطلب المعتمد")}: {total.toLocaleString()} ILS</strong></p>
              <p className="note">{t(`Reserve for an undecided customer: expires after ${d.duration} hours. Confirm only when the customer has agreed: ready for preparation, with no automatic expiry.`,`احجز للزبون غير المتأكد: ينتهي بعد ${d.duration} ساعة. أكّد فقط بعد موافقة الزبون: جاهز للتحضير دون انتهاء تلقائي.`)}</p>
              {command.allocations.map((a) => (
                <p key={`${a.product}-${a.store}`}>
                  {d.stores[a.store].name[ar ? 1 : 0]} ·{" "}
                  {d.products[a.product].name[ar ? 1 : 0]} × {a.quantity}
                </p>
              ))}
              <p className="note">
                {t(
                  "All lines are validated together against current stock. A conflict rejects the whole order, not just one branch.",
                  "تُفحص جميع الأسطر معاً مقابل المخزون الحالي. التعارض يرفض الطلب كاملاً، وليس فرعاً واحداً.",
                )}
              </p>
            </>
          }
        >
          <p>
            {t(
              "Continue to the final review of customer-approved quantities and branch allocations.",
              "تابع إلى المراجعة النهائية للكميات المعتمدة من الزبون وتوزيع الفروع.",
            )}
          </p>
        </ReviewDialog>
      )}
    </section>
  );
}
