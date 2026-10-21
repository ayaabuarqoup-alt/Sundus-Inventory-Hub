import { z } from "zod";
const text = z.string().max(300);
const name = z.array(z.string().min(1).max(200)).length(2);
const id = z.number().int().min(0).max(1000000);
const count = z.number().int().min(0).max(1000000);
const base = { actor: text.optional() };
const token = z.string().min(1).max(100);
const customer = z.object({ name: text.min(1), contact: text.min(1), customerId: text, conversation: text });
const allocation = {
  ...base, token, city: text.min(1), customer, agreement: z.boolean(),
  requested: z.array(z.object({ product: id, requested: count })).min(1).max(100),
  allocations: z.array(z.object({ product: id, store: id, quantity: count })).min(1).max(200),
};
const member = z.object({
  id: z.string().uuid(), name, role: z.enum(["owner","store_manager","store_staff","online_lead","online_agent"]),
  store: id.optional(), team: text, status: z.enum(["active","inactive"]), method: z.enum(["email","phone"]),
  email: text, phone: text, notes: text, added: z.number(), addedBy: text, token: token.optional(), previousStatus: z.enum(["active","pending"]).optional(),
});
const owner = { ...base, kind: z.literal("owner"), token, reason: text.min(1) };
export const commandSchema = z.union([
  z.object({ ...base, kind: z.literal("tick") }).strict(),
  z.object({ ...base, kind: z.literal("create"), token, draft: z.object({ ...customer.shape, product: id, store: id, qty: z.string().regex(/^[0-9]{1,7}$/), city: text.optional() }) }).strict(),
  z.object({ ...allocation, kind: z.literal("allocate"), mode: z.enum(["Reserved","Confirmed"]).optional() }).strict(),
  z.object({ ...allocation, kind: z.literal("editOrder"), id: text, version: z.string().max(50000), scope: id.optional() }).strict(),
  z.object({ ...base, kind: z.literal("act"), id: text, action: z.enum(["confirmed","extended","cancelled","preparing","sent"]), reason: text.optional() }).strict(),
  z.object({ ...owner, action: z.literal("movement"), product: id, store: id, movement: z.enum(["increase","decrease","correction"]), quantity: count, expected: z.number().int() }).strict(),
  z.object({ ...owner, action: z.literal("settings"), duration: z.number().int().min(1).max(72), notifications: z.boolean() }).strict(),
  z.object({ ...owner, action: z.literal("keep"), id: text }).strict(),
  z.object({ ...owner, action: z.literal("user"), member }).strict(),
  z.object({ ...owner, action: z.literal("product"), product: z.object({ id, name, sku: text.min(1), category: name, price: z.number().min(0).max(10000000), active: z.boolean() }) }).strict(),
  z.object({ ...owner, action: z.literal("category"), category: z.object({ id, name, active: z.boolean() }) }).strict(),
  z.object({ ...owner, action: z.literal("store"), store: z.object({ id, name, address: text, active: z.boolean() }) }).strict(),
]);
