import { Router } from "express";
import { z } from "zod";
import { tokenHash, type PoolClient } from "@workspace/db";
import { inventoryFor, reconcile } from "@workspace/sundus-domain/workflow";
import { account, transaction, fail, AuthError } from "../lib/sundus-auth";
import { hydrate, mirror } from "../lib/live-workspace";

const router = Router();
const timezone = "Asia/Hebron";
const bodySchema = z.object({
  requestId:z.string().uuid(),
  lines:z.array(z.object({
    productId:z.number().int().positive(),quantity:z.number().int().min(1).max(10000),
    expectedUnitCents:z.number().int().min(0).max(100000000),
  }).strict()).min(1).max(100),
}).strict();
export function priceCents(value: string): number {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) fail(409,"PRICE_PRECISION");
  const [whole,decimal=""] = value.split(".");
  const cents = Number(whole)*100 + Number(decimal.padEnd(2,"0"));
  if (!Number.isSafeInteger(cents) || cents>100000000) fail(409,"PRICE_PRECISION");
  return cents;
}
async function receipts(db:PoolClient,store:number,date:string|null,id?:string,offset=0) {
  const result=await db.query(`SELECT r.id,r.employee_name AS employee,r.store_name AS branch,r.created_at AS time,
    r.total_cents AS "totalCents",'Completed' AS status,
    json_agg(json_build_object('productId',o.item_id,'name',l.product_name,'code',l.product_code,
      'quantity',o.qty,'unitCents',l.unit_cents,'lineCents',l.unit_cents*o.qty) ORDER BY o.order_id) AS lines
    FROM sundus_walkin_receipts r JOIN sundus_walkin_lines l ON l.receipt_id=r.id JOIN sales_orders o ON o.order_id=l.order_id
    WHERE r.store_id=$1 AND ($2::date IS NULL OR (r.created_at AT TIME ZONE $3)::date=$2::date)
    AND ($4::uuid IS NULL OR r.id=$4::uuid) GROUP BY r.id ORDER BY r.created_at DESC,r.id LIMIT 100 OFFSET $5`,
    [store,date,timezone,id??null,offset]);
  return result.rows.map(r=>({...r,totalCents:Number(r.totalCents),time:r.time.toISOString()}));
}
router.all("/",async(req,res)=>{
  if(!["GET","POST"].includes(req.method)){res.sendStatus(405);return;}
  try {
    const body=req.method==="POST"?bodySchema.parse(req.body):null;
    const filter=z.string().regex(/^(today|\d{4}-\d{2}-\d{2})$/).optional().parse(req.query.date);
    const offset=z.coerce.number().int().min(0).max(100000).default(0).parse(req.query.offset);
    if(filter&&filter!=="today"&&(filter.startsWith("0000")||new Date(`${filter}T12:00:00Z`).toISOString().slice(0,10)!==filter))fail(400,"INVALID_DATE");
    const result=await transaction(async db=>{
      // Same lock ordering as online orders; never lock an actor while awaiting this row.
      const {rows:[locked]}=await db.query("SELECT metadata FROM sundus_live_state WHERE id=1 FOR UPDATE");
      if(!locked)fail(503,"Workspace migration is required.");
      const actor=(await account(db,req))!;
      if(actor.role!=="store_staff"||!actor.store_id||!actor.legacy_user_id)fail(403,"STAFF_ONLY");
      const store=Number(actor.store_id);
      const lines=body?[...body.lines].sort((a,b)=>a.productId-b.productId):[];
      const fingerprint=tokenHash(JSON.stringify(lines));
      if(body){
        if(new Set(lines.map(l=>l.productId)).size!==lines.length)fail(400,"DUPLICATE_PRODUCT");
        const previous=(await db.query("SELECT actor,store_id,fingerprint FROM sundus_walkin_receipts WHERE id=$1",[body.requestId])).rows[0];
        if(previous){
          if(previous.actor!==actor.id||previous.store_id!==store||previous.fingerprint!==fingerprint)fail(409,"IDEMPOTENCY_CONFLICT");
          return {receipt:(await receipts(db,store,null,body.requestId))[0]};
        }
      }
      const {rows:[clock]}=await db.query("SELECT stamp,(stamp AT TIME ZONE $1)::date::text AS today FROM (SELECT clock_timestamp() AS stamp) AS clock",[timezone]);
      const date=filter==="today"?clock.today:filter??null;
      const loaded=await hydrate(db,locked.metadata);
      const state=reconcile(loaded.state,Date.now());
      if(JSON.stringify(state)!==JSON.stringify(loaded.state))await mirror(db,loaded,state,actor,Date.now());
      const index=loaded.storeIds.indexOf(store);
      const branch=state.owner!.stores[index];
      if(!branch)fail(403,"BRANCH_REQUIRED");
      const stock=inventoryFor(state);
      const prices=(await db.query("SELECT item_id,price_ils::text AS price FROM items")).rows;
      const catalog=state.owner!.products.map(p=>({
        productId:loaded.productIds[p.id],name:p.name,code:p.sku,category:p.category,
        unitCents:priceCents(prices.find(row=>row.item_id===loaded.productIds[p.id]).price),
        available:stock.find(i=>i.store===index&&i.product===p.id)?.available??0,
        active:branch.active&&p.active&&!!state.owner!.categories.find(c=>c.name[0]===p.category[0]&&c.active),
      }));
      if(body){
        if(lines.some(l=>!catalog.find(p=>p.productId===l.productId)?.active))fail(409,"PRODUCT_UNAVAILABLE");
        if(lines.some(l=>catalog.find(p=>p.productId===l.productId)?.unitCents!==l.expectedUnitCents))fail(409,"PRICE_CHANGED");
        if(lines.some(l=>catalog.find(p=>p.productId===l.productId)!.available<l.quantity))fail(409,"INSUFFICIENT_STOCK");
        const total=lines.reduce((sum,l)=>sum+catalog.find(p=>p.productId===l.productId)!.unitCents*l.quantity,0);
        if(!Number.isSafeInteger(total))fail(400,"TOTAL_TOO_LARGE");
        await db.query(`INSERT INTO sundus_walkin_receipts(id,actor,employee_id,store_id,employee_name,store_name,fingerprint,total_cents,created_at)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[body.requestId,actor.id,actor.legacy_user_id,store,actor.name,branch.name[0],fingerprint,total,clock.stamp]);
        for(const line of lines){
          const product=catalog.find(p=>p.productId===line.productId)!;
          const {rows:[inventory]}=await db.query(`UPDATE store_inventory SET qty_on_hand=qty_on_hand-$3,last_updated=now(),updated_by=$4
            WHERE store_id=$1 AND item_id=$2 AND qty_on_hand >= $3 RETURNING qty_on_hand`,
            [store,line.productId,line.quantity,actor.legacy_user_id]);
          if(!inventory)fail(409,"INSUFFICIENT_STOCK");
          await db.query("INSERT INTO stock_updates(store_id,item_id,old_qty,new_qty,reason,user_id) VALUES($1,$2,$3,$4,'sale',$5)",
            [store,line.productId,inventory.qty_on_hand+line.quantity,inventory.qty_on_hand,actor.legacy_user_id]);
          const {rows:[sale]}=await db.query("SELECT COALESCE(max(order_id),0)+1 AS id FROM sales_orders");
          await db.query(`INSERT INTO sales_orders(order_id,dm_id,store_id,item_id,qty,order_date,fulfilled_date,status)
            VALUES($1,NULL,$2,$3,$4,$5::date,$5::date,'fulfilled')`,[sale.id,store,line.productId,line.quantity,clock.today]);
          await db.query("INSERT INTO sundus_walkin_lines(order_id,receipt_id,product_name,product_code,unit_cents) VALUES($1,$2,$3,$4,$5)",
            [sale.id,body.requestId,product.name[0],product.code,product.unitCents]);
        }
        // Do not mirror the stale pre-sale projection: future hydration reads the
        // deducted physical stock. Walk-in lines never become online Sent records.
        await db.query("UPDATE sundus_live_state SET revision=revision+1 WHERE id=1");
        return {receipt:(await receipts(db,store,null,body.requestId))[0]};
      }
      const {rows:[totals]}=await db.query(`SELECT count(*) AS transactions,COALESCE(sum(r.total_cents),0) AS gross,
        COALESCE(sum((SELECT sum(o.qty) FROM sundus_walkin_lines l JOIN sales_orders o ON o.order_id=l.order_id WHERE l.receipt_id=r.id)),0) AS units
        FROM sundus_walkin_receipts r WHERE r.store_id=$1 AND (r.created_at AT TIME ZONE $2)::date=$3::date`,[store,timezone,clock.today]);
      return {catalog,branch:branch.name,employee:actor.name,today:clock.today,timezone,
        daily:{grossCents:Number(totals.gross),transactions:Number(totals.transactions),units:Number(totals.units)},
        receipts:await receipts(db,store,date,undefined,offset),limit:100};
    });
    res.json(result);
  }catch(error){
    if(error instanceof AuthError){res.status(error.status).json({error:error.message});return;}
    if(error instanceof Error&&(error.name==="ZodError"||error.name==="RangeError")){res.status(400).json({error:"INVALID_REQUEST"});return;}
    req.log.error("Walk-in transaction failed");
    res.status(500).json({error:"SAVE_FAILED_RETRY_SAME_REQUEST"});
  }
});
export default router;
