import { label } from "./catalog.ts";
import { messageDirection, type DMRow } from "./dmStats.ts";
import { fmt, groups, sum } from "./insights/core.ts";
import type { Social } from "./model.ts";
import type { comparePeriods } from "./patterns.ts";

export type WindowPair = NonNullable<ReturnType<typeof comparePeriods>>;
export const esc = (s:string) => s.replace(/[&<>"']/g,c=>({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const signed = (n:number) => (n>0?"+":"")+fmt(n);
export const percent = (n:number,total:number) => total>0 ? (n>0 && n/total<0.0005?"0.1% 미만":(100*n/total).toFixed(1)+"%") : "—";
export const roomName = {direct:"1대1",group:"그룹",unknown:"유형 미확인"};
const combined = (rows:WindowPair["rows"]) => {
  const prior=sum(rows.map(v=>v.prior)),recent=sum(rows.map(v=>v.recent));
  return {prior,recent,delta:recent-prior};
};

export function periodSummary(pair:WindowPair) {
  const {rows}=pair;
  const all=combined(rows);
  const inRange=rows.filter(v=>v.spans);
  const inside=combined(inRange);
  const outside=combined(rows.filter(v=>!v.spans));
  const views=combined(rows.filter(v=>["posts_viewed","videos_watched","stories_viewed"].includes(v.key)));
  const dm=rows.find(v=>v.key==="sent");
  return {all,inRange,inside,outside,views,dm};
}

// Group messages by their thread ID, never by a possibly duplicated display name.
// The exclusions and day boundaries mirror the KST dates used by the activity histogram.
export function compareRooms(social:Social,rows:DMRow[],pair:WindowPair) {
  const self=new Set(social.ownerNames);
  const start=Date.parse(pair.start)-32400000,mid=Date.parse(pair.middle)-32400000,end=Date.parse(pair.end)+86400000-32400000;
  return rows.map(({index,name,kind})=>{
    const counts=()=>({sent:0,received:0,unknown:0,total:0});
    const prior=counts(),recent=counts();
    for (const m of social.conversations[index].messages) {
      if (!(m.time>=start && m.time<end)) continue;
      const period=m.time<mid?prior:recent;
      period[messageDirection(m.sender,self)]++;
      period.total++;
    }
    return {index,name,kind,prior,recent,delta:recent.total-prior.total};
  }).filter(r=>r.recent.total||r.prior.total).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta) || b.recent.total-a.recent.total);
}
export type Changes = ReturnType<typeof compareRooms>;

export function changePhrase(n:number,prior:number) {
  if (!n) return "변화 없음";
  return signed(n)+"건"+(prior?" ("+(n>0?"+":"")+percent(n,prior)+")":"");
}

export function rangeFinding(pair:WindowPair) {
  const {all,inRange,inside,outside,views,dm}=periodSummary(pair);
  const parts:string[]=[];
  if (pair.rows.length>inRange.length) {
    if (inRange.length) {
      parts.push(`활동 ${pair.rows.length}종 중 첫 기록부터 마지막 기록까지의 범위가 두 기간을 모두 포함하는 항목은 ${inRange.length}종${inRange.length<=4?"("+inRange.map(v=>label(v.key)).join("·")+")":""}입니다. 이 항목의 합계는 직전 ${fmt(inside.prior)}건, 최근 ${fmt(inside.recent)}건으로 증감은 ${changePhrase(inside.delta,inside.prior)}입니다. 나머지 항목의 합산 증감은 ${signed(outside.delta)}건입니다.`);
    } else parts.push("두 구간의 시작과 끝까지 기록이 있는 활동이 없습니다. 관측된 건수만 비교할 수 있습니다.");
  }
  const limited=pair.rows.filter(v=>!v.spans && ["posts_viewed","videos_watched","stories_viewed"].includes(v.key));
  if (limited.length) {
    const share=all.delta && views.delta/all.delta>0 && views.delta/all.delta<=1 ? " (전체 순증감의 "+percent(Math.abs(views.delta),Math.abs(all.delta))+")" : "";
    const ranges=Array.from(groups(limited,v=>v.first+" ~ "+v.last),([date,list])=>list.map(v=>label(v.key)).join("·")+"("+date+")");
    parts.push("조회·시청 기록의 증감은 "+signed(views.delta)+"건"+share+"입니다. "+ranges.join(", ")+" 기록은 비교 기간의 일부에만 있어 실제 이용량의 변화로 단정하기 어렵습니다.");
  }
  if (dm) parts.push(`보낸 DM은 ${fmt(dm.prior)}건에서 ${fmt(dm.recent)}건으로 집계됐습니다. 증감은 ${changePhrase(dm.change,dm.prior)}입니다.`);
  if (!parts.length) parts.push(`순위 대상 기록은 ${fmt(all.prior)}건에서 ${fmt(all.recent)}건으로 집계됐습니다.`);
  return parts;
}

export function periodBlock(pair:WindowPair|null,rooms:Changes,full=false) {
  if (!pair) return '<p>이틀 이상 날짜가 확인되는 활동이 있어야 두 기간을 비교할 수 있습니다.</p>';
  const {length,start,priorEnd,middle,end,rows}=pair;
  const {all}=periodSummary(pair);
  const roomCount=rooms.filter(r=>r.prior.total && r.recent.total).length;
  const highlights=rangeFinding(pair);
  const format=(n:number)=>fmt(n)+"건";
  const kinds=Array.from(groups(rooms,r=>r.kind),([k,list])=>{
    const count=(key:"prior"|"recent",v:"sent"|"total")=>sum(list.map(r=>r[key][v]));
    const pre=count("prior","total"),cur=count("recent","total"),out=count("prior","sent"),now=count("recent","sent");
    const directionKnown=list.some(r=>r.prior.sent+r.prior.received+r.recent.sent+r.recent.received);
    return `<div class="brief-kind"><strong>${roomName[k as DMRow["kind"]]} 대화</strong><span>${fmt(pre)} → ${format(cur)} <b>${signed(cur-pre)}건</b></span>${directionKnown?`<small>내가 보낸 DM ${fmt(out)} → ${format(now)} (${signed(now-out)}건)</small>`:""}</div>`;
  }).join("");
  return `<div class="brief-change">
    <div><small>직전 ${length}일</small><strong>${format(all.prior)}</strong><span>${start} ~ ${priorEnd}</span></div>
    <div><small>최근 ${length}일</small><strong>${format(all.recent)}</strong><span>${middle} ~ ${end}</span></div>
    <div><small>순위 대상 기록 증감</small><strong>${signed(all.delta)}건</strong><span>${all.prior?"직전 대비 "+(all.delta>0?"+":"")+percent(all.delta,all.prior):"직전 기록이 없어 증감률 미표시"}</span></div>
  </div>
  <div class="brief-explain">${highlights.map(p=>`<p>${esc(p)}</p>`).join("")}</div>
  <p class="brief-caption">한국 시간 기준이며 마지막 날은 하루 중 일부만 담겼을 수 있습니다. 첫 기록과 마지막 기록 사이에도 누락이 있을 수 있습니다. 0건은 이 ZIP에서 해당 기록을 찾지 못했다는 뜻입니다.</p>
  ${full?`<div class="brief-scroll" role="region" tabindex="0" aria-label="활동별 기간 비교"><table>
    <thead><tr><th>활동</th><th>직전 ${length}일</th><th>최근 ${length}일</th><th>증감</th><th>첫 기록 ~ 마지막 기록</th><th>기록 범위</th></tr></thead>
    <tbody>${rows.map(v=>`<tr><th scope="row">${esc(label(v.key))}</th><td>${fmt(v.prior)}</td><td>${fmt(v.recent)}</td><td>${signed(v.change)}</td><td>${v.first} ~ ${v.last}</td><td>${v.spans?"양 끝 포함":"일부 기간"}</td></tr>`).join("")}</tbody>
    </table></div>`:""}
  ${rooms.length ? `<h3>같은 기간의 대화방 변화</h3><p>두 기간에 모두 기록이 있는 방은 ${roomCount}개, 직전에만 기록이 있는 방은 ${rooms.filter(r=>!r.recent.total).length}개, 최근에만 기록이 있는 방은 ${rooms.filter(r=>!r.prior.total).length}개입니다.</p>
    <div class="brief-types">${kinds}</div>
    <p>두 기간에 모두 기록이 있는 방의 증감은 ${signed(sum(rooms.filter(v=>v.prior.total&&v.recent.total).map(v=>v.delta)))}건, 최근에만 기록이 있는 방은 ${fmt(sum(rooms.filter(v=>!v.prior.total).map(v=>v.recent.total)))}건, 직전에만 기록이 있는 방은 ${fmt(sum(rooms.filter(v=>!v.recent.total).map(v=>v.prior.total)))}건입니다.</p><p class="brief-caption">대화량은 발신·수신·방향 미확인을 모두 포함합니다. 위 활동 순위에는 보낸 DM만 포함합니다. 대화방 유형은 전체 기간의 참여자 정보로 추정합니다.</p>`:""}`;
}

// Names only appear inside the interactive local app, never in the saved summary.
export function privateRoomTable(rooms:Changes) {
  if (!rooms.length) return "";
  return `<details class="brief-rooms"><summary>대화방별 변화 ${fmt(rooms.length)}개 보기</summary>
    <p>증감의 절댓값이 큰 순서입니다. 대화방을 누르면 전체 대화를 엽니다.</p>
    <div class="brief-scroll" role="region" tabindex="0" aria-label="대화방별 변화"><table>
    <thead><tr><th>대화방</th><th>유형</th><th>직전</th><th>최근</th><th>전체 증감</th><th>발신 증감</th><th>수신 증감</th><th>미확인 증감</th></tr></thead><tbody>
    ${rooms.map(v=>`<tr><th scope="row"><button data-change-room="${v.index}">${esc(v.name)}</button></th><td>${roomName[v.kind]}</td><td>${fmt(v.prior.total)}</td><td>${fmt(v.recent.total)}</td><td>${signed(v.delta)}</td><td>${signed(v.recent.sent-v.prior.sent)}</td><td>${signed(v.recent.received-v.prior.received)}</td><td>${signed(v.recent.unknown-v.prior.unknown)}</td></tr>`).join("")}
    </tbody></table></div></details>`;
}
