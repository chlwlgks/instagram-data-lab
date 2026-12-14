import { inspectJobs, poolSize, requestSample, type Job } from "./attachments.ts";
import type { FileEntry } from "@zip.js/zip.js";

export async function runPool(blob:Blob, entries:FileEntry[], jobs:Job[], done:()=>void) {
  const cores=navigator.hardwareConcurrency || 2;
  const size=poolSize(cores,jobs.length);
  if (size<2 || typeof Worker==="undefined") {
    return inspectJobs(entries,jobs,done,requestSample,cores>2?2:1);
  }
  // Partition each kind separately so adjacent videos don't queue on one decoder.
  const batches=Array.from({length:size},()=>[] as Job[]);
  let media=0, other=0;
  for (const job of jobs) {
    const video=job.row.type==="영상" || job.row.type==="음성";
    batches[(video?media++:other++)%size].push(job);
  }
  await Promise.all(batches.map(async batch=>{
    let completed=0;
    const advance=(n:number)=>{while(completed<n){completed++;done();}};
    let worker:Worker|undefined;
    try {
      worker=new Worker(new URL("./attachmentWorker.ts",import.meta.url),{type:"module"});
      const child=worker;
      const result=await new Promise<Job[]>((resolve,reject)=>{
        child.onerror=event=>{event.preventDefault();reject();};
        child.onmessageerror=()=>reject();
        child.onmessage=({data,ports})=>{
          if (data.sample) self.postMessage(data,{transfer:[...ports]});
          else if (data.jobs) resolve(data.jobs);
          else if (data.error) reject();
          else advance(data.count);
        };
        child.postMessage({blob,jobs:batch,concurrency:cores>=8?2:1});
      });
      for (let i=0;i<batch.length;i++) Object.assign(batch[i].row,result[i].row);
      advance(batch.length);
    } catch {
      // Browsers that block nested workers still get the full report.
      worker?.terminate();
      let count=0;
      await inspectJobs(entries,batch,()=>advance(++count),requestSample,1);
    } finally {worker?.terminate();}
  }));
}
