import { Uint8ArrayWriter, type FileEntry } from "@zip.js/zip.js";
import { inspectFile } from "./insights/media.ts";
import type { Item } from "./model.ts";

export type Job = {index:number; ext:string; row:Item};
export type SampleRequest = {index:number; file:Item; blob?:Blob};
export type SampleHandler = (request:SampleRequest)=>Promise<void>;

export function poolSize(cores:number, count:number) {
  return Math.min(Math.max(1,Math.floor(cores/2)),4,Math.ceil(count/32));
}

export async function inspectJobs(entries:FileEntry[], jobs:Job[], done:()=>void,
  sample?:SampleHandler, concurrency=2) {
  // Keep video decoding busy while photos and documents run independently.
  const playable = jobs.filter(j=>j.row.type==="영상" || j.row.type==="음성");
  const others = jobs.filter(j=>j.row.type!=="영상" && j.row.type!=="음성");
  async function inspect({index,ext,row}:Job) {
    const entry=entries[index];
    let bytes:Uint8Array<ArrayBuffer>|undefined;
    try {
      if (entry.encrypted) row.status="암호화됨";
      else {
        bytes=await entry.getData(new Uint8ArrayWriter(), {checkSignature:true});
        const {info,type}=await inspectFile(bytes,ext,row.type);
        row.type=type;
        row.detail=info;
        row.status=info.note ? "일부 분석" : "첨부 분석";
      }
    } catch { row.status="읽기 오류"; }
    if (sample && (row.type==="영상" || row.type==="음성")) {
      const blob=bytes && new Blob([bytes]);
      bytes=undefined;
      await sample({index,file:row,blob});
    }
    done();
  }
  async function process(list:Job[], limit:number) {
    let cursor=0;
    async function next() {
      while (cursor<list.length) await inspect(list[cursor++]);
    }
    await Promise.all(Array.from({length:limit},next));
  }
  await Promise.all([process(playable,1),process(others,concurrency)]);
}

// One outstanding video per lane. The page acknowledges only after decoding.
export function requestSample(request:SampleRequest) {
  return new Promise<void>(resolve=>{
    const {port1,port2}=new MessageChannel();
    port1.onmessage=()=>{port1.close();resolve();};
    self.postMessage({sample:request}, {transfer:[port2]});
  });
}
