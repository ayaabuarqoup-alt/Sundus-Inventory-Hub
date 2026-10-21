// Session-only demo storage. Deliberately has no API client or network calls.
export type SaveStatus='sample'|'saving'|'saved'|'queued'|'error';
type Snapshot={values:number[];touched:number[];saved:SaveStatus[]};
type StoragePort=Pick<Storage,'getItem'|'setItem'>;
const initialValues=[8,3,12,18,4,7,9,5,11,14,6,8,10,7,13];
export const COUNT_DEBOUNCE_MS=650;

export function createCountDemo(shift:string,storage:StoragePort={
  getItem:key=>sessionStorage.getItem(key),
  setItem:(key,value)=>sessionStorage.setItem(key,value),
}){
  const key=(i:number)=>`sundus-count-demo:v1:ramallah:${shift}:${i}`;
  let snapshot:Snapshot={values:[...initialValues],touched:[],saved:initialValues.map(()=>'sample')};
  const listeners=new Set<()=>void>();
  const timers=new Map<number,ReturnType<typeof setTimeout>>();
  let offline=false;
  const update=(fn:(current:Snapshot)=>Snapshot)=>{
    snapshot=fn(snapshot);
    listeners.forEach(listener=>listener());
  };
  initialValues.forEach((_,i)=>{
    try{
      const raw=storage.getItem(key(i));
      if(!raw)return;
      const record=JSON.parse(raw);
      if(!Number.isInteger(record.value)||record.value<0||record.value>999||!['saving','saved','queued'].includes(record.status))throw new Error('Invalid local count');
      snapshot.values[i]=record.value;
      snapshot.saved[i]=record.status;
      snapshot.touched.push(i);
    }catch{snapshot.saved[i]='error'}
  });
  const mark=(i:number,status:SaveStatus)=>update(current=>({...current,saved:current.saved.map((s,j)=>j===i?status:s)}));
  const write=(i:number,status:'saving'|'saved'|'queued')=>{
    try{
      storage.setItem(key(i),JSON.stringify({value:snapshot.values[i],status}));
      mark(i,status);
      return true;
    }catch{
      mark(i,'error');
      return false;
    }
  };
  const cancel=(i:number)=>{clearTimeout(timers.get(i));timers.delete(i)};
  const save=(i:number)=>{
    cancel(i);
    // Keep the latest draft synchronously BEFORE debounce/navigation.
    if(!write(i,offline?'queued':'saving')||offline)return;
    timers.set(i,setTimeout(()=>{
      timers.delete(i);
      write(i,offline?'queued':'saved');
    },COUNT_DEBOUNCE_MS));
  };
  return {
    getSnapshot:()=>snapshot,
    subscribe:(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener)}},
    change:(i:number,fn:(value:number)=>number)=>{
      if(!Number.isInteger(i)||i<0||i>=initialValues.length)return;
      // Functional updates always read the latest value, including rapid taps.
      update(current=>{
        const next=fn(current.values[i]);
        const value=Number.isFinite(next)?Math.max(0,Math.min(999,Math.round(next))):current.values[i];
        return {...current,values:current.values.map((v,j)=>j===i?value:v),touched:[...new Set([...current.touched,i])]};
      });
      save(i);
    },
    retry:save,
    setOffline:(next:boolean)=>{
      offline=next;
      snapshot.saved.forEach((status,i)=>{
        if(status==='saving'||(status==='queued'&&!offline))save(i);
      });
    },
    // Pending drafts are already in session storage; never rely on unload IO.
    dispose:()=>{timers.forEach(timer=>clearTimeout(timer));timers.clear()},
  };
}
