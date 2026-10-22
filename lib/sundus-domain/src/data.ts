export const stores = [
  ["Ramallah", "رام الله"],
  ["Nablus", "نابلس"],
  ["Hebron", "الخليل"],
  ["Bethlehem", "بيت لحم"],
] as const;
// Catalog copied from Sundus _shared.tsx; inventory and customers are frontend-owned fiction.
const rows: [string, string, number][] = [
  ["Handwoven Wool Rug 3×4m", "سجادة صوف يدوية ٣×٤م", 1850],
  ["Amara 3-Seat Sofa", "كنبة أمارا ٣ مقاعد", 3250],
  ["Brass Table Lamp", "مصباح طاولة نحاسي", 285],
  ["Linen Cushion · Olive", "وسادة كتان · زيتوني", 85],
  ["Oak Side Table", "طاولة جانبية بلوط", 460],
  ["Ceramic Serving Bowl", "وعاء تقديم خزفي", 125],
  ["Cotton Throw · Sand", "غطاء قطني · رملي", 175],
  ["Round Wall Mirror", "مرآة حائط دائرية", 340],
  ["Woven Storage Basket", "سلة تخزين منسوجة", 95],
  ["Glass Carafe", "إبريق زجاجي", 78],
  ["Dining Chair · Natural", "كرسي سفرة · طبيعي", 395],
  ["Stoneware Mug Set", "طقم أكواب فخارية", 145],
  ["Cotton Bath Towels", "مناشف حمّام قطنية", 155],
  ["Bed Linen Set", "طقم أغطية سرير", 385],
  ["Cedar Scented Candle", "شمعة برائحة الأرز", 68],
];
const categories = [
  ["Textiles", "منسوجات"],
  ["Furniture", "أثاث"],
  ["Lighting", "إضاءة"],
  ["Textiles", "منسوجات"],
  ["Furniture", "أثاث"],
  ["Tableware", "أدوات المائدة"],
  ["Textiles", "منسوجات"],
  ["Decor", "ديكور"],
  ["Storage", "تخزين"],
  ["Tableware", "أدوات المائدة"],
  ["Furniture", "أثاث"],
  ["Tableware", "أدوات المائدة"],
  ["Bath", "حمّام"],
  ["Bedding", "مفروشات"],
  ["Decor", "ديكور"],
];
export const products = rows.map((r, i) => ({
  id: i,
  sku: `SD-${1001 + i}`,
  name: [r[0], r[1]],
  price: r[2],
  category: categories[i],
}));
export type Inventory = {
  product: number;
  store: number;
  available: number;
  reserved: number;
  /** Approved transfer allocations; they hold units without changing physical stock. */
  transferHeld?: number;
  updated: number;
};
export const initialInventory = (): Inventory[] =>
  products.flatMap((p) =>
    stores.map((_, s) => ({
      product: p.id,
      store: s,
      available: Math.max(
        0,
        [6, 4, 1, 2][s] + (p.id % 3) - (p.id === 7 ? 3 : 0),
      ),
      reserved: [2, 1, 2, 0][s],
      updated: Date.now() - [3, 12, 29, 54][s] * 3600000,
    })),
  );
export const customers = [
  {
    id: "c1",
    name: ["Demo customer A", "زبون تجريبي أ"],
    contact: "customer.a@example.invalid",
  },
  {
    id: "c2",
    name: ["Demo customer B", "زبون تجريبي ب"],
    contact: "customer.b@example.invalid",
  },
  {
    id: "c3",
    name: ["Demo customer C", "زبون تجريبي ج"],
    contact: "customer.c@example.invalid",
  },
];
export const conversations = [
  { id: "IG-021", customer: "c1", channel: "Instagram" },
  { id: "WA-018", customer: "c1", channel: "WhatsApp" },
  { id: "WA-023", customer: "c2", channel: "WhatsApp" },
  { id: "IG-030", customer: "c3", channel: "Instagram" },
];
export type Draft = {
  city?: string;
  product: number;
  store: number;
  qty: string;
  customerId: string;
  name: string;
  contact: string;
  conversation: string;
};
export type Status =
  "Reserved" | "Confirmed" | "Preparing" | "Sent" | "Cancelled" | "Expired";
export type Reservation = {
  priceEstimated?: boolean;
  historical?: boolean;
  groupId?: string;
  portionId?: string;
  id: string;
  draft: Draft;
  created: number;
  expires: number;
  total: number;
  status: Status;
  actorId: string;
  changed: number;
  token?: string;
};
export const fresh = (updated: number, now = Date.now()) => {
  const hours = (now - updated) / 3600000;
  return hours < 24 ? "green" : hours <= 48 ? "yellow" : "red";
};
export const validQuantity = (qty: string | number, available: number) =>
  String(qty).trim() !== "" &&
  Number.isSafeInteger(Number(qty)) &&
  Number(qty) > 0 &&
  Number(qty) <= available;
export const expiry = (created: number) => created + 6 * 60 * 60 * 1000;
const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .trim();
export const matches = (p: (typeof products)[number], search: string) =>
  normalize([...p.name, p.sku, ...p.category].join(" ")).includes(
    normalize(search),
  );
