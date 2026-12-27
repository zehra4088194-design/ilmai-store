export type ImportJob = {
  id:number; name:string; search:string; page:number;
  margin:number; delivery:number; bulky:boolean;
};
export type ImportResult = {id:string;existing?:boolean};
export type ImportRow = ImportJob & (
  {state:"queued"|"importing"} |
  {state:"failed";error:string} |
  {state:"complete";result:ImportResult}
);

// One worker per open catalog. Capture settings at selection, including page and
// query, so searches and price edits cannot change a waiting import.
export function importQueue(send:(job:ImportJob)=>Promise<ImportResult>,notify:(rows:ImportRow[])=>void){
  const rows=new Map<number,ImportRow>();
  const waiting:ImportJob[]=[];
  let running=false;
  function update(row:ImportRow){
    rows.set(row.id,row);
    notify([...rows.values()]);
  }
  async function drain(){
    if(running)return;
    running=true;
    try{
      while(waiting.length){
        const job=waiting.shift()!;
        update({...job,state:"importing"});
        try{
          const result=await send(job);
          update({...job,state:"complete",result});
        }catch(e){
          update({...job,state:"failed",error:e instanceof Error?e.message:"Check your connection."});
        }
      }
    }finally{running=false;}
  }
  function add(jobs:ImportJob[]){
    for(const job of jobs){
      const prior=rows.get(job.id);
      if(prior && prior.state!=="failed")continue;
      const copy={...job};
      waiting.push(copy);
      update({...copy,state:"queued"});
    }
    return drain();
  }
  function remove(id:number){
    const index=waiting.findIndex(j=>j.id===id);
    if(index===-1)return;
    waiting.splice(index,1);
    rows.delete(id);
    notify([...rows.values()]);
  }
  return {add,remove};
}
