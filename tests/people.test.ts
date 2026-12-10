import assert from "node:assert/strict";
import test from "node:test";
import { peopleIndex } from "../src/people.ts";
import type { Social } from "../src/model.ts";
const room=(name:string)=>({title:name,members:["me",name],messages:[{sender:name,time:1,body:"hi"}]});
test("사용자 이름 연결, 모호한 이름 보류, 단체방 제외",()=>{
  const s:Social={ownerNames:["me"],following:[{name:"alice",time:0},{name:"bob",time:0}],conversations:[
    room("ALICE"),room("Bob"),room("Bob"),{...room("별칭"),memberAccounts:[{name:"별칭",username:"explicit"}]},
    {...room("group"),members:["me","Bob","ALICE"]},
  ]};
  const index=peopleIndex(s);
  assert.deepEqual([...index.links].map(([i,v])=>[i,v.account]),[[0,"alice"],[3,"explicit"]]);
  assert.equal(index.rooms.length,4);
});
