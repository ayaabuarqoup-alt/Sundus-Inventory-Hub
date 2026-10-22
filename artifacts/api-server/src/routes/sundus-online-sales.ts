import { Router } from "express";
import { z } from "zod";
import { account, transaction, AuthError, fail } from "../lib/sundus-auth";
import { hydrate, type Metadata } from "../lib/live-workspace";
import { onlineSalesReport } from "../lib/online-sales";

const router=Router();
router.get("/online-sales",async(req,res)=>{
  try{
    const query=z.object({from:z.string().optional(),to:z.string().optional()}).strict().parse(req.query);
    const result=await transaction(async db=>{
      const {rows:[locked]}=await db.query("SELECT metadata FROM sundus_live_state WHERE id=1 FOR UPDATE");
      const actor=(await account(db,req))!;
      if(!["owner","online_lead"].includes(actor.role))fail(403,"Online lead access required.");
      if(!locked)fail(503,"Workspace unavailable.");
      const loaded=await hydrate(db,locked.metadata as Metadata);
      return onlineSalesReport(loaded,actor,query.from,query.to);
    });
    res.json({data:result});
  }catch(error){
    if(error instanceof AuthError){res.status(error.status).json({error:error.message});return;}
    if(error instanceof z.ZodError){res.status(400).json({error:"Invalid report filters."});return;}
    res.status(500).json({error:"Online sales could not be loaded."});
  }
});
export default router;
