import test from "node:test";
import assert from "node:assert/strict";
import {importQueue,type ImportRow,type ImportJob} from "./hhc-queue";

const job=(id:number):ImportJob=>({id,name:"Item "+id,page:1,search:"pen",margin:200,delivery:100,bulky:false});

test("100 selections across pages run sequentially, deduplicate and keep original prices",async()=>{
  let active=0;
  let peak=0;
  const calls:ImportJob[]=[];
  const queue=importQueue(async item=>{
    calls.push(item);
    peak=Math.max(peak,++active);
    await Promise.resolve();
    active--;
    return {id:String(item.id)};
  },()=>{});
  const tasks=Array.from({length:100},(_,i)=>({...job(i+1),page:1+Math.floor(i/20)}));
  const finished=queue.add(tasks.slice(0,20));
  void queue.add(tasks);
  tasks[99]!.margin=900;
  await finished;
  await queue.add([job(1)]);
  assert.equal(peak,1);
  assert.equal(calls.length,100);
  assert.equal(calls[99]?.margin,200);
  assert.equal(calls[99]?.page,5);
});
test("failed imports leave other jobs running, removal and explicit retry are scoped",async()=>{
  let rows:ImportRow[]=[];
  const calls:number[]=[];
  const queue=importQueue(async item=>{
    calls.push(item.id);
    if(item.id===1&&calls.length===1)throw Error("temporarily unavailable");
    return {id:String(item.id)};
  },r=>{rows=r;});
  const pending=queue.add([job(1),job(2),job(3)]);
  queue.remove(2);
  await pending;
  assert.deepEqual(calls,[1,3]);
  assert.deepEqual(rows.map(r=>r.state),["failed","complete"]);
  await queue.add([job(1)]);
  assert.deepEqual(calls,[1,3,1]);
  assert.ok(rows.every(r=>r.state==="complete"));
});
