import { BlobReader, ZipReader } from "@zip.js/zip.js";
import { inspectJobs, requestSample, type Job } from "./attachments.ts";

self.onmessage=async ({data}:{data:{blob:Blob;jobs:Job[];concurrency:number}})=>{
  const reader=new ZipReader(new BlobReader(data.blob),{useWebWorkers:false});
  try {
    const entries=(await reader.getEntries()).filter(e=>!e.directory);
    let count=0;
    await inspectJobs(entries,data.jobs,()=>{
      if (++count%16===0) postMessage({count});
    },requestSample,data.concurrency);
    postMessage({jobs:data.jobs});
  } catch { postMessage({error:true}); }
  finally { await reader.close(); }
};
