import { Router } from "express";
import { z } from "zod";
import { tokenHash } from "@workspace/db";
import { reconcile,transition } from "@workspace/sundus-domain/workflow";
import { transaction,account,fail,AuthError } from "../lib/sundus-auth";
import { hydrate,mirror } from "../lib/live-workspace";
import { preparationOrders,portionLines,portionKey,preparationBasis,approvalMissing,shortage,type Progress } from "../lib/preparation";

const router=Router();
const commandSchema=z.object({
  requestId:z.string().uuid(),orderId:z.string().min(1).max(100),storeId:z.number().int().positive(),
  version:z.string().min(1).max(200),action:z.enum(["start","save","ready","handover"]),
  lines:z.array(z.object({id:z.string().min(1).max(100),status:z.enum(["Pending","Preparing","Prepared","Needs attention"]),
    note:z.string().trim().max(2000)}).strict()).min(1).max(200).optional(),
}).strict().refine(c=>c.action==="save"?!!c.lines:!c.lines);
class Conflict extends AuthError {
  constructor(message:string,public order:unknown){super(409,message);}
}
router.all("/",async(req,res)=>{
  if(!["GET","POST"].includes(req.method)){res.sendStatus(405);return;}
  try{
    const body=req.method==="POST"?commandSchema.parse(req.body):null;
    const filter=z.coerce.number().int().positive().optional().parse(req.query.storeId);
    const response=await transaction(async db=>{
      const {rows:[locked]}=await db.query("SELECT metadata FROM sundus_live_state WHERE id=1 FOR UPDATE");
      if(!locked)fail(503,"Workspace migration is required.");
      const actor=(await account(db,req))!;
      if(!["owner","store_staff","store_manager"].includes(actor.role))fail(403,"BRANCH_PREPARATION_ONLY");
      const requested=body?.storeId??filter;
      if(actor.role!=="owner"&&(!actor.store_id||(requested!==undefined&&requested!==Number(actor.store_id))))fail(403,"ASSIGNED_BRANCH_ONLY");
      const storeId=actor.role==="owner"?requested:Number(actor.store_id);
      const loaded=await hydrate(db,locked.metadata);
      if(storeId!==undefined&&!loaded.storeIds.includes(storeId))fail(404,"BRANCH_NOT_FOUND");
      const now=Date.now();
      let next=reconcile(loaded.state,now);
      const orders=await preparationOrders(db,loaded,next,storeId);
      if(!body){
        if(JSON.stringify(next)!==JSON.stringify(loaded.state))await mirror(db,loaded,next,actor,now);
        return {orders,timezone:"Asia/Hebron"};
      }
      const current=orders.find(o=>o.id===body.orderId&&o.storeId===body.storeId);
      if(!current)fail(404,"ORDER_NOT_FOUND");
      const fingerprint=tokenHash(`preparation:${JSON.stringify({...body,requestId:undefined})}`);
      const previous=(await db.query("SELECT actor,fingerprint FROM sundus_live_requests WHERE request_id=$1",[body.requestId])).rows[0];
      if(previous){
        if(previous.actor!==actor.id||previous.fingerprint!==fingerprint)fail(409,"IDEMPOTENCY_CONFLICT");
        return {order:current,replayed:true};
      }
      if(current.version!==body.version)throw new Conflict("STALE_PREPARATION",current);
      if(current.terminal)throw new Conflict("ORDER_CLOSED",current);
      const storeIndex=loaded.storeIds.indexOf(body.storeId),key=portionKey(body.orderId,body.storeId);
      let lines=portionLines(next,body.orderId,storeIndex);
      if(lines.some(r=>r.status==="Reserved"))throw new Conflict("AWAITING_CONFIRMATION",current);
      if(approvalMissing(next,lines))throw new Conflict("APPROVAL_REQUIRED",current);
      const old=loaded.meta.preparation?.[key];
      const progress:Record<string,Progress>=Object.fromEntries(current.lines.map(l=>[l.id,
        !current.invalidated&&old?.lines[l.id]?{...old.lines[l.id]}:
          {status:l.status as Progress["status"],note:l.note,actor:"",time:0},
      ]));
      const before=structuredClone(progress);
      let ready=false;
      if(body.action==="save"){
        if(lines.some(r=>r.status!=="Preparing"))throw new Conflict("START_FIRST",current);
        if(new Set(body.lines!.map(l=>l.id)).size!==lines.length||body.lines!.length!==lines.length
          ||body.lines!.some(l=>!lines.some(r=>r.id===l.id)))fail(400,"EXACT_LINE_SET_REQUIRED");
        for(const line of body.lines!){
          if(line.status==="Needs attention"&&!line.note.trim())fail(400,"ISSUE_NOTE_REQUIRED");
          if(progress[line.id].status!==line.status||progress[line.id].note!==line.note)
            progress[line.id]={status:line.status,note:line.note,actor:actor.id,time:now};
        }
      }else if(body.action==="start"){
        if(!lines.some(r=>r.status==="Confirmed"))throw new Conflict("ALREADY_STARTED",current);
        for(const line of Object.values(progress))if(!line.actor){line.actor=actor.id;line.time=now;}
        for(const line of lines.filter(r=>r.status==="Confirmed")){
          const changed=transition(next,{kind:"act",id:line.id,actor:actor.id,action:"preparing"},now);
          if(changed.error)throw new Conflict(changed.error,current);
          next=changed.state;
        }
      }else{
        if(shortage(next,lines))throw new Conflict("ALLOCATED_STOCK_SHORTAGE",current);
        if(lines.some(r=>r.status!=="Preparing")||current.invalidated||current.lines.some(l=>l.status!=="Prepared"))throw new Conflict("ALL_LINES_MUST_BE_PREPARED",current);
        if(body.action==="handover"&&(!old?.ready||old.basis!==preparationBasis(next,lines,loaded)))throw new Conflict("READY_CONFIRMATION_REQUIRED",current);
        ready=true;
        if(body.action==="handover"){
          for(const line of lines){
            const changed=transition(next,{kind:"act",id:line.id,actor:actor.id,action:"sent"},now);
            if(changed.error)throw new Conflict(changed.error,current);
            next=changed.state;
          }
        }
      }
      lines=portionLines(next,body.orderId,storeIndex);
      const history={id:body.requestId,action:body.action,actor:actor.id,name:actor.name,time:now,before,after:structuredClone(progress)};
      (loaded.meta.preparation??={})[key]={revision:(old?.revision??0)+1,basis:preparationBasis(next,lines,loaded),ready,lines:progress,history:[...(old?.history??[]),history]};
      const issue=Object.values(progress).some(l=>l.status==="Needs attention");
      next={...next,activities:[...next.activities,{
        id:`prep-${body.requestId}`,ref:lines[0].id,groupId:lines[0].groupId,action:"owner",store:storeIndex,
        user:actor.id,actorRole:actor.role,actorName:[actor.name,actor.name],time:now,
        description:issue?["Preparation issue reported","تم الإبلاغ عن مشكلة تجهيز"]:
          body.action==="ready"?["Branch order marked ready (not handed over)","طلب الفرع جاهز (لم يُسلّم)"]:
          body.action==="handover"?["Branch order handed over","تم تسليم طلب الفرع"]:["Preparation progress saved","تم حفظ تقدم التجهيز"],
        before,after:progress,reason:issue?Object.values(progress).filter(l=>l.status==="Needs attention").map(l=>l.note).join(" · "):undefined,
      }]};
      await db.query("INSERT INTO sundus_live_requests(request_id,actor,fingerprint) VALUES($1,$2,$3)",[body.requestId,actor.id,fingerprint]);
      await mirror(db,loaded,next,actor,now);
      const result=(await preparationOrders(db,loaded,next,storeId)).find(o=>o.id===body.orderId&&o.storeId===body.storeId)!;
      return {order:result,replayed:false};
    });
    res.json(response);
  }catch(error){
    if(error instanceof Conflict){res.status(error.status).json({error:error.message,order:error.order});return;}
    if(error instanceof AuthError){res.status(error.status).json({error:error.message});return;}
    if(error instanceof Error&&error.name==="ZodError"){res.status(400).json({error:"INVALID_PREPARATION_COMMAND"});return;}
    req.log.error("Preparation transaction failed");
    res.status(500).json({error:"PREPARATION_SAVE_FAILED"});
  }
});
export default router;
