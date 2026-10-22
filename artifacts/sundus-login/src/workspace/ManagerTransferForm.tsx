import { useState } from "react";
import type { ManagerDashboard, TransferCommand } from "@workspace/sundus-domain/managerTypes";
import { hebronDay } from "./managerConsoleTools";
import { ManagerDialog } from "./ManagerDialog";
import { useManagerText } from "./managerCopy";

export function ManagerTransferForm({data,disabled,feedback,onSubmit}:{data:ManagerDashboard;disabled:boolean;feedback?:string;onSubmit:(body:TransferCommand)=>Promise<boolean>}){
  const tr=useManagerText();
  const own=data.actorStoreId??data.branch.id;
  const [source,setSource]=useState(own),[dest,setDest]=useState(data.stores.find(s=>s.id!==own)?.id??own),[type,setType]=useState<"loan"|"permanent">("permanent"),[reason,setReason]=useState(""),[date,setDate]=useState(""),[review,setReview]=useState(false);
  const [lines,setLines]=useState([{productId:0,quantity:""}]);
  const valid=source!==dest&&(data.canApprove||source===own||dest===own)&&reason.trim()&&lines.length<=50&&new Set(lines.map(l=>l.productId)).size===lines.length&&lines.every(l=>data.products.some(p=>p.id===l.productId&&p.active)&&Number.isInteger(Number(l.quantity))&&Number(l.quantity)>0&&Number(l.quantity)<=10000)&&(type!=="loan"||(date>=hebronDay()&&/^\d{4}-\d{2}-\d{2}$/.test(date)));
  const branch=(id:number)=>data.stores.find(s=>s.id===id)?.name??String(id);
  return <details className="mc-panel"><summary>{tr("New transfer or loan request")}</summary>
    <p className="mc-subtitle">{tr("Requests do not hold stock. Only the Owner can approve and reserve quantities. Other-branch information is limited to availability.")}</p>
    <form onSubmit={e=>{e.preventDefault();if(valid)setReview(true);}}>
      <fieldset disabled={disabled}><div className="mc-filters">
        <label>{tr("Type")}<select value={type} onChange={e=>setType(e.target.value as "loan"|"permanent")}><option value="permanent">{tr("Permanent transfer")}</option><option value="loan">{tr("Temporary loan")}</option></select></label>
        <label>{tr("Source branch")}<select value={source} onChange={e=>{const id=Number(e.target.value);setSource(id);if(!data.canApprove&&id!==own)setDest(own);else if(id===dest)setDest(data.stores.find(s=>s.id!==id)?.id??id);}}>{data.stores.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>{tr("Destination branch")}<select value={dest} onChange={e=>setDest(Number(e.target.value))}>{data.stores.filter(s=>s.id!==source&&(data.canApprove||source===own||s.id===own)).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      </div>
      {lines.map((line,i)=><div className="mc-filters" key={i}><label>{tr("Product")} {i+1}<select required value={line.productId} onChange={e=>setLines(lines.map((l,j)=>j===i?{...l,productId:Number(e.target.value)}:l))}><option value={0}>{tr("Select a product")}</option>{data.products.filter(p=>p.active).map(p=><option key={p.id} value={p.id}>{p.name} · {p.sku}</option>)}</select><small>{tr("Source available")}: {data.availability.find(a=>a.storeId===source&&a.productId===line.productId)?.available??"—"}</small></label><label>{tr("Requested units")}<input type="number" required min={1} max={10000} step={1} value={line.quantity} onChange={e=>setLines(lines.map((l,j)=>j===i?{...l,quantity:e.target.value}:l))}/></label><button type="button" disabled={lines.length===1} onClick={()=>setLines(lines.filter((_,j)=>j!==i))}>{tr("Remove line")} {i+1}</button></div>)}
      <button type="button" disabled={lines.length>=50} onClick={()=>setLines([...lines,{productId:0,quantity:""}])}>{tr("Add product")}</button>
      <label>{tr("Reason")}<textarea required value={reason} onChange={e=>setReason(e.target.value)}/></label>
      {type==="loan"&&<label>{tr("Expected return date · Asia/Hebron")}<input type="date" min={hebronDay()} required value={date} onChange={e=>setDate(e.target.value)}/></label>}
      <button className="primary" disabled={!valid}>{tr("Review request")}</button>
      {!data.canApprove&&<p className="mc-subtitle">Your assigned branch must be the source or destination. Requests require Owner approval.</p>}
      </fieldset>
    </form>
    {review&&<ManagerDialog title={tr("Review transfer request")} onClose={()=>setReview(false)}>
      <h3>{tr("Request transfer")} · {tr(type==="loan"?"Temporary loan":"Permanent transfer")}</h3><p>{branch(source)} → {branch(dest)}</p><p>{reason}</p>{type==="loan"&&<p>{tr("Expected return date · Asia/Hebron")} {date}</p>}
      <ul>{lines.map(l=><li key={l.productId}>{data.products.find(p=>p.id===l.productId)?.name} · {l.quantity} units</li>)}</ul>
      <p className="mc-alert">{tr("This request does not change physical or reserved stock. Owner approval is required.")}</p>
      {feedback&&<p role="alert" className="mc-alert">{feedback}</p>}
      <div className="mc-actions"><button onClick={()=>setReview(false)}>{tr("Back to edit")}</button><button className="primary" disabled={disabled||!valid} onClick={async()=>{const ok=await onSubmit({requestId:crypto.randomUUID(),action:"create",transferType:type,sourceId:source,destinationId:dest,reason:reason.trim(),...(type==="loan"?{returnDate:date}:{}),lines:lines.map(l=>({productId:l.productId,quantity:Number(l.quantity)}))});if(ok){setReview(false);setReason("");setLines([{productId:0,quantity:""}]);}}}>{tr("Submit for approval")}</button></div>
    </ManagerDialog>}
  </details>;
}
