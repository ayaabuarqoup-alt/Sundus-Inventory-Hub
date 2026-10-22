import { useState } from "react";
import type { BranchTransfer, ManagerDashboard, TransferAction, TransferCommand } from "@workspace/sundus-domain/managerTypes";
import { actionAllowed, actionLabel, remaining, statusLabel } from "./managerConsoleTools";
import { ManagerTransferForm } from "./ManagerTransferForm";
import { ManagerDialog } from "./ManagerDialog";
import { useManagerText } from "./managerCopy";

const actions:TransferAction[]=["approve","reject","dispatch","receive","returnDispatch","returnReceive","cancel"];
export function ManagerTransfers({data,disabled,initialFilter="",feedback,submit}:{data:ManagerDashboard;disabled:boolean;initialFilter?:string;feedback?:string;submit:(body:TransferCommand)=>Promise<boolean>}){
  const tr=useManagerText();
  const [filter,setFilter]=useState(initialFilter),[type,setType]=useState(""),[search,setSearch]=useState(""),[page,setPage]=useState(0);
  const [review,setReview]=useState<{transfer:BranchTransfer;action:TransferAction}|null>(null),[quantities,setQuantities]=useState<Record<number,string>>({}),[reason,setReason]=useState("");
  const rows=data.transfers.filter(t=>(!type||t.type===type)&&(!filter||(filter==="overdue"?t.overdue:filter==="outstanding"?t.type==="loan"&&t.lines.some(l=>l.received>l.returned):filter==="transit"?t.lines.some(l=>l.dispatched>l.received||l.returnDispatched>l.returned):t.status===filter))&&`${t.id} ${t.sourceName} ${t.destinationName} ${t.reason}`.toLowerCase().includes(search.toLowerCase()));
  const pages=Math.max(1,Math.ceil(rows.length/10)),current=Math.min(page,pages-1);
  const movement=!!review&&["dispatch","receive","returnDispatch","returnReceive"].includes(review.action);
  const selected=review?.transfer.lines.map(l=>({productId:l.productId,quantity:Number(quantities[l.productId]||0)})).filter(l=>l.quantity>0)??[];
  const latest=review?data.transfers.find(t=>t.id===review.transfer.id):undefined;
  const stale=!!review&&latest?.version!==review.transfer.version;
  const valid=!!review&&!stale&&actionAllowed(review.transfer,review.action,data.actorStoreId,data.canApprove)&&(!movement||(selected.length>0&&review.transfer.lines.every(l=>{const q=Number(quantities[l.productId]||0);return Number.isInteger(q)&&q>=0&&q<=remaining(l,review.action);})));
  return <>
    <ManagerTransferForm data={data} disabled={disabled} feedback={feedback} onSubmit={submit}/>
    <section className="mc-panel"><h3>{tr("Branch transfers & stock exchange")}</h3><p className="mc-subtitle">{tr("Requests → Owner approval → source dispatch → actual destination receipt. Loans remain traceable through return receipt.")}</p>
      <div className="mc-filters"><label>{tr("Find transfer")}<input value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}} placeholder={tr("Reference, branch or reason")}/></label>
        <label>{tr("Type")}<select value={type} onChange={e=>{setType(e.target.value);setPage(0);}}><option value="">{tr("All types")}</option><option value="permanent">{tr("Permanent")}</option><option value="loan">{tr("Temporary loan")}</option></select></label>
        <label>{tr("Status")}<select value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}><option value="">{tr("All statuses")}</option>{["PendingApproval","Approved","InTransit","PartiallyReceived","Received","ReturnDue","PartiallyReturned","ReturnInTransit","Returned","Rejected","Cancelled"].map(s=><option key={s} value={s}>{tr(statusLabel(s))}</option>)}<option value="transit">{tr("Stock in transit")}</option><option value="overdue">{tr("Overdue loans")}</option><option value="outstanding">{tr("Outstanding loans")}</option></select></label>
      </div>
      {!data.canApprove&&<p className="mc-alert">{tr("Owner approval only. You can dispatch from your assigned branch and confirm receipts into it. Unavailable actions show the required role.")}</p>}
      {!rows.length&&<div className="mc-empty"><strong>{tr("No matching transfers.")}</strong><p>{tr("Create a request above, or clear the filters to review branch history.")}</p></div>}
      {rows.slice(current*10,current*10+10).map(t=><details className="mc-transfer" key={t.id}>
        <summary>{t.sourceName} → {t.destinationName} <span className={`mc-pill ${t.overdue?"warn":""}`}>{tr(statusLabel(t.status))}</span><small><bdi>{t.id}</bdi> · {tr(t.type==="loan"?"Temporary loan":"Permanent transfer")}{t.returnDate?` · ${tr("Return")} ${t.returnDate}`:""}{t.overdue?` · ${tr("Overdue")}`:""}</small></summary>
        <p>{t.reason}</p><div className="mc-scroll"><table><thead><tr>{["Product","Requested","Dispatched","Received","Return dispatched","Returned"].map(label=><th key={label}>{tr(label)}</th>)}</tr></thead><tbody>{t.lines.map(l=><tr key={l.productId}><td>{l.name}<small>{l.sku}</small></td><td>{l.quantity}</td><td>{l.dispatched}</td><td>{l.received}</td><td>{l.returnDispatched}</td><td>{l.returned}</td></tr>)}</tbody></table></div>
        <div className="mc-actions">{actions.filter(a=>t.type==="loan"||!a.startsWith("return")).map(a=><button key={a} disabled={disabled||!actionAllowed(t,a,data.actorStoreId,data.canApprove)} title={tr(actionAllowed(t,a,data.actorStoreId,data.canApprove)?"Review before committing":a==="approve"||a==="reject"?"Owner only · pending requests":a==="dispatch"||a==="returnReceive"?"Source branch only · requires remaining units and approved state":a==="receive"||a==="returnDispatch"?"Destination branch only · requires remaining units and approved state":"Only before dispatch, pending or approved")} onClick={()=>{setReview({transfer:t,action:a});setQuantities({});setReason("");}}>{tr(actionLabel[a])}</button>)}</div>
        <details><summary>Audit trail · {t.events.length} events</summary><ol className="mc-timeline">{t.events.map((e,i)=><li key={`${e.at}-${i}`}><strong>{statusLabel(e.action)} · {e.actor}</strong><small>{new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:data.timezone}).format(new Date(e.at))} · {data.timezone}</small>{e.note&&<p>{e.note}</p>}{e.lines.map((l,j)=><p key={`${l.productId}-${j}`}>{t.lines.find(x=>x.productId===l.productId)?.name??`Product ${l.productId}`} · {l.quantity} units</p>)}</li>)}</ol></details>
      </details>)}
      <div className="mc-pagination"><span>{rows.length} · {current+1} / {pages}</span><div className="mc-actions"><button disabled={current===0} onClick={()=>setPage(current-1)}>{tr("Previous")}</button><button disabled={current>=pages-1} onClick={()=>setPage(current+1)}>{tr("Next")}</button></div></div>
    </section>
    {review&&<ManagerDialog title={tr(actionLabel[review.action])} onClose={()=>setReview(null)}>
      <h3>{tr(actionLabel[review.action])}</h3><p>{review.transfer.sourceName} → {review.transfer.destinationName}</p><small><bdi>{review.transfer.id}</bdi> · {tr("Server revision")} {review.transfer.version}</small>
      {movement?<><p className="mc-alert">{tr(review.action==="receive"||review.action==="returnReceive"?"Enter only units physically checked and actually received. Leave all other quantities at zero.":"Confirm only units physically leaving the branch. This records a stock movement.")}</p>
        {review.transfer.lines.filter(l=>remaining(l,review.action)>0).map(l=><label key={l.productId}>{l.name} · up to {remaining(l,review.action)} units<input type="number" min={0} step={1} max={remaining(l,review.action)} value={quantities[l.productId]??""} placeholder="0" onChange={e=>setQuantities({...quantities,[l.productId]:e.target.value})}/></label>)}
        <p><strong>{selected.reduce((n,l)=>n+l.quantity,0)} actual units</strong> · {review.action.startsWith("return")?`${review.transfer.destinationName} → ${review.transfer.sourceName}`:`${review.transfer.sourceName} → ${review.transfer.destinationName}`}</p>
      </>:<><ul>{review.transfer.lines.map(l=><li key={l.productId}>{l.name} · {l.quantity} {tr("Requested units")}</li>)}</ul><p className="mc-alert">{tr(review.action==="approve"?"Approval reserves source stock without changing physical stock.":review.action==="cancel"?"Cancel this transfer and release any approval reservation. No units have been dispatched.":"Reject this request. No physical stock will change.")}</p></>}
      <label>{tr("Explanation (optional)")}<textarea value={reason} onChange={e=>setReason(e.target.value)}/></label>
      {feedback&&<p className="mc-alert" role="alert">{feedback}</p>}
      {stale&&<p className="mc-alert" role="alert">The server revision changed. Your entered quantities are retained. Recheck the current quantities before confirming.{latest&&<button onClick={()=>setReview({...review,transfer:latest})}>Review latest server state</button>}</p>}
      <div className="mc-actions"><button onClick={()=>setReview(null)}>{tr("Back")}</button><button className="primary" disabled={disabled||!valid} onClick={async()=>{if(!valid)return;const ok=await submit({requestId:crypto.randomUUID(),action:review.action,transferId:review.transfer.id,version:review.transfer.version,reason,...(movement?{lines:selected}:{})});if(ok)setReview(null);}}>{tr(disabled?"Actions temporarily blocked":actionLabel[review.action])}</button></div>
    </ManagerDialog>}
  </>;
}
