import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSundusManagerDashboard, getSundusManagerDashboardQueryKey, useSundusTransferCommand, getSundusWorkspaceQueryKey } from "@workspace/api-client-react";
import type { ManagerDashboard, TransferCommand } from "@workspace/sundus-domain/managerTypes";
import { rangeValid } from "./managerConsoleTools";

export function useManagerConsole(actor:string,owner:boolean,storeId:number|undefined,from:string,to:string,authorized:boolean){
  const params={...(owner?{storeId}:{}),from,to};
  // Owner bootstrap supplies the authorized directory with real database IDs.
  const enabled=authorized&&rangeValid(from,to);
  const query=useSundusManagerDashboard(params,{query:{queryKey:[...getSundusManagerDashboardQueryKey(params),actor],enabled,refetchInterval:5000,retry:false},request:{credentials:"same-origin"}});
  const dashboard=enabled?query.data?.data as unknown as ManagerDashboard|undefined:undefined;
  const data=dashboard&&(owner?(storeId===undefined||dashboard.branch.id===storeId):dashboard.branch.id===dashboard.actorStoreId)?dashboard:undefined;
  const cache=useQueryClient();
  const mutation=useSundusTransferCommand({request:{credentials:"same-origin",headers:{"X-Sundus-Request":"1"}},mutation:{retry:false}});
  const key=`sundus-transfer-pending:${actor}`;
  const [recovery]=useState(()=>{try{return {body:JSON.parse(sessionStorage.getItem(key)||"null") as TransferCommand|null,error:""};}catch{return {body:null,error:"Browser recovery storage is unavailable. Transfers are disabled until storage access is restored. No request has been sent."};}});
  const [pending,setPending]=useState<TransferCommand|null>(recovery.body);
  const [storageError,setStorageError]=useState(recovery.error);
  const [message,setMessage]=useState(""),[error,setError]=useState("");
  const busy=useRef(false);
  const clearPending=()=>{setPending(null);try{sessionStorage.removeItem(key);}catch{setStorageError("Browser recovery storage could not be cleared. Transfers are disabled until storage access is restored.");}};
  const checkStorage=()=>{
    try{
      const saved=sessionStorage.getItem(key);
      sessionStorage.setItem(`${key}:probe`,"1");sessionStorage.removeItem(`${key}:probe`);
      setPending(saved?JSON.parse(saved):null);setStorageError("");return true;
    }catch{setStorageError("Browser recovery storage is unavailable. Transfers are disabled until storage access is restored. No request has been sent.");return false;}
  };
  const submit=async(body:TransferCommand)=>{
    if(busy.current)return false;
    if(storageError){setError("Restore browser recovery storage before submitting a transfer.");return false;}
    if(pending&&pending.requestId!==body.requestId){setError("Resolve the unconfirmed request first.");return false;}
    busy.current=true;setError("");setMessage("");
    try{
      try{sessionStorage.setItem(key,JSON.stringify(body));}
      catch{setStorageError("Browser recovery storage is unavailable. Transfers are disabled until storage access is restored. No request has been sent.");return false;}
      setPending(body);
      const result=await mutation.mutateAsync({data:body});
      if(!result.transferId)throw new Error("The server did not confirm this request.");
      clearPending();
      await Promise.all([enabled?query.refetch():Promise.resolve(),cache.invalidateQueries({queryKey:getSundusWorkspaceQueryKey()})]);
      setMessage(`Transfer ${result.transferId} confirmed by the server.`);
      return true;
    }catch(err){
      const e=err as {status?:number;data?:{error?:string};message?:string};
      if(e.status&&e.status>=400&&e.status<500){
        clearPending();
        setError(e.status===409?"The transfer changed. Review the refreshed server state before submitting a new action.":e.data?.error||"Request rejected. Check your permissions and inputs.");
        if(e.status===409)await query.refetch();
      }else setError("Confirmation unavailable. Do not repeat this movement with a new request. Retry the exact saved request below.");
      return false;
    }finally{busy.current=false;}
  };
  return {data,query,pending,submit,error,message,storageError,checkStorage,busy:mutation.isPending,enabled};
}
