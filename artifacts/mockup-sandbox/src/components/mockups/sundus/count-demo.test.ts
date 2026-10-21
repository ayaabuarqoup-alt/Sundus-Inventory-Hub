import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCountDemo,COUNT_DEBOUNCE_MS} from './count-demo.ts';

function memoryStorage(){
  const data=new Map<string,string>();
  return {data,getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value)}};
}

test('rapid functional changes preserve every tap and clamp quantities',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const demo=createCountDemo('open',memoryStorage());
  for(let i=0;i<41;i++)demo.change(0,v=>v+1);
  assert.equal(demo.getSnapshot().values[0],49);
  assert.deepEqual(demo.getSnapshot().touched,[0]);
  demo.change(0,()=>-9);
  assert.equal(demo.getSnapshot().values[0],0);
  demo.change(0,()=>1001);
  assert.equal(demo.getSnapshot().values[0],999);
  demo.dispose();
});

test('debounce is per item and stores the latest value',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const storage=memoryStorage(),demo=createCountDemo('open',storage);
  demo.change(0,v=>v+1);
  t.mock.timers.tick(400);
  demo.change(1,v=>v+1);
  demo.change(1,v=>v+1);
  t.mock.timers.tick(COUNT_DEBOUNCE_MS-400);
  assert.equal(demo.getSnapshot().saved[0],'saved');
  assert.equal(demo.getSnapshot().saved[1],'saving');
  t.mock.timers.tick(400);
  assert.equal(demo.getSnapshot().saved[1],'saved');
  assert.equal(JSON.parse(storage.getItem('sundus-count-demo:v1:ramallah:open:1')!).value,5);
  demo.dispose();
});

test('another tap resets only that item’s debounce',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const demo=createCountDemo('open',memoryStorage());
  demo.change(0,v=>v+1);
  t.mock.timers.tick(600);
  demo.change(0,v=>v+1);
  t.mock.timers.tick(100);
  assert.equal(demo.getSnapshot().saved[0],'saving');
  t.mock.timers.tick(COUNT_DEBOUNCE_MS);
  assert.equal(demo.getSnapshot().saved[0],'saved');
  assert.equal(demo.getSnapshot().values[0],10);
  demo.dispose();
});

test('draft survives navigation before debounce; dispose cancels timers',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const storage=memoryStorage(),demo=createCountDemo('open',storage);
  demo.change(2,()=>76);
  demo.dispose();
  t.mock.timers.tick(1000);
  assert.equal(JSON.parse(storage.getItem('sundus-count-demo:v1:ramallah:open:2')!).status,'saving');
  const restored=createCountDemo('open',storage);
  assert.equal(restored.getSnapshot().values[2],76);
  assert.ok(restored.getSnapshot().touched.includes(2));
  restored.setOffline(false);
  t.mock.timers.tick(COUNT_DEBOUNCE_MS);
  assert.equal(restored.getSnapshot().saved[2],'saved');
  restored.dispose();
});

test('offline edits are locally queued and never marked server-synced',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const storage=memoryStorage(),demo=createCountDemo('open',storage);
  demo.setOffline(true);
  demo.change(3,()=>92);
  t.mock.timers.tick(10000);
  assert.equal(demo.getSnapshot().saved[3],'queued');
  const restored=createCountDemo('open',storage);
  restored.setOffline(true);
  assert.equal(restored.getSnapshot().values[3],92);
  assert.equal(restored.getSnapshot().saved[3],'queued');
  restored.setOffline(false);
  t.mock.timers.tick(COUNT_DEBOUNCE_MS);
  assert.equal(restored.getSnapshot().saved[3],'saved');
  demo.dispose();restored.dispose();
});

test('going offline during debounce cancels save and preserves the draft',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const demo=createCountDemo('open',memoryStorage());
  demo.change(0,()=>43);
  demo.setOffline(true);
  t.mock.timers.tick(COUNT_DEBOUNCE_MS);
  assert.equal(demo.getSnapshot().saved[0],'queued');
  assert.equal(demo.getSnapshot().values[0],43);
  demo.dispose();
});

test('storage errors keep the latest value visible and allow retry',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const storage=memoryStorage();
  let blocked=true;
  const demo=createCountDemo('open',{getItem:storage.getItem,setItem:(key,value)=>{
    if(blocked)throw new Error('Storage blocked');
    storage.setItem(key,value);
  }});
  demo.change(5,()=>61);
  assert.equal(demo.getSnapshot().values[5],61);
  assert.equal(demo.getSnapshot().saved[5],'error');
  blocked=false;demo.retry(5);
  t.mock.timers.tick(COUNT_DEBOUNCE_MS);
  assert.equal(demo.getSnapshot().saved[5],'saved');
  demo.dispose();
});

test('a failed final write does not falsely report saved',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const storage=memoryStorage();
  let blocked=false;
  const demo=createCountDemo('open',{getItem:storage.getItem,setItem:(key,value)=>{
    if(blocked)throw new Error('Quota exceeded');
    storage.setItem(key,value);
  }});
  demo.change(7,()=>31);
  blocked=true;
  t.mock.timers.tick(COUNT_DEBOUNCE_MS);
  assert.equal(demo.getSnapshot().saved[7],'error');
  assert.equal(demo.getSnapshot().values[7],31);
  demo.dispose();
});

test('opening and closing counts do not overwrite one another',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const storage=memoryStorage(),opening=createCountDemo('open',storage),closing=createCountDemo('close',storage);
  opening.change(0,()=>21);closing.change(0,()=>37);
  assert.equal(createCountDemo('open',storage).getSnapshot().values[0],21);
  assert.equal(createCountDemo('close',storage).getSnapshot().values[0],37);
  opening.dispose();closing.dispose();
});

test('invalid stored values are rejected with an honest error',()=>{
  const storage=memoryStorage();
  storage.setItem('sundus-count-demo:v1:ramallah:open:0',JSON.stringify({value:-1,status:'saved'}));
  storage.setItem('sundus-count-demo:v1:ramallah:open:1','not JSON');
  const demo=createCountDemo('open',storage);
  assert.equal(demo.getSnapshot().values[0],8);
  assert.equal(demo.getSnapshot().saved[0],'error');
  assert.equal(demo.getSnapshot().saved[1],'error');
  demo.dispose();
});

test('subscriptions clean up and snapshot references stay stable between edits',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const demo=createCountDemo('open',memoryStorage());
  const before=demo.getSnapshot();
  assert.equal(before,demo.getSnapshot());
  let calls=0;
  const unsubscribe=demo.subscribe(()=>calls++);
  demo.change(0,v=>v+1);
  assert.notEqual(before,demo.getSnapshot());
  assert.ok(calls>0);
  unsubscribe();
  const after=calls;
  demo.change(0,v=>v+1);
  assert.equal(calls,after);
  demo.dispose();
});
