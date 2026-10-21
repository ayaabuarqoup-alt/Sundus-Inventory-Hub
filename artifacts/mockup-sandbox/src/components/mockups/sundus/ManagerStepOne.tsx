import { useState } from "react";
import { ClipboardCheck, Search, ArrowRightLeft, Plus, Trash2, AlertTriangle, Check, X } from "lucide-react";
import "./ManagerStepOne.css";

type Product = { id: number; name: string; arabic: string; quantity: number };
type Entry = { id: number; date: string; label: string; amount: number; type: "sales" | "costs" };
const day = new Date().toLocaleDateString("en-CA");
const initial: Product[] = [
  { id: 1, name: "Handwoven Wool Rug", arabic: "سجادة صوف يدوية", quantity: 8 },
  { id: 2, name: "Amara 3-Seat Sofa", arabic: "كنبة أمارا ٣ مقاعد", quantity: 3 },
  { id: 3, name: "Brass Table Lamp", arabic: "مصباح طاولة نحاسي", quantity: 12 },
];

export function ManagerStepOne({ ar }: { ar: boolean }) {
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const [tasks, setTasks] = useState([{ id: 1, name: "Opening shelf check", arabic: "فحص رفوف الافتتاح", done: false }, { id: 2, name: "Verify lamp quantities", arabic: "التحقق من كميات المصابيح", done: false }]);
  const [logs, setLogs] = useState<{ id: number; text: string }[]>([]);
  const [note, setNote] = useState("");
  const [view, setView] = useState<"sales" | "stock">("sales");
  const [period, setPeriod] = useState("day");
  const [date, setDate] = useState(day);
  const [query, setQuery] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [record, setRecord] = useState({ label: "", amount: "", type: "sales" as "sales" | "costs" });
  const [products, setProducts] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [product, setProduct] = useState({ name: "", quantity: "" });
  const [remove, setRemove] = useState<number | null>(null);
  const [exchange, setExchange] = useState({ product: "", branch: "", quantity: "" });
  const [requests, setRequests] = useState<{ id: number; text: string; branch: string; quantity: number }[]>([]);
  const [feedback, setFeedback] = useState("");
  const branches = [["Nablus", "نابلس"], ["Hebron", "الخليل"], ["Bethlehem", "بيت لحم"]];
  const filtered = entries.filter(e => e.date.slice(0, period === "year" ? 4 : period === "month" ? 7 : 10) === date.slice(0, period === "year" ? 4 : period === "month" ? 7 : 10) && e.label.toLowerCase().includes(query.toLowerCase()));
  const sales = filtered.filter(e => e.type === "sales").reduce((sum, e) => sum + e.amount, 0);
  const costs = filtered.filter(e => e.type === "costs").reduce((sum, e) => sum + e.amount, 0);
  const selected = products.find(p => String(p.id) === exchange.product);
  const money = (cents: number) => (cents / 100).toLocaleString(ar ? "ar-PS" : "en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return <div className="sm-step-one mb-6 grid min-w-0 gap-4">
    <div className="rounded-2xl border border-[#d5ddc7] bg-[#e9eddc] px-5 py-3 text-sm text-[#53603d]">
      {t("STEP 01 / MANAGER TOOLS", "الخطوة ٠١ / أدوات المدير")}<p className="mt-1 text-xs">{t("Local interactive preview. Example check-tasks and catalog; no completed staff records or financial results are assumed. All changes reset on reload.", "معاينة تفاعلية محلية. مهام وكتالوج توضيحيان؛ لا نفترض سجلات موظفين مكتملة أو نتائج مالية. تُمسح التغييرات عند إعادة التحميل.")}</p>
    </div>
    <section className="sm-card min-w-0">
      <div className="sm-flex flex-wrap gap-3"><div><div className="sm-kicker">01 / {t("SUPERVISION", "المراقبة")}</div><h2 className="mt-2">{t("Employee Track & Supervision", "مراقبة جرد الموظف")}</h2></div><ClipboardCheck size={23}/></div>
      <div className="mt-5 grid min-w-0 gap-5 md:grid-cols-2">
        <div><div className="sm-flex"><h3>{t("Branch check-tasks", "مهام فحص الفرع")}</h3><span className="sm-dot">{tasks.filter(task => task.done).length}/{tasks.length} {t("completed", "مكتملة")}</span></div>
          {tasks.map(task => <label key={task.id} className="mt-3 flex cursor-pointer items-center gap-3 rounded-xl border border-[#e0e4d7] p-3">
            <input type="checkbox" className="!m-0 !h-4 !w-4 shrink-0 accent-[#53603d]" checked={task.done} onChange={() => setTasks(current => current.map(item => item.id === task.id ? { ...item, done: !item.done } : item))}/>
            <span className="flex-1 text-sm">{ar ? task.arabic : task.name}<small className="mt-1 block text-[#7d8374]">{t("Example task · local status", "مهمة توضيحية · حالة محلية")}</small></span>{task.done && <Check size={17}/>}
          </label>)}
          <p className="mt-3 text-xs text-[#7d8374]">{tasks.some(task => task.done) ? t("Checked tasks are complete in this preview only. Uncheck to reopen.", "المهام المحددة مكتملة في المعاينة فقط. أزل التحديد لإعادة فتحها.") : t("No completed tasks yet. Check a task after reviewing it.", "لا توجد مهام مكتملة بعد. حدّد المهمة بعد مراجعتها.")}</p>
        </div>
        <div className="rounded-2xl bg-[#f3eddf] p-4"><h3 className="flex items-center gap-2"><AlertTriangle size={18}/>{t("Active discrepancies", "الفروقات النشطة")}</h3>
          {!logs.length && <p className="my-4 text-sm">{t("No local discrepancy notes. Add an observation to flag it for your review.", "لا توجد ملاحظات فروقات محلية. أضف ملاحظة لمراجعتها.")}</p>}
          {logs.map(log => <div key={log.id} className="my-2 flex items-center justify-between gap-3 rounded-xl bg-[#faf8f0] p-3 text-sm"><span className="break-words">{log.text}</span><button className="sm-btn shrink-0" onClick={() => setLogs(current => current.filter(item => item.id !== log.id))}>{t("Resolve", "معالجة")}</button></div>)}
          <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); if (!note.trim()) return; setLogs(current => [...current, { id: Date.now(), text: note.trim() }]); setNote(""); }}>
            <label className="min-w-0 flex-1 text-xs">{t("Discrepancy note", "ملاحظة فرق")}<input required maxLength={180} value={note} onChange={e => setNote(e.target.value)} placeholder={t("What needs a second look?", "ما الذي يحتاج إلى مراجعة؟")}/></label><button type="submit" className="sm-btn">{t("Flag", "إضافة")}</button>
          </form>
        </div>
      </div>
    </section>
    <section className="sm-card min-w-0">
      <div className="sm-kicker">02 / {t("RESEARCH", "البحث")}</div><h2 className="mt-2">{t("Search. Compare. Understand.", "ابحث. قارن. افهم.")}</h2>
      <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label={t("Research view", "نوع البحث")}>
        {(["sales", "stock"] as const).map(mode => <button key={mode} className={`sm-btn ${view === mode ? "sm-primary" : ""}`} aria-pressed={view === mode} onClick={() => setView(mode)}>{mode === "sales" ? t("Sales & costs", "المبيعات والتكاليف") : t("Stock levels", "مستويات المخزون")}</button>)}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs">{t("Search records", "البحث في السجلات")}<div className="sm-search mt-1"><Search size={15}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder={t("Product or record…", "صنف أو سجل…")}/></div></label>
        <label className="text-xs">{t("Period", "الفترة")}<select value={period} onChange={e => setPeriod(e.target.value)}><option value="day">{t("Day", "يوم")}</option><option value="month">{t("Month", "شهر")}</option><option value="year">{t("Year", "سنة")}</option></select></label>
        <label className="text-xs">{t("Choose date", "اختر التاريخ")}<input type="date" required value={date} onChange={e => setDate(e.target.value)}/></label>
        <button className="sm-btn self-end" onClick={() => { setQuery(""); setPeriod("day"); setDate(day); }}>{t("Reset filters", "إعادة ضبط المرشحات")}</button>
      </div>
      {view === "sales" ? <>
        <p className="my-4 text-xs text-[#7d8374]">{t("Only records you enter below. These are not actual company sales or costs.", "السجلات التي تدخلها أدناه فقط. هذه ليست مبيعات أو تكاليف الشركة الفعلية.")}</p>
        <div className="grid gap-3 sm:grid-cols-3">{[[t("Local sales", "مبيعات محلية"), sales], [t("Local costs", "تكاليف محلية"), costs], [t("Sales − costs", "المبيعات − التكاليف"), sales - costs]].map(([label, amount]) => <div key={label} className="rounded-2xl bg-[#eef0e5] p-4"><p className="text-xs">{label}</p><strong className="mt-2 block text-2xl">₪ {money(Number(amount))}</strong></div>)}</div>
        <form className="mt-4 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={e => { e.preventDefault(); if (!record.label.trim() || !date || !/^\d{1,7}(\.\d{1,2})?$/.test(record.amount)) return; setEntries(current => [...current, { id: Date.now(), date, label: record.label.trim(), amount: Math.round(Number(record.amount) * 100), type: record.type }]); setRecord({ ...record, label: "", amount: "" }); }}>
          <label className="text-xs">{t("Record description", "وصف السجل")}<input required maxLength={100} value={record.label} onChange={e => setRecord({ ...record, label: e.target.value })}/></label>
          <label className="text-xs">{t("Type", "النوع")}<select value={record.type} onChange={e => setRecord({ ...record, type: e.target.value as Entry["type"] })}><option value="sales">{t("Sale", "مبيعات")}</option><option value="costs">{t("Cost", "تكلفة")}</option></select></label>
          <label className="text-xs">{t("Amount · ILS", "المبلغ · شيكل")}<input required type="number" min="0" max="9999999.99" step="0.01" value={record.amount} onChange={e => setRecord({ ...record, amount: e.target.value })}/></label><button type="submit" className="sm-btn">{t("Add local record", "إضافة سجل محلي")}</button>
        </form>
        <div className="mt-4 grid gap-2">{filtered.map(entry => <div key={entry.id} className="flex flex-wrap items-center gap-3 border-t border-[#e0e4d7] py-3 text-sm"><span>{entry.date}</span><strong className="flex-1">{entry.label}</strong><span>{entry.type === "sales" ? t("Sale", "مبيعات") : t("Cost", "تكلفة")} · ₪ {money(entry.amount)}</span><button className="sm-btn" aria-label={t("Delete local record", "حذف سجل محلي")} onClick={() => setEntries(current => current.filter(item => item.id !== entry.id))}><Trash2 size={14}/></button></div>)}</div>
        {!filtered.length && <p className="mt-4 text-sm">{t("No local records match this period.", "لا توجد سجلات محلية لهذه الفترة.")}</p>}
      </> : <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{products.filter(p => `${p.name} ${p.arabic}`.toLowerCase().includes(query.toLowerCase())).map(p => <div key={p.id} className="rounded-xl bg-[#eef0e5] p-4"><strong className="text-sm">{ar ? p.arabic : p.name}</strong><p>{p.quantity} {t("preview units", "وحدات معاينة")}</p></div>)}<p className="text-xs text-[#7d8374] sm:col-span-2 lg:col-span-3">{t("Current local catalog snapshot. Date filters apply to sales/cost records, not historical stock.", "لقطة الكتالوج المحلية الحالية. مرشحات التاريخ للسجلات المالية وليست للمخزون التاريخي.")}</p></div>}
    </section>
    <section className="sm-card min-w-0">
      <div className="sm-kicker">03 / {t("CATALOG & EXCHANGES", "الكتالوج والتبادل")}</div><h2 className="mt-2">{t("Plan your next move.", "خطّط لخطوتك التالية.")}</h2>
      <p className="text-xs text-[#7d8374]">{t("Local planner only. No shared product is created/deleted and no exchange is sent or reserved.", "مخطط محلي فقط. لا يُضاف أو يُحذف منتج مشترك ولا يُرسل طلب تبادل أو يُحجز مخزون.")}</p>
      <div className="my-4 flex flex-wrap gap-2"><button className="sm-btn sm-primary" onClick={() => { setAdding(!adding); setFeedback(""); }}><Plus size={15}/>{t("Add New Product", "إضافة منتج جديد")}</button><button className="sm-btn" onClick={() => { setProducts(initial); setRemove(null); setExchange({ product: "", branch: "", quantity: "" }); setFeedback(t("Local catalog reset.", "أُعيد ضبط الكتالوج المحلي.")); }}>{t("Reset local catalog", "إعادة ضبط الكتالوج المحلي")}</button></div>
      {adding && <form className="mb-4 grid items-end gap-3 rounded-xl bg-[#eef0e5] p-4 sm:grid-cols-3" onSubmit={e => { e.preventDefault(); if (product.name.trim().length < 2 || !/^\d{1,4}$/.test(product.quantity)) return; setProducts(current => [...current, { id: Date.now(), name: product.name.trim(), arabic: product.name.trim(), quantity: Number(product.quantity) }]); setAdding(false); setProduct({ name: "", quantity: "" }); setFeedback(t("Product added to the local planner.", "أُضيف المنتج للمخطط المحلي.")); }}>
        <label className="text-xs">{t("Product name", "اسم المنتج")}<input required minLength={2} maxLength={100} value={product.name} onChange={e => setProduct({ ...product, name: e.target.value })}/></label><label className="text-xs">{t("Local quantity", "الكمية المحلية")}<input required type="number" min={0} max={9999} value={product.quantity} onChange={e => setProduct({ ...product, quantity: e.target.value })}/></label><div className="flex flex-wrap gap-2"><button type="submit" className="sm-btn sm-primary">{t("Add locally", "إضافة محلية")}</button><button type="button" className="sm-btn" onClick={() => setAdding(false)}>{t("Cancel", "إلغاء")}</button></div>
      </form>}
      <div className="grid gap-2">{products.map(p => <div key={p.id} className="rounded-xl border border-[#e0e4d7] p-3"><div className="flex flex-wrap items-center gap-3"><strong className="min-w-0 flex-1 text-sm">{ar ? p.arabic : p.name}</strong><span className="text-xs">{p.quantity} {t("units", "وحدات")}</span><button className="sm-btn" onClick={() => setRemove(p.id)}><Trash2 size={14}/>{t("Remove Product", "حذف المنتج")}</button></div>{remove === p.id && <div className="mt-3 flex flex-wrap items-center gap-2 text-sm"><span>{t("Remove from this local view only?", "حذف من العرض المحلي فقط؟")}</span><button className="sm-btn" onClick={() => { setProducts(current => current.filter(item => item.id !== p.id)); if (exchange.product === String(p.id)) setExchange({ ...exchange, product: "" }); setRemove(null); }}>{t("Confirm", "تأكيد")}</button><button className="sm-btn" onClick={() => setRemove(null)}>{t("Cancel", "إلغاء")}</button></div>}</div>)}</div>
      <div className="mt-6 border-t border-[#e0e4d7] pt-5"><h3 className="flex items-center gap-2"><ArrowRightLeft size={19}/>{t("Inter-Branch Product Exchange", "طلب تبادل المنتجات بين الفروع")}</h3>
        <form className="mt-4 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={e => { e.preventDefault(); if (!selected || !exchange.branch || !/^\d{1,4}$/.test(exchange.quantity) || Number(exchange.quantity) < 1 || Number(exchange.quantity) > selected.quantity) return; setRequests(current => [...current, { id: Date.now(), text: ar ? selected.arabic : selected.name, quantity: Number(exchange.quantity), branch: exchange.branch }]); setExchange({ product: "", branch: "", quantity: "" }); setFeedback(t("Exchange preview created locally. Nothing was sent and stock is unchanged.", "أُنشئت معاينة تبادل محلية. لم يُرسل شيء ولم يتغير المخزون.")); }}>
          <label className="text-xs">{t("Product", "المنتج")}<select required value={exchange.product} onChange={e => setExchange({ ...exchange, product: e.target.value, quantity: "" })}><option value="">{t("Select product", "اختر المنتج")}</option>{products.map(p => <option key={p.id} value={p.id}>{ar ? p.arabic : p.name}</option>)}</select></label>
          <label className="text-xs">{t("Destination branch", "الفرع الوجهة")}<select required value={exchange.branch} onChange={e => setExchange({ ...exchange, branch: e.target.value })}><option value="">{t("Select destination", "اختر الوجهة")}</option>{branches.map((b, i) => <option key={i} value={i}>{b[ar ? 1 : 0]}</option>)}</select></label>
          <label className="text-xs">{t("Quantity", "الكمية")}<input required type="number" min={1} max={selected?.quantity ?? 0} value={exchange.quantity} onChange={e => setExchange({ ...exchange, quantity: e.target.value })}/></label><button type="submit" disabled={!selected || !selected.quantity} className="sm-btn sm-primary">{t("Preview exchange", "معاينة التبادل")}</button>
        </form>
        {requests.map(request => <div key={request.id} className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-[#eef0e5] p-3 text-sm"><span className="min-w-0 flex-1">{request.text} × {request.quantity} → {branches[Number(request.branch)][ar ? 1 : 0]}<small className="mt-1 block text-[#7d8374]">{t("LOCAL PREVIEW · NOT SENT", "معاينة محلية · غير مرسلة")}</small></span><button className="sm-btn" onClick={() => setRequests(current => current.filter(item => item.id !== request.id))}>{t("Cancel preview", "إلغاء المعاينة")}</button></div>)}
      </div>
      {feedback && <div role="status" className="mt-4 flex items-center gap-3 rounded-xl bg-[#e9eddc] p-3 text-sm"><Check size={17}/><span className="flex-1">{feedback}</span><button className="sm-btn" onClick={() => setFeedback("")} aria-label={t("Dismiss", "إغلاق")}><X size={14}/></button></div>}
    </section>
  </div>;
}
