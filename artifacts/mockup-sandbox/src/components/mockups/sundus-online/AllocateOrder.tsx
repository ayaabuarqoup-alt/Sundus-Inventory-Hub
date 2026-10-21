import { useEffect, useState } from "react";
import { matches, type Reservation } from "./data";
import { creditedState } from "./orderEditing";
import { ownerData } from "./ownerLogic";
import { inventoryFor } from "./workflow";
import {
  mockDistances,
  recommendBranches,
  validateAllocation,
  proposeAllocations,
  type RequestLine,
  type Allocation,
  type AllocationCommand,
} from "./allocations";
import { Field, ReviewDialog, Table, Empty, type OwnerProps } from "./OwnerUI";
import { OrderGroups } from "./OrderGroups";
import { approvalMissing } from "./OrderPresentation";
export type EditCart = {
  id: string;
  version: string;
  lines: Reservation[];
  requested: RequestLine[];
};
export function AllocateOrder(
  p: OwnerProps & {
    edit?: EditCart;
    onOrders: () => void;
    scenario: string;
    entry?: { id: string; product: number; quantity: number };
  },
) {
  const { state, ar, t, actor, run, offline } = p,
    d = ownerData(state),
    stockState = p.edit
      ? creditedState(state, p.edit.id, actor, p.scope)
      : state,
    inventory = inventoryFor(stockState);
  const [search, setSearch] = useState(""),
    [city, setCity] = useState(p.edit?.lines[0].draft.city ?? ""),
    [name, setName] = useState(p.edit?.lines[0].draft.name ?? ""),
    [contact, setContact] = useState(p.edit?.lines[0].draft.contact ?? "");
  const [auto, setAuto] = useState(!p.edit);
  const [requested, setRequested] = useState<RequestLine[]>(
      p.edit?.requested ?? [],
    ),
    [allocations, setAllocations] = useState<Allocation[]>(
      p.edit?.lines.map((r) => ({
        product: r.draft.product,
        store: r.draft.store,
        quantity: Number(r.draft.qty),
      })) ?? [],
    ),
    [agreement, setAgreement] = useState(false),
    [review, setReview] = useState(false),
    [feedback, setFeedback] = useState(""),
    [success, setSuccess] = useState(""),
    [token, setToken] = useState(() => crypto.randomUUID());
  useEffect(() => {
    if (!p.entry) return;
    const entry = p.entry;
    setAuto(true);
    setSuccess("");
    setRequested((old) =>
      old.some((r) => r.product === entry.product)
        ? old.map((r) =>
            r.product === entry.product
              ? { ...r, requested: r.requested + entry.quantity }
              : r,
          )
        : [...old, { product: entry.product, requested: entry.quantity }],
    );
    setAgreement(false);
    setFeedback("");
  }, [p.entry]);
  const filtered = d.products.filter(
    (p) =>
      p.active &&
      d.categories.some((c) => c.active && c.name[0] === p.category[0]) &&
      matches(p, search),
  );
  const distances = mockDistances(city),
    recommendations = recommendBranches(stockState, city, requested).filter(
      (r) => p.scope === undefined || r.store === p.scope,
    ),
    nearest = recommendations.find((r) => r.eligible);
  const proposal = proposeAllocations(stockState, city, requested, p.scope);
  const proposalKey = JSON.stringify(proposal.allocations);
  useEffect(() => {
    if (!auto || !proposal.known) return;
    setAllocations(JSON.parse(proposalKey) as Allocation[]);
    setAgreement(false);
    setFeedback("");
  }, [auto, proposalKey, proposal.known]);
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
    customer: {
      name,
      contact,
      customerId: p.edit?.lines[0].draft.customerId ?? "",
      conversation: p.edit?.lines[0].draft.conversation ?? "",
    },
    requested,
    allocations: allocations.filter((a) => a.quantity !== 0),
    agreement,
  };
  const needsRenewal = !!p.edit?.lines.some((r) => r.status !== "Reserved");
  const existingApprovalNeeded = !!p.edit?.lines.some(
    (r) =>
      p.blockedConfirmation?.includes(r.id) || approvalMissing(r, state.groups),
  );
  const previousProducts = new Set(
    p.edit?.lines.map((r) => r.draft.product) ?? [],
  );
  const approvedChanged =
    !!p.edit &&
    ([...previousProducts].some(
      (product) =>
        p
          .edit!.lines.filter((r) => r.draft.product === product)
          .reduce((n, r) => n + Number(r.draft.qty), 0) !== quantity(product),
    ) ||
      allocations.some(
        (a) => a.quantity > 0 && !previousProducts.has(a.product),
      ));
  const error =
    validateAllocation(stockState, command) ??
    (needsRenewal && approvedChanged && !agreement ? "agreement" : undefined);
  const unitPrice = (product: number, store: number) => {
    const line = p.edit?.lines.find(
      (r) => r.draft.product === product && r.draft.store === store,
    );
    return line
      ? line.total / Number(line.draft.qty)
      : d.products[product].price;
  };
  const subtotal = (product: number) =>
    allocations
      .filter((a) => a.product === product)
      .reduce((sum, a) => sum + a.quantity * unitPrice(a.product, a.store), 0);
  const total = requested.reduce((sum, r) => sum + subtotal(r.product), 0);
  const submit = (mode: "Reserved" | "Confirmed") => {
    if (offline) {
      setFeedback("offline");
      setReview(false);
      return;
    }
    if (p.scenario !== "normal") {
      setFeedback(p.scenario === "conflict" ? "stock" : "error");
      setReview(false);
      return;
    }
    const result = run(
      p.edit
        ? {
            ...command,
            kind: "editOrder",
            id: p.edit.id,
            version: p.edit.version,
            scope: p.scope,
          }
        : { ...command, mode },
    );
    setReview(false);
    if (result.error) {
      setFeedback(result.error);
      return;
    }
    if (p.edit) {
      p.onOrders();
      return;
    }
    setSuccess(result.state.groups?.find((g) => g.token === token)?.id ?? "");
    setToken(crypto.randomUUID());
    setRequested([]);
    setAllocations([]);
    setAgreement(false);
    setFeedback("");
  };
  const errors: Record<string, string> = {
    stale: t(
      "This order changed while you were editing. Cancel editing and reopen it. Nothing from this draft was saved.",
      "تغيّر الطلب أثناء التعديل. ألغِ التعديل وافتحه مجدداً. لم تُحفظ المسودة.",
    ),
    permission: t(
      "This order is no longer editable or the allocation is outside your permission. Nothing was saved.",
      "الطلب لم يعد قابلاً للتعديل أو التوزيع خارج صلاحيتك. لم يُحفظ شيء.",
    ),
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
    stock: p.edit
      ? t(
          "Changes were not saved. Available stock is insufficient; existing holds and preparation remain unchanged.",
          "لم تُحفظ التغييرات. المخزون غير كافٍ؛ الحجوزات والتجهيز الحاليان لم يتغيرا.",
        )
      : t(
          "Allocated stock is no longer available. Review quantities; nothing has been reserved.",
          "المخزون الموزع لم يعد متاحاً. راجع الكميات؛ لم يتم حجز أي شيء.",
        ),
    agreement: t(
      "Partial orders and changes to previously approved quantities need explicit customer approval.",
      "الطلبات الجزئية وتغيير الكميات المعتمدة سابقاً تتطلب موافقة الزبون الصريحة.",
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
    setAuto(false);
    setAgreement(false);
    setFeedback("");
    setAllocations((old) => [
      ...old.filter((a) => a.product !== product || a.store !== store),
      { product, store, quantity: text === "" ? 0 : Number(text) },
    ]);
  };
  const changeRequested = (product: number, requested: number) => {
    setRequested((old) =>
      old.map((r) => (r.product === product ? { ...r, requested } : r)),
    );
    setAgreement(false);
    setAuto(true);
  };
  const reset = () => {
    setAuto(true);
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
    <section className="card order-cart">
      <div className="eyebrow">
        {t(
          "CENTRAL ONLINE TEAM / BRANCH ALLOCATION",
          "فريق الأونلاين المركزي / التوزيع على الفروع",
        )}
      </div>
      <h2>{t("One customer. One order cart.", "زبون واحد. سلة طلب واحدة.")}</h2>
      {p.edit && (
        <div className="note warning">
          <h3>
            {t("Editing existing order", "تعديل طلب قائم")} · {p.edit.id}
          </h3>
          <p>
            {t(
              "Existing holds are credited for this review only. Save replaces allocations atomically; reservation deadlines do not restart. Changed Preparing lines return to Confirmed for preparation review. Other lines keep their status.",
              "تُحتسب الحجوزات الحالية لصالح المراجعة فقط. الحفظ يستبدل التوزيع دفعة واحدة دون إعادة مؤقت الحجز. أسطر التجهيز المتغيرة تعود إلى مؤكد لمراجعة التجهيز؛ باقي الأسطر تحتفظ بحالتها.",
            )}
          </p>
          <details>
            <summary>
              {t("Allocations before editing", "التوزيع قبل التعديل")}
            </summary>
            {p.edit.lines.map((r) => (
              <p key={r.id}>
                {d.products[r.draft.product].name[ar ? 1 : 0]} ·{" "}
                {d.stores[r.draft.store].name[ar ? 1 : 0]} × {r.draft.qty} ·{" "}
                {t(
                  r.status,
                  r.status === "Preparing"
                    ? "قيد التجهيز"
                    : r.status === "Confirmed"
                      ? "مؤكد"
                      : "محجوز",
                )}
              </p>
            ))}
          </details>
        </div>
      )}
      <p className="note">
        {t(
          "Mock suggestions use available stock and fictional distances, never live routing. Review or override them. Nothing changes until final save.",
          "تستخدم الاقتراحات المخزون المتاح ومسافات وهمية وليست مسارات حقيقية. راجعها أو عدّلها. لا يتغير شيء قبل الحفظ النهائي.",
        )}
      </p>
      <section className="cart-stage">
        <h3 className="cart-stage-title">
          <span>01</span>
          {t("Customer & city", "الزبون والمدينة")}
        </h3>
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
              setAuto(true);
              setAgreement(false);
            }}
          />
        </div>
      </section>
      <section className="cart-stage">
        <h3 className="cart-stage-title">
          <span>02</span>
          {t("Find & add products", "ابحث وأضف الأصناف")}
        </h3>
        <Field
          label={t(
            "Find products by name, SKU or category",
            "بحث الأصناف بالاسم أو الرمز أو الفئة",
          )}
          value={search}
          onChange={setSearch}
          required={false}
        />
        <div className="cart-search-results">
          <Table
            headers={[
              t("Product / SKU", "الصنف / الرمز"),
              t("Company available / reserved", "المتاح / المحجوز بالشركة"),
              t("Add", "إضافة"),
            ]}
          >
            {filtered.map((product) => (
              <tr key={product.id}>
                <td data-label={t("Product / SKU", "الصنف / الرمز")}>
                  {product.name[ar ? 1 : 0]}
                  <small>
                    {product.sku} · {product.category[ar ? 1 : 0]} ·{" "}
                    {product.price.toLocaleString()} ILS
                  </small>
                </td>
                <td data-label={t("Available / reserved", "المتاح / المحجوز")}>
                  {inventory
                    .filter(
                      (i) =>
                        i.product === product.id && d.stores[i.store].active,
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
                      setAuto(true);
                    }}
                  >
                    {t("Add product", "إضافة صنف")}
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        </div>
        {!filtered.length && <Empty t={t} />}
      </section>
      <section className="cart-stage">
        <h3 className="cart-stage-title">
          <span>03</span>
          {t("Your cart · requested quantities", "سلتك · الكميات المطلوبة")}
        </h3>
        {!requested.length && (
          <p className="cart-empty">
            {t(
              "Your cart is empty. Add a product above to start.",
              "سلتك فارغة. أضف صنفاً من الأعلى للبدء.",
            )}
          </p>
        )}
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
                <div>
                  <h3>{d.products[line.product].name[ar ? 1 : 0]}</h3>
                  <small>{d.products[line.product].sku}</small>
                </div>
                <button
                  onClick={() => {
                    setRequested((old) =>
                      old.filter((r) => r.product !== line.product),
                    );
                    setAllocations((old) =>
                      old.filter((a) => a.product !== line.product),
                    );
                    setAgreement(false);
                    setAuto(true);
                  }}
                >
                  {t("Remove product", "إزالة الصنف")}
                </button>
              </div>
              <div className="cart-quantity">
                <button
                  aria-label={t(
                    "Decrease requested quantity",
                    "تقليل الكمية المطلوبة",
                  )}
                  disabled={line.requested <= 1}
                  onClick={() =>
                    changeRequested(
                      line.product,
                      Math.max(1, line.requested - 1),
                    )
                  }
                >
                  −
                </button>
                <Field
                  label={t("Requested quantity", "الكمية المطلوبة")}
                  type="number"
                  min={1}
                  value={line.requested}
                  onChange={(v) => changeRequested(line.product, Number(v))}
                />
                <button
                  aria-label={t(
                    "Increase requested quantity",
                    "زيادة الكمية المطلوبة",
                  )}
                  onClick={() =>
                    changeRequested(line.product, line.requested + 1)
                  }
                >
                  +
                </button>
              </div>
              <div className="cart-item-metrics">
                <span>
                  {t("Available", "المتاح")}
                  <strong>{available}</strong>
                </span>
                <span>
                  {t("Allocated", "الموزع")}
                  <strong>{assigned}</strong>
                </span>
                <span>
                  {t("Not allocated", "غير موزع")}
                  <strong>{Math.max(0, line.requested - assigned)}</strong>
                </span>
                <span>
                  {t("Subtotal", "المجموع")}
                  <strong>{subtotal(line.product).toLocaleString()} ILS</strong>
                </span>
              </div>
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
            </article>
          );
        })}
      </section>
      <section className="cart-stage">
        <h3 className="cart-stage-title">
          <span>04</span>
          {t("Recommended branches & allocations", "الفروع المقترحة والتوزيع")}
        </h3>
        <div className="cart-recommendation">
          <strong>
            {t(
              "Fictional distances · no live routing",
              "مسافات وهمية · لا مسارات حية",
            )}
          </strong>
          <p>
            {!city
              ? t(
                  "Enter a city in step 1 to see a proposal.",
                  "أدخل المدينة في الخطوة ١ لعرض الاقتراح.",
                )
              : !distances
                ? t(
                    "No mock distances for this area. Allocate manually; no location is inferred.",
                    "لا توجد مسافات تجريبية لهذه المنطقة. وزّع يدوياً؛ لا يُستنتج الموقع.",
                  )
                : nearest
                  ? `${t("Nearest branch that can fulfill the full cart", "أقرب فرع يلبي السلة كاملة")}: ${d.stores[nearest.store].name[ar ? 1 : 0]} · ${nearest.km} ${t("demo km", "كم تجريبي")}`
                  : t(
                      "No single branch can fulfill the cart. Review the nearby-first split below.",
                      "لا يلبي فرع واحد السلة. راجع التوزيع حسب الأقرب أدناه.",
                    )}
          </p>
          <div className="row">
            <span>
              {auto && proposal.known
                ? t("Automatic proposal", "اقتراح تلقائي")
                : t("Manual allocations retained", "التوزيع اليدوي محفوظ")}
            </span>
            <button
              disabled={!proposal.known}
              onClick={() => {
                setAuto(true);
                setAllocations(proposal.allocations);
                setAgreement(false);
                setFeedback("");
              }}
            >
              {t("Recalculate proposal", "إعادة حساب الاقتراح")}
            </button>
          </div>
          <details>
            <summary>
              {t(
                "Mock distances & how this works",
                "المسافات التجريبية وطريقة العمل",
              )}
            </summary>
            <p>
              {t(
                "Ramallah, Nablus, Hebron and Bethlehem only. Manual allocation changes stop proposals; changing the requested cart recalculates them.",
                "رام الله ونابلس والخليل وبيت لحم فقط. التوزيع اليدوي يوقف الاقتراح؛ تغيير السلة يعيد حسابه.",
              )}
            </p>
            {recommendations.map((r) => (
              <span className="chip" key={r.store}>
                {d.stores[r.store].name[ar ? 1 : 0]} · {r.km}{" "}
                {t("demo km", "كم تجريبي")}
              </span>
            ))}
          </details>
          {proposal.known && proposal.shortages.length > 0 && (
            <p className="note warning">
              {t("Combined shortage", "العجز الإجمالي")}:{" "}
              {proposal.shortages
                .map(
                  (r) =>
                    `${d.products[r.product]?.name[ar ? 1 : 0]}: ${r.requested}`,
                )
                .join(" · ")}
            </p>
          )}
        </div>
        {requested.map((line) => (
          <div className="cart-allocation-product" key={line.product}>
            <h4>{d.products[line.product].name[ar ? 1 : 0]}</h4>
            <div className="allocation-branches">
              {d.stores
                .filter(
                  (s) =>
                    s.active && (p.scope === undefined || p.scope === s.id),
                )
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
                    </label>
                  );
                })}
            </div>
          </div>
        ))}
      </section>
      <section className="cart-stage cart-final">
        <h3 className="cart-stage-title">
          <span>05</span>
          {t("Summary & review", "الملخص والمراجعة")}
        </h3>
        <p>
          {requested.length} {t("products", "أصناف")} ·{" "}
          {allocations.reduce((n, a) => n + Math.max(0, a.quantity), 0)}{" "}
          {t("allocated units", "وحدات موزعة")} ·{" "}
          {
            new Set(
              allocations.filter((a) => a.quantity > 0).map((a) => a.store),
            ).size
          }{" "}
          {t("branches", "فروع")}
        </p>
        {(partial || needsRenewal || existingApprovalNeeded) &&
          requested.length > 0 && (
            <label className="agreement">
              <input
                type="checkbox"
                checked={agreement}
                onChange={(e) => {
                  setAgreement(e.target.checked);
                  setFeedback("");
                }}
              />
              <span>
                {t(
                  "The customer explicitly approved the revised order quantities, including additions, reductions and omitted products.",
                  "وافق الزبون صراحةً على الكميات المعدلة، بما فيها الإضافات والتخفيضات والأصناف المستبعدة.",
                )}
              </span>
            </label>
          )}
        {existingApprovalNeeded && !agreement && (
          <p className="note warning">
            {t(
              "This existing order cannot be confirmed until customer approval is recorded. Use the checkbox above after the customer agrees.",
              "لا يمكن تأكيد هذا الطلب القائم قبل تسجيل موافقة الزبون. استخدم المربع أعلاه بعد موافقته.",
            )}
          </p>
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
          <strong>
            {t(
              "Cart total · allocated quantities",
              "إجمالي السلة · الكميات الموزعة",
            )}
            : {total.toLocaleString()} ILS
          </strong>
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
            {p.edit
              ? t("Review & save changes", "مراجعة وحفظ التغييرات")
              : t("Review entire order", "مراجعة الطلب كاملاً")}
          </button>
          <small>
            {t("Reservation duration", "مدة الحجز")}: {d.duration}{" "}
            {t("hours; extensions remain +6h.", "ساعة؛ التمديد يبقى +٦ ساعات.")}
          </small>
        </div>
        {!p.edit && (
          <p className="muted">
            {t(
              "After review, choose Reserve for customer or Confirm order for preparation. No stock changes before final submission.",
              "بعد المراجعة اختر حجز للزبون أو تأكيد الطلب للتحضير. لا يتغير المخزون قبل الإرسال النهائي.",
            )}
          </p>
        )}
      </section>
      {review && (
        <ReviewDialog
          title={t("Review complete order", "مراجعة الطلب كاملاً")}
          t={t}
          offline={offline}
          finalActions={
            p.edit ? (
              <button
                type="button"
                className="primary"
                disabled={offline || !!error}
                onClick={() => submit("Reserved")}
              >
                {t(
                  "Save reviewed order changes",
                  "حفظ تعديلات الطلب بعد المراجعة",
                )}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={offline || !!error}
                  onClick={() => submit("Reserved")}
                >
                  {t("Reserve for customer", "حجز للزبون")}
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={offline || !!error}
                  onClick={() => submit("Confirmed")}
                >
                  {t("Confirm order for preparation", "تأكيد الطلب للتحضير")}
                </button>
              </>
            )
          }
          onClose={() => setReview(false)}
          onSave={() => undefined}
          review={
            <>
              {error && (
                <p role="alert" className="note warning">
                  {errors[error]}
                </p>
              )}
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
                    <td data-label={t("Product", "الصنف")}>
                      {d.products[r.product].name[ar ? 1 : 0]}
                    </td>
                    <td data-label={t("Requested", "المطلوب")}>
                      {r.requested}
                    </td>
                    <td data-label={t("Approved", "المعتمد")}>
                      {quantity(r.product)}
                    </td>
                  </tr>
                ))}
              </Table>
              <p>
                <strong>
                  {t("Approved order total", "إجمالي الطلب المعتمد")}:{" "}
                  {total.toLocaleString()} ILS
                </strong>
              </p>
              <p className="note">
                {p.edit
                  ? t(
                      "Saving retains existing reservation deadlines and prices on retained lines. New allocations use current catalog prices. Changed preparation lines need review before continuing.",
                      "يحافظ الحفظ على مواعيد الحجز وأسعار الأسطر المحتفظ بها. يستخدم التوزيع الجديد أسعار الكتالوج الحالية. أسطر التجهيز المتغيرة تتطلب مراجعة قبل المتابعة.",
                    )
                  : t(
                      `Reserve for an undecided customer: expires after ${d.duration} hours. Confirm only when the customer has agreed: ready for preparation, with no automatic expiry.`,
                      `احجز للزبون غير المتأكد: ينتهي بعد ${d.duration} ساعة. أكّد فقط بعد موافقة الزبون: جاهز للتحضير دون انتهاء تلقائي.`,
                    )}
              </p>
              {command.allocations.map((a) => (
                <p key={`${a.product}-${a.store}`}>
                  {d.stores[a.store].name[ar ? 1 : 0]} ·{" "}
                  {d.products[a.product].name[ar ? 1 : 0]} × {a.quantity}
                  {" · "}
                  {(
                    a.quantity * unitPrice(a.product, a.store)
                  ).toLocaleString()}{" "}
                  ILS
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
