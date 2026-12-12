import test from "node:test";
import assert from "node:assert/strict";
import { orderFiles } from "../src/recordOrder.ts";
import type { Item } from "../src/model.ts";
import { Analyzer } from "../src/model.ts";

test("시각 정렬은 미상값을 끝에 두고 동률과 원본 순서를 보존", () => {
  const files: Item[] = [NaN,30,10,30,undefined].map((recordTime,i) => ({
    path:["z/10.jpg","b/2.jpg","c/11.jpg","a/1.jpg","d/3.jpg"][i],
    recordTime,size:5-i,status:"목록 집계",type:"사진",count:0,
  }));
  const indices = (key:string) => orderFiles(files,key).map(f => files.indexOf(f));
  assert.deepEqual(indices("newest"),[1,3,2,0,4]);
  assert.deepEqual(indices("oldest"),[2,1,3,0,4]);
  assert.deepEqual(indices("name"),[3,1,4,0,2]);
  assert.deepEqual(indices("size"),[0,1,2,3,4]);
  assert.deepEqual(indices("zip"),[0,1,2,3,4]);
  assert.equal(files[0].path,"z/10.jpg");
});

test("같은 파일명도 전체 경로로 연결하고 여러 번 연결된 첨부는 가장 최근 시각 사용", () => {
  const a = new Analyzer();
  a.json("messages/inbox/demo/message_1.json", {messages:[3200,1200].map(timestamp_ms =>
    ({timestamp_ms, photos:[{uri:"chat/1.jpg"}]}))});
  a.json("media/posts_1.json", [{media:[{uri:"post/1.jpg",creation_timestamp:15},{uri:"post/2.jpg"}]}]);
  assert.equal(a.mediaTimes.get("chat/1.jpg"),3200);
  assert.equal(a.mediaTimes.get("post/1.jpg"),15000);
  assert.equal(a.mediaTimes.has("post/2.jpg"),false);
});
