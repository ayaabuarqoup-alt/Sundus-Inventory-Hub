import type { PreparationOrder, PreparationCommand } from "@workspace/api-client-react";
export type PrepDraft=NonNullable<PreparationCommand["lines"]>;
export const preparationKey=(o:Pick<PreparationOrder,"id"|"storeId">)=>`${o.storeId}:${o.id}`;
export const draftFromOrder=(o:PreparationOrder):PrepDraft=>o.lines.map(l=>({id:l.id,status:l.status,note:l.note}));
export const draftChanged=(o:PreparationOrder,lines:PrepDraft)=>JSON.stringify(draftFromOrder(o))!==JSON.stringify(lines);
export const issueNoteMissing=(lines:PrepDraft)=>lines.some(l=>l.status==="Needs attention"&&!l.note.trim());
export const phoneHref=(contact:string|null)=>{
  if(!contact||!/^\+?[\d ()-]+$/.test(contact.trim()))return null;
  const normalized=contact.trim().replace(/[ ()-]/g,"");
  return /^\+?\d{7,15}$/.test(normalized)?`tel:${normalized}`:null;
};
export const preparationDay=(value:string)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Hebron",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
export const canFinalize=(o:PreparationOrder)=>!o.terminal&&!o.invalidated&&!o.shortage&&!o.approvalMissing&&o.lines.every(l=>l.status==="Prepared"&&l.orderStatus==="Preparing");
