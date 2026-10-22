import { Router } from "express";
import { z } from "zod";
import { tokenHash } from "@workspace/db";
import { account, transaction, AuthError, fail } from "../lib/sundus-auth";
import { hydrate, mirror, type Metadata } from "../lib/live-workspace";
import { reconcile } from "@workspace/sundus-domain/workflow";
import { managerAccess, transferCommand, transferInput } from "../lib/manager-transfers";
import { managerReport, reportRange } from "../lib/manager-reports";

const router=Router();
router.all(["/manager","/transfers"],async(req,res)=>{
  if(!((req.path==="/manager"&&req.method==="GET")||(req.path==="/transfers"&&req.method==="POST"))){res.sendStatus(405);return;}
  try{
    const body=req.method==="POST"?transferInput.parse(req.body):null;
    const query=z.object({storeId:z.coerce.number().int().positive().optional(),from:z.string().optional(),to:z.string().optional()}).parse(req.query);
    const result=await transaction(async db=>{
      const {rows:[locked]}=await db.query("SELECT metadata FROM sundus_live_state WHERE id=1 FOR UPDATE");
      if(!locked)fail(503,"Workspace migration is required.");
      const actor=(await account(db,req))!;managerAccess(actor);
      if(!actor.legacy_user_id)fail(403,"Configured accounts only.");
      if(actor.role!=="owner"&&(!actor.store_id||(query.storeId!==undefined&&query.storeId!==Number(actor.store_id))))fail(403,"Only your assigned branch is accessible.");
      if(body){
        const fingerprint=tokenHash(JSON.stringify(body));
        const previous=(await db.query("SELECT actor,fingerprint FROM sundus_live_requests WHERE request_id=$1",[body.requestId])).rows[0];
        if(previous){
          if(previous.actor!==actor.id||previous.fingerprint!==fingerprint)fail(409,"Request identifier already used for a different operation.");
          const {rows:[event]}=await db.query("SELECT payload->>'requestId' AS request_id,transfer_id FROM sundus_transfer_events WHERE payload->>'requestId'=$1",[body.requestId]);
          if(!event)fail(409,"Committed request belongs to another workflow.");
          return {transferId:event.transfer_id};
        }
      }
      let loaded=await hydrate(db,locked.metadata as Metadata);
      const now=Date.now(),fresh=reconcile(loaded.state,now);
      if(JSON.stringify(fresh)!==JSON.stringify(loaded.state)){await mirror(db,loaded,fresh,actor,now);loaded=await hydrate(db,loaded.meta);}
      if(!body){
        const storeId=actor.role==="owner"?(query.storeId??loaded.storeIds[0]):Number(actor.store_id);
        return {data:await managerReport(db,loaded,actor,storeId,reportRange(query.from,query.to,now))};
      }
      const transferId=await transferCommand(db,actor,loaded,body,now);
      await db.query("INSERT INTO sundus_live_requests(request_id,actor,fingerprint) VALUES($1,$2,$3)",[body.requestId,actor.id,tokenHash(JSON.stringify(body))]);
      // Bind idempotent requests to their committed transfer without storing credentials or duplicating events.
      await db.query(`UPDATE sundus_transfer_events SET payload=payload||jsonb_build_object('requestId',$2::text)
        WHERE id=(SELECT max(id) FROM sundus_transfer_events WHERE transfer_id=$1)`,[transferId,body.requestId]);
      await db.query("UPDATE sundus_live_state SET revision=revision+1 WHERE id=1");
      return {transferId};
    });
    res.json(result);
  }catch(error){
    if(error instanceof AuthError){res.status(error.status).json({error:error.message});return;}
    if(error instanceof z.ZodError){res.status(400).json({error:"Check dates, references and positive whole-number quantities."});return;}
    res.status(500).json({error:"Unable to complete this operation. Retry with the same request reference if the outcome is uncertain."});
  }
});
export default router;
