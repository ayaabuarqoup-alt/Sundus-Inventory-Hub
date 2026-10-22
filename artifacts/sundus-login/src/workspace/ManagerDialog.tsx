import { useEffect, useRef, type ReactNode } from "react";

export function ManagerDialog({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null),closeRef=useRef(onClose);
  closeRef.current=onClose;
  useEffect(()=>{
    const dialog=ref.current,previous=document.activeElement as HTMLElement|null;
    dialog?.showModal();
    return ()=>{dialog?.close();previous?.focus();};
  },[]);
  return <dialog ref={ref} className="mc-dialog" aria-label={title} onCancel={e=>{e.preventDefault();closeRef.current();}}>{children}</dialog>;
}
