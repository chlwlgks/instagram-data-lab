import assert from "node:assert/strict";
import test from "node:test";
import { BlobWriter, ZipWriter, TextReader } from "@zip.js/zip.js";
import { analyze } from "../src/archive.ts";
import { inspectJobs, poolSize } from "../src/attachments.ts";
import { indexFields, parseExport, records } from "../src/insights/fields.ts";

test("기기 코어 수와 첨부 수에 따라 동시 작업 수를 제한한다",()=>{
  assert.equal(poolSize(12,0),0);
  assert.equal(poolSize(12,8),1);
  assert.equal(poolSize(2,1000),1);
  assert.equal(poolSize(4,1000),2);
  assert.equal(poolSize(16,1000),4);
});

test("JSON 단일 순회에서 빈 컨테이너, 누락되기 쉬운 값과 긴 ID를 보존한다",()=>{
  const data=parseExport('\uFEFF{"rows":[{"a":false,"b":[],"id":1234567890123456789},{"a":0,"b":{},"id":null},{"a":""}]}');
  const source=indexFields(7,"test.json",data,records(data));
  assert.equal(source.expected,5);
  assert.equal(source.containers,2);
  assert.deepEqual(source.columns.find(c=>c.key==="a")?.values,[false,0,""]);
  assert.deepEqual(source.columns.find(c=>c.key==="id")?.values,["1234567890123456789",null]);
  assert.deepEqual(parseExport('[0,false,null,""]'),[0,false,null,""]);
});

test("영상 분석이 끝날 때까지 결과를 보류하고 ZIP 원본 순서를 유지한다",async()=>{
  const writer=new ZipWriter(new BlobWriter());
  for (const name of ["first.mp4","a.json","file.txt","b.json"]) {
    await writer.add(name,new TextReader("[]"));
  }
  const gate=Promise.withResolvers<void>();
  const started=Promise.withResolvers<void>();
  const progress:number[]=[];
  let finished=false;
  const result=analyze(await writer.close(),n=>progress.push(n),(_,entries,jobs,done)=>
    inspectJobs(entries,jobs,done,async request=>{
      assert.equal(request.index,0);
      assert.equal(await request.blob?.text(),"[]");
      started.resolve();
      await gate.promise;
    })).then(report=>{finished=true;return report;});
  await started.promise;
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(finished,false);
  assert.ok(!progress.includes(4));
  gate.resolve();
  const report=await result;
  assert.deepEqual(progress,[0,1,2,3,4]);
  assert.deepEqual(report.details.sources.map(s=>s.file),[1,3]);
  assert.deepEqual(report.files.map(f=>f.path),["first.mp4","a.json","file.txt","b.json"]);
});
