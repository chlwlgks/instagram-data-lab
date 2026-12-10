import assert from "node:assert/strict";
import test from "node:test";
import { dmStats } from "../src/dmStats.ts";
import type { Social } from "../src/model.ts";

test("한국 날짜 경계, 무시각 메시지, 같은 이름의 별도 방과 기간 필터", () => {
  const message = (sender: string, iso: string) => ({ sender, time: Date.parse(iso), body:"" });
  const social: Social = { ownerNames:["me"], conversations:[
    { title:"", members:["Me","A"], messages:[
      message("Me","2026-01-01T15:00:00Z"), message("A","2026-01-02T14:00:00Z"),
      message("A","2026-01-02T15:00:00Z"), message("",""),
    ] },
    { title:"", members:["Me","A"], messages:[message("A","2026-02-01T15:00:00Z")] },
    { title:"그룹", members:["Me","A","B"], messages:[message("B","2026-02-01T15:00:00Z")] }
  ] };
  const { rows } = dmStats(social);
  assert.deepEqual(rows.map(r => r.kind), ["direct","direct","group"]);
  const first = rows[0];
  assert.deepEqual([first.total,first.sent,first.received,first.unknown,first.active,first.mutual,first.longest], [4,1,2,1,2,1,2]);
  assert.equal(dmStats(social,30).rows.length,2);
  social.ownerNames = [];
  assert.equal(dmStats(social).rows[0].unknown,4);
});
