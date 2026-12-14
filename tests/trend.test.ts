import test from "node:test";
import assert from "node:assert/strict";
import { add, bin, merge, ownActivities } from "../src/model.ts";
import { trendData } from "../src/trend.ts";
import { analyze } from "../src/archive.ts";
import { readFile } from "node:fs/promises";

test("대시보드의 날짜·요일·시간 집계는 내가 한 활동만 사용한다", async () => {
  const data = await readFile(new URL("../public/example.zip", import.meta.url));
  const report = await analyze(new Blob([data]));
  const b = bin();
  for (const key of ownActivities(report.groups)) merge(b,report.groups[key]);
  assert.equal(b.count,33);
  assert.equal(b.missing,1);
  for (const scale of ["date","weekday","hour"] as const) {
    assert.equal(trendData(b,scale).reduce((n,p)=>n+p.count,0),32);
  }
  assert.deepEqual(trendData(b,"date")[1],{label:"2026-02-01",count:9});
  assert.equal(trendData(b,"weekday")[6].count,11);
  assert.equal(trendData(b,"hour")[0].count,29);
});

test("날짜 미상과 단일 날짜, 기록이 없는 사이 날짜를 구분한다", () => {
  const b=bin();
  add(b,NaN);
  assert.deepEqual(trendData(b,"date"),[]);
  add(b,Date.parse("2024-02-27T15:00Z"));
  assert.deepEqual(trendData(b,"date"),[{label:"2024-02-28",count:1}]);
  add(b,Date.parse("2024-02-29T15:00Z"));
  assert.deepEqual(trendData(b,"date")[1],{label:"2024-02-29",count:0});
});

test("여러 해의 활동을 묶어도 전체 건수와 마지막 날짜를 보존한다", () => {
  const b=bin();
  for(let i=0;i<1201;i++) add(b,Date.UTC(2021,0,1+i));
  const points=trendData(b,"date");
  assert.ok(points.length<=60);
  assert.equal(points.reduce((sum,p)=>sum+p.count,0),1201);
  assert.ok(points.at(-1)!.label.endsWith(Object.keys(b.dates).sort().at(-1)!));
});
