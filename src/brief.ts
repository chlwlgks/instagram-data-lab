import { label } from "./catalog.ts";
import { type DMRow } from "./dmStats.ts";
import { esc, percent, periodBlock, roomName, signed, type WindowPair, type Changes } from "./compare.ts";
import { day, fmt, groups, sum, type Topic } from "./insights/core.ts";
import { audit } from "./insights/distribution.ts";
import { ownActivities, ranking, type Report } from "./model.ts";

type Snapshot={pair:WindowPair|null;rooms:Changes;rows:DMRow[]};
const typeKeys=["direct","group","unknown"] as const;
function bars(points:{name:string;n:number;detail?:string}[],total:number) {
  return `<ul class="brief-bars">${points.map(({name,n,detail})=>`<li><span>${esc(name)}</span><i aria-hidden="true"><b style="width:${total?100*n/total:0}%"></b></i><strong>${fmt(n)}건</strong>${detail?`<small>${esc(detail)}</small>`:""}</li>`).join("")}</ul>`;
}
function messageMix(rows:DMRow[],total:number) {
  const kinds=typeKeys.map(k=>{
    const list=rows.filter(r=>r.kind===k);
    const n=sum(list.map(r=>r.total));
    return {name:roomName[k]+" "+list.length+"개",n,detail:percent(n,total)};
  }).filter(v=>v.n);
  const count=Math.min(rows.length,5);
  const top=sum(rows.map(r=>r.total).sort((a,b)=>b-a).slice(0,count));
  const both=rows.filter(r=>r.sent && r.received).length;
  return `<div><h3>대화방 유형별 메시지</h3>${bars(kinds,total)}
    <p>대화방 ${fmt(rows.length)}개 · 메시지 ${fmt(total)}건 · 양쪽 모두 보낸 방 ${fmt(both)}개</p>
    ${rows.length>count?`<p>상위 ${count}개 대화방에서 ${fmt(top)}건(${percent(top,total)})을 주고받았습니다.</p>`:""}</div>`;
}
function times(r:Report) {
  const order=ranking(r.groups);
  const key=r.groups.sent?.hours.some(Boolean)?"sent":order.find(k=>r.groups[k].hours.some(Boolean));
  if (!key) return "";
  const b=r.groups[key],hours=b.hours,total=sum(hours);
  const peak=Math.max(...hours);
  const winners=hours.flatMap((n,i)=>n===peak?[i+"시"]:[]);
  const periods=Array.from({length:6},(_,i)=>({name:(4*i)+"~"+(4*i+3)+"시",n:sum(hours.slice(4*i,4*i+4))}));
  const title=esc(label(key));
  const overnight=sum([hours[22],hours[23],hours[0]]);
  const caption=[
    key==="sent"?"":`${day(b.first)} ~ ${day(b.last)}`,
    b.missing?`날짜 미상 ${fmt(b.missing)}건 제외`:""
  ].filter(Boolean).join(" · ");
  return `<div><h3>시간대별 ${title}</h3>${bars(periods,Math.max(...periods.map(v=>v.n)))}
    <p>${winners.length===1?`${winners[0]}에 ${fmt(peak)}건으로 가장 많았습니다.`:`${winners.length}개 시간대가 각각 ${fmt(peak)}건으로 공동 1위입니다.`} ${overnight?`밤 10시부터 새벽 1시까지는 ${fmt(overnight)}건(${percent(overnight,total)})입니다.`:""}</p>
    ${caption?`<p class="brief-caption">${caption}</p>`:""}</div>`;
}

export function hasDMComparison(rooms:Changes) {
  return rooms.some(v=>v.prior.total>0) && rooms.some(v=>v.recent.total>0);
}
export function headline(r:Report,rooms:Changes) {
  const delta=(kind:DMRow["kind"])=>sum(rooms.filter(v=>v.kind===kind).map(v=>v.delta));
  const direct=delta("direct"),group=delta("group");
  if ((direct<0 && group>0)||(direct>0 && group<0)) {
    const more=group>0?"그룹":"1대1",less=group>0?"1대1":"그룹";
    return `${more} 대화는 ${fmt(Math.max(group,direct))}건 늘고 ${less} 대화는 ${fmt(-Math.min(group,direct))}건 줄었습니다.`;
  }
  const prior=sum(rooms.map(v=>v.prior.total)),recent=sum(rooms.map(v=>v.recent.total));
  if (hasDMComparison(rooms)) return prior===recent ? `두 기간 모두 DM을 ${fmt(prior)}건씩 주고받았습니다.`
    : `주고받은 DM이 ${fmt(Math.abs(recent-prior))}건 ${recent>prior?"늘었습니다":"줄었습니다"}.`;
  const order=ranking(r.groups);
  if (!order.length) return "활동 기록이 없습니다.";
  const n=r.groups[order[0]].count;
  const titles=order.filter(k=>r.groups[k].count===n).map(label);
  return `${titles.join(" · ")} ${titles.length>1?"각 ":""}${fmt(n)}건으로 ${titles.length>1?"공동 ":""}1위`;
}
function intro(r:Report,s:Snapshot) {
  const {pair,rooms}=s;
  const prior=sum(rooms.map(v=>v.prior.total)),recent=sum(rooms.map(v=>v.recent.total));
  if (pair && hasDMComparison(rooms)) {
    const group=rooms.filter(v=>v.kind==="group");
    const from=sum(group.map(v=>v.prior.total)),to=sum(group.map(v=>v.recent.total));
    const received=sum(rooms.map(v=>v.recent.received-v.prior.received));
    const unknown=sum(rooms.map(v=>v.recent.unknown-v.prior.unknown));
    const parts=[`DM ${fmt(prior)}건 → ${fmt(recent)}건`];
    if (group.length && (from || to)) parts.push(`그룹 대화 비중 ${percent(from,prior)} → ${percent(to,recent)}`);
    if (received) parts.push("받은 DM "+signed(received)+"건");
    if (unknown) parts.push("방향 미확인 "+signed(unknown)+"건");
    return parts.join(" · ");
  }
  const keys=ownActivities(r.groups);
  return keys.length ? `내가 한 활동 ${fmt(sum(keys.map(k=>r.groups[k].count)))}건` : "";
}

function topicSection(t:Topic) {
  const metrics=t.metrics.flatMap(([name,value,unit])=>
    typeof value==="number" && Number.isFinite(value)?[`<div><dt>${esc(name)}</dt><dd>${fmt(value)}${esc(unit)}</dd></div>`]:[]);
  return `<div class="brief-topic" data-summary-id="${esc(t.id)}"><div><h3>${esc(t.title)}</h3></div>
    <div>${t.notes.map(p=>`<p>${esc(p)}</p>`).join("")}${metrics.length?`<dl>${metrics.join("")}</dl>`:""}
    </div></div>`;
}
function coverage(r:Report) {
  const a=audit(r);
  const warnings=[];
  if (a.json && !a.complete) warnings.push("일부 기록이 빠졌을 수 있습니다.");
  if (a.failures.length) warnings.push(`분석하지 못한 주제 ${fmt(a.failures.length)}개`);
  if (a.bad.length) warnings.push(`확인이 필요한 파일 ${fmt(a.bad.length)}개`);
  if (!warnings.length) return "";
  return `<footer class="brief-coverage"><p>${warnings.join(" · ")}</p><button data-coverage>분석 범위 보기</button></footer>`;
}

export function renderBrief(r:Report,s:Snapshot) {
  const {pair,rooms,rows}=s;
  // Keep empty categories in the detailed tables, out of the summary.
  const topics=r.details.topics.filter(t=>t.notes.length ||
    t.metrics.some(([,value])=>typeof value==="number" && Number.isFinite(value) && value!==0));
  const byGroup=Array.from(groups(topics,t=>t.group));
  const total=sum(rows.map(r=>r.total));
  const sent=sum(rows.map(v=>v.sent)),received=sum(rows.map(v=>v.received)),unknown=total-sent-received;
  const order=ownActivities(r.groups);
  const count=sum(order.map(k=>r.groups[k].count));
  const sentActivity=r.groups.sent?.count ?? 0;
  const other=count-sentActivity;
  const activityInfo=count?`<div><h3>내가 한 활동 ${fmt(count)}건</h3>${bars([
    {name:"DM 전송",n:sentActivity,detail:percent(sentActivity,count)},
    {name:"기타 활동",n:other,detail:percent(other,count)},
  ],count)}</div>`:"";
  const dmInfo=total?`<div><h3>주고받은 DM ${fmt(total)}건</h3>${bars([
    {name:"보낸 메시지",n:sent,detail:percent(sent,total)},
    {name:"받은 메시지",n:received,detail:percent(received,total)},
    ...(unknown?[{name:"방향 미확인",n:unknown,detail:percent(unknown,total)}]:[]),
  ],total)}</div>`:"";
  const summary=intro(r,s);
  const comparing=hasDMComparison(rooms);
  return `<article class="brief">
    <div class="brief-intro">
      <small>${pair && comparing?`직전 ${pair.length}일과 최근 ${pair.length}일 비교 · ${pair.start} ~ ${pair.end}`:"전체 기간"}</small>
      <h2>${esc(headline(r,rooms))}</h2>${summary?`<p>${esc(summary)}</p>`:""}
    </div>
    <section id="brief-period"><h2>두 기간의 활동 변화</h2>
      ${periodBlock(pair,rooms)}
    </section>
    <section id="brief-all"><h2>전체 기간의 활동</h2>
      <div class="brief-columns">${activityInfo}${dmInfo}</div>
      <div class="brief-columns">${total?messageMix(rows,total):""}${times(r)}</div>
      ${!total && !order.length?"<p>활동과 대화 기록이 없습니다.</p>":""}
    </section>
    ${topics.length?`<div class="brief-topics">
      <label>주제별 요약 <select id="summary-topic"><option value="">전체 주제</option>
        ${byGroup.map(([group,list])=>`<optgroup label="${esc(group)}">${list.map(t=>
          `<option data-insight="${esc(t.id)}">${esc(t.title)}</option>`).join("")}</optgroup>`).join("")}
      </select></label><button id="topic-link" hidden>분석표 보기</button>
    </div>`:""}
    ${byGroup.map(([group,list],i)=>`<section id="brief-group-${i}" class="summary-section"><h2>${esc(group)}</h2>${list.map(topicSection).join("")}</section>`).join("")}
    ${coverage(r)}
  </article>`;
}
