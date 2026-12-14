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
  const viewRows=rows.filter(v=>["posts_viewed","videos_watched","stories_viewed"].includes(v.key));
  const views=combined(viewRows);

  return {all,inRange,inside,outside,views,viewRows};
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

function viewHighlights({views,viewRows}:ReturnType<typeof periodSummary>) {
  if (!viewRows.length) return [];
  const change=viewRows.every(v=>v.spans)?" · "+changePhrase(views.delta,views.prior):"";
  return [`조회·시청 기록 · ${fmt(views.prior)}건 → ${fmt(views.recent)}건${change}`];
}

export function periodBlock(pair:WindowPair|null,rooms:Changes) {
  if (!pair) return '<p>마지막 기록일을 제외하고 비교할 기간이 이틀 이상 필요합니다.</p>';
  const {length,start,priorEnd,middle,end,rows}=pair;
  const summary=periodSummary(pair);
  const {all}=summary;
  const roomCount=rooms.filter(r=>r.prior.total && r.recent.total).length;
  const highlights=viewHighlights(summary);
  const format=(n:number)=>fmt(n)+"건";
  const kinds=Array.from(groups(rooms,r=>r.kind),([k,list])=>{
    const count=(key:"prior"|"recent",v:"sent"|"total")=>sum(list.map(r=>r[key][v]));
    const pre=count("prior","total"),cur=count("recent","total"),out=count("prior","sent"),now=count("recent","sent");
    const directionKnown=list.some(r=>r.prior.sent+r.prior.received+r.recent.sent+r.recent.received);
    return `<div class="brief-kind"><strong>${roomName[k as DMRow["kind"]]} 대화</strong><span>${fmt(pre)} → ${format(cur)} <b>${signed(cur-pre)}건</b></span>${directionKnown?`<small>내가 보낸 DM ${fmt(out)} → ${format(now)} (${signed(now-out)}건)</small>`:""}</div>`;
  }).join("");
  return `${rows.length?`<p class="brief-caption"><strong>합계에 포함된 활동</strong> · ${rows.map(v=>esc(label(v.key))).join(" · ")}</p>`:""}
  <div class="brief-change">
    <div><small>직전 ${length}일</small><strong>${format(all.prior)}</strong><span>${start} ~ ${priorEnd}</span></div>
    <div><small>최근 ${length}일</small><strong>${format(all.recent)}</strong><span>${middle} ~ ${end}</span></div>
    <div><small>활동 수 변화</small><strong>${signed(all.delta)}건</strong><span>${all.prior?"직전 대비 "+(all.delta>0?"+":"")+percent(all.delta,all.prior):"직전 기록 없음"}</span></div>
  </div>
  ${highlights.length?`<div class="brief-explain">${highlights.map(p=>`<p>${esc(p)}</p>`).join("")}</div>`:""}
  ${rows.length?`<h3>활동별 증감</h3>
    <div class="brief-scroll brief-activity" role="region" tabindex="0" aria-label="활동별 기간 비교"><table>
    <thead><tr><th>활동</th><th>직전 ${length}일</th><th>최근 ${length}일</th><th>증감</th></tr></thead>
    <tbody>${rows.map(v=>`<tr><th scope="row">${esc(label(v.key))}</th><td>${fmt(v.prior)}</td><td>${fmt(v.recent)}</td><td><strong>${signed(v.change)}건</strong></td></tr>`).join("")}</tbody>
    </table></div>`:""}
  ${rooms.length ? `<h3>대화방별 메시지 변화</h3>
    <div class="brief-types">${kinds}</div>
    <h3>기간별 대화방 수</h3>
    <p>두 기간 모두 ${roomCount}개(메시지 증감 ${signed(sum(rooms.filter(v=>v.prior.total&&v.recent.total).map(v=>v.delta)))}건) · 직전에만 ${rooms.filter(r=>!r.recent.total).length}개(${fmt(sum(rooms.filter(v=>!v.recent.total).map(v=>v.prior.total)))}건) · 최근에만 ${rooms.filter(r=>!r.prior.total).length}개(${fmt(sum(rooms.filter(v=>!v.prior.total).map(v=>v.recent.total)))}건)</p>
    <p class="brief-caption">대화량은 주고받은 메시지 전체, 활동 수는 보낸 DM만 포함합니다. 대화방 유형은 참여자 정보로 추정합니다.</p>`:""}`;
}

export function privateRoomTable(rooms:Changes) {
  if (!rooms.length) return "";
  return `<details class="brief-rooms"><summary>대화방별 변화 ${fmt(rooms.length)}개 보기</summary>
    <div class="brief-scroll" role="region" tabindex="0" aria-label="대화방별 변화"><table>
    <thead><tr><th>대화방</th><th>유형</th><th>직전</th><th>최근</th><th>전체 증감</th><th>발신 증감</th><th>수신 증감</th><th>미확인 증감</th></tr></thead><tbody>
    ${rooms.map(v=>`<tr><th scope="row"><button data-change-room="${v.index}">${esc(v.name)}</button></th><td>${roomName[v.kind]}</td><td>${fmt(v.prior.total)}</td><td>${fmt(v.recent.total)}</td><td>${signed(v.delta)}</td><td>${signed(v.recent.sent-v.prior.sent)}</td><td>${signed(v.recent.received-v.prior.received)}</td><td>${signed(v.recent.unknown-v.prior.unknown)}</td></tr>`).join("")}
    </tbody></table></div></details>`;
}
