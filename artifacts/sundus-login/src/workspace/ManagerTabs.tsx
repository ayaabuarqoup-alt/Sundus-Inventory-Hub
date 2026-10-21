import { useId } from "react";
import type { ReactNode } from "react";
export function ManagerTabs({ value, change, label, items }: {value:string;change:(value:string)=>void;label:string;items:[string,string][]}) {
  const id = useId();
  return <div role="tablist" aria-label={label} className="my-4 flex flex-wrap gap-2" onKeyDown={e=>{
    const index = items.findIndex(([key])=>key===value);
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    let next = index;
    if (e.key==="ArrowRight") next=(index+(rtl?-1:1)+items.length)%items.length;
    else if(e.key==="ArrowLeft") next=(index+(rtl?1:-1)+items.length)%items.length;
    else if(e.key==="Home") next=0;
    else if(e.key==="End") next=items.length-1;
    else return;
    e.preventDefault();change(items[next][0]);e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }}>{items.map(([key,text])=><button key={key} id={`${id}-${key}`} role="tab" type="button" aria-selected={value===key} tabIndex={value===key?0:-1} className={`${value===key?"primary":""} motion-safe:transition-opacity motion-safe:duration-150 motion-reduce:transition-none hover:opacity-80`} onClick={()=>change(key)}>{text}</button>)}</div>;
}
export function ManagerPanel({children,label,hidden=false}:{children:ReactNode;label:string;hidden?:boolean}) {
  return <section role="tabpanel" aria-label={label} hidden={hidden} tabIndex={0} className="min-w-0">{children}</section>;
}
