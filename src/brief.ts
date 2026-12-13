import { label } from "./catalog.ts";
import { type DMRow } from "./dmStats.ts";
import { changePhrase, esc, percent, periodBlock, roomName, signed, type WindowPair, type Changes } from "./compare.ts";
import { day, fmt, groups, sum, type Topic } from "./insights/core.ts";
import { audit, referenceSummary } from "./insights/distribution.ts";
import { ranking, type Report } from "./model.ts";

type Snapshot={pair:WindowPair|null;rooms:Changes;rows:DMRow[];days:number;omitLast:boolean};
const typeKeys=["direct","group","unknown"] as const;
const action=(id:string,visible:boolean,title="근거 보기")=>visible?`<button type="button" data-insight="${esc(id)}">${title}</button>`:"";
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
    <p>메시지가 있는 ${fmt(rows.length)}개 방에서 ${fmt(total)}건을 주고받았습니다. ${rows.length>count?`상위 ${count}개 방에 ${fmt(top)}건(${percent(top,total)})이 모였습니다.`:""}</p>
    <p class="brief-caption">${both?`발신과 수신이 모두 있는 방은 ${fmt(both)}개입니다. `:""}참여자와 이름을 기준으로 추정해 동명이인이나 사용자 이름 변경의 영향을 받을 수 있습니다.</p></div>`;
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
  return `<div><h3>시간대별 ${title}</h3>${bars(periods,Math.max(...periods.map(v=>v.n)))}
    <p>${winners.length===1?`${winners[0]}에 ${fmt(peak)}건으로 가장 많았습니다.`:`시간당 최다 기록은 ${fmt(peak)}건이며 ${winners.length}개 시간대가 같습니다.`} 밤 10시부터 다음 날 새벽 1시 전까지 ${fmt(overnight)}건(${percent(overnight,total)})이 기록됐습니다.</p>
    <p class="brief-caption">한국 시간 · ${day(b.first)} ~ ${day(b.last)} · 시각 확인 ${fmt(total)}건</p></div>`;
}

export function headline(r:Report,rooms:Changes) {
  const delta=(kind:DMRow["kind"])=>sum(rooms.filter(v=>v.kind===kind).map(v=>v.delta));
  const direct=delta("direct"),group=delta("group");
  if ((direct<0 && group>0)||(direct>0 && group<0)) {
    const more=group>0?"그룹":"1대1",less=group>0?"1대1":"그룹";
    return `${more} 대화는 ${fmt(Math.max(group,direct))}건 늘고 ${less} 대화는 ${fmt(-Math.min(group,direct))}건 줄었습니다.`;
  }
  const prior=sum(rooms.map(v=>v.prior.total)),recent=sum(rooms.map(v=>v.recent.total));
  if (prior && recent) return `주고받은 DM의 증감은 ${changePhrase(recent-prior,prior)}입니다.`;
  const order=ranking(r.groups);
  if (!order.length) return "ZIP에 담긴 기록을 주제별로 살펴보세요.";
  const n=r.groups[order[0]].count;
  const titles=order.filter(k=>r.groups[k].count===n).map(label);
  return `활동 기록 중 ${titles.join(" · ")} 항목이 ${titles.length>1?"각 ":""}${fmt(n)}건으로 가장 많습니다.`;
}
function intro(r:Report,s:Snapshot) {
  const {pair,rooms}=s;
  const prior=sum(rooms.map(v=>v.prior.total)),recent=sum(rooms.map(v=>v.recent.total));
  const sent=pair?.rows.find(v=>v.key==="sent");
  if (prior && recent && pair) {
    const group=rooms.filter(v=>v.kind==="group");
    const from=sum(group.map(v=>v.prior.total)),to=sum(group.map(v=>v.recent.total));
    const received=sum(rooms.map(v=>v.recent.received-v.prior.received));
    const unknown=sum(rooms.map(v=>v.recent.unknown-v.prior.unknown));
    const parts=[recent===prior?"두 기간에 각각 "+fmt(prior)+"건의 DM을 주고받았습니다.":"주고받은 DM은 "+fmt(prior)+"건에서 "+fmt(recent)+"건으로 "+percent(Math.abs(recent-prior),prior)+(recent>prior?" 늘었습니다.":" 줄었습니다.")];
    if (group.length && (from || to)) parts.push("그룹 대화의 비중은 "+percent(from,prior)+"에서 "+percent(to,recent)+"로 바뀌었습니다.");
    if (sent) parts.push("발신 "+changePhrase(sent.change,sent.prior)+" · 수신 "+signed(received)+"건"+(unknown?" · 방향 미확인 "+signed(unknown)+"건":""));

    return parts.join(" ");
  }
  const keys=ranking(r.groups);
  if (!keys.length) return "순위 대상 활동이 없으면 주제별 분석과 파일 처리 결과를 확인할 수 있습니다.";
  return `순위 대상 ${keys.length}종의 합계는 ${fmt(sum(keys.map(k=>r.groups[k].count)))}건입니다. 기록의 수록 기간과 단위가 달라 실제 사용 시간과 다를 수 있습니다.`;
}

// Only generated, aggregate observations and finite numeric metrics belong in this export.
// Files, string-valued metrics, account names, message content, table rows and URLs never travel with it.
function topicSection(t:Topic,interactive:boolean) {
  const metrics=t.metrics.flatMap(([name,value,unit])=>
    typeof value==="number" && Number.isFinite(value)?[`<div><dt>${esc(name)}</dt><dd>${fmt(value)}${esc(unit)}</dd></div>`]:[]);
  return `<div class="brief-topic" data-summary-id="${esc(t.id)}"><div><h3>${esc(t.title)}</h3>${action(t.id,interactive)}</div>
    <div>${t.notes.map(p=>`<p>${esc(p)}</p>`).join("")}${metrics.length?`<dl>${metrics.join("")}</dl>`:""}
    ${!metrics.length && !t.notes.length?"<p>집계에 필요한 값이 부족합니다. 세부 기록은 사이트에서 확인할 수 있습니다.</p>":""}</div></div>`;
}
function coverage(r:Report,interactive:boolean) {
  const a=audit(r),topics=r.details.topics;
  const refs=topics.find(t=>t.id==="media")?.tables.find(t=>t.title==="첨부 경로와 원본 대조")?.rows;
  return `<section class="brief-coverage" id="brief-source"><h2>자료와 분석 범위</h2>
  <p>선택한 Instagram ZIP · 파일 ${fmt(r.files.length)}개 · JSON 기록 ${fmt(a.kinds)}종 · 주제 ${topics.length}개 · 근거 표 ${fmt(sum(topics.map(t=>t.tables.length)))}개</p>
  <dl>${[["JSON 대조",a.checked,a.json],["주제 연결",a.specialized,a.json],["말단 값",a.observed,a.expected],["빈 배열·객체",a.empty,a.containers],["첨부 분석",a.measured,a.attachments]].map(([name,v,n])=>`<div><dt>${name}</dt><dd>${n?fmt(Number(v))+" / "+fmt(Number(n)):"해당 없음"}</dd></div>`).join("")}</dl>
  ${a.json&&!a.complete?"<p>대조하지 못한 JSON이 있습니다. 읽을 수 있는 기록에 한정한 결과입니다.</p>":""}
  ${a.failures.length?`<p>계산을 마치지 못한 주제가 ${a.failures.length}개 있습니다.</p>`:""}
  ${a.bad.length?`<p>처리 상태를 확인할 파일이 ${fmt(a.bad.length)}개 있습니다. 사이트의 파일 내역에서 확인하세요.</p>`:""}
  ${refs?.length?`<p>${referenceSummary(refs)} 같은 경로가 여러 번 등장할 수 있습니다.</p>`:""}
  <p>말단 값에는 0, 거짓, 빈 문자열과 null이 포함됩니다. 사진은 크기·밝기 등의 특성, 영상과 음성은 재생 정보와 지원되는 형식의 화면·소리 표본, 문서는 읽을 수 있는 본문·셀을 분석합니다. 음량은 50ms마다 측정해 진폭 실효값이 최대치의 1% 미만인 구간을 셉니다. 실제로 해독한 소리 길이는 파일에 기재된 재생 시간과 조금 다를 수 있습니다. 사진 속 인물이나 사물, 영상의 의미, 음성 대화, 감정은 판별하지 않습니다.</p>
  ${action("audit",interactive,"파일별 대조 결과 보기")}</section>`;
}

export function renderBrief(r:Report,s:Snapshot,interactive=true) {
  const {pair,rooms,rows,days,omitLast}=s;
  const byGroup=Array.from(groups(r.details.topics,t=>t.group));
  const total=sum(rows.map(r=>r.total));
  const sent=sum(rows.map(v=>v.sent)),received=sum(rows.map(v=>v.received)),unknown=total-sent-received;
  const nav=[["brief-period","기간 비교"],["brief-all","전체 활동"],...byGroup.map(([k],i)=>["brief-group-"+i,k]),["brief-source","분석 범위"]];
  const order=ranking(r.groups);
  const count=sum(order.map(k=>r.groups[k].count));
  const totalInfo=order.length?`<p>활동 순위에 포함된 ${order.length}종의 전체 기록은 ${fmt(count)}건입니다. ${r.groups.sent?.count?`이 중 보낸 DM이 ${fmt(r.groups.sent.count)}건(${percent(r.groups.sent.count,count)})입니다.`:""} 항목별 수록 기간이 다르므로 이 비율을 사용 시간의 비중으로 해석할 수 없습니다.</p>`:"";
  return `<article class="brief">
    <div class="brief-intro">
      <small>${pair?`직전 ${pair.length}일과 최근 ${pair.length}일 비교 · ${pair.start} ~ ${pair.end}${omitLast?" · 마지막 날 제외":""}`:"ZIP 전체 기록"}</small>
      <h2>${esc(headline(r,rooms))}</h2><p>${esc(intro(r,s))}</p>
    </div>
    <nav aria-label="종합 분석 목차">${nav.map(([id,title])=>interactive?`<button data-scroll="${id}">${esc(title)}</button>`:`<a href="#${id}">${esc(title)}</a>`).join("")}</nav>
    <section id="brief-period"><h2>두 기간의 활동 변화</h2>
      ${pair && pair.length<days?`<p>기록 기간이 짧아 ${days}일 대신 같은 길이의 ${pair.length}일씩 비교합니다.</p>`:""}
      ${periodBlock(pair,rooms,!interactive)}
      ${interactive && pair?'<button data-compare>활동별·대화방별 증감 보기</button>':""}
    </section>
    <section id="brief-all"><h2>전체 기간의 활동</h2>${totalInfo}
      ${total?`<p>DM 발신 ${fmt(sent)}건 · 수신 ${fmt(received)}건${unknown?" · 방향 미확인 "+fmt(unknown)+"건":""}</p>`:""}
      <div class="brief-columns">${total?messageMix(rows,total):""}${times(r)}</div>
      ${!total && !order.length?"<p>순위 대상 활동과 대화 기록이 없습니다.</p>":""}
    </section>
    ${byGroup.map(([group,topics],i)=>`<section id="brief-group-${i}"><h2>${esc(group)}</h2>${topics.map(t=>topicSection(t,interactive)).join("")}</section>`).join("")}
    ${coverage(r,interactive)}
  </article>`;
}
export function updateSampleSummary(root:HTMLElement,r:Report) {
  const media=r.details.topics.find(t=>t.id==="media");
  const summary=root.querySelector('[data-summary-id="media"]');
  if (media && summary) {
    const template=document.createElement("template");
    template.innerHTML=topicSection(media,true);
    const value=summary.lastElementChild;
    if (value) value.replaceWith(template.content.firstElementChild!.lastElementChild!);
  }
  const source=root.querySelector(".brief-coverage");
  if (source) {
    const template=document.createElement("template");
    template.innerHTML=coverage(r,true);
    source.querySelector("p")?.replaceWith(template.content.querySelector("p")!);
  }
}
export function savedReport(r:Report,s:Snapshot,style:string,demo=false) {
  const title=(demo?"예시 · ":"")+"인스타그램 활동 분석";
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <title>${title}</title><style>${style}</style></head>
    <body class="brief-export"><main><h1>${title}</h1>${renderBrief(r,s,false)}</main></body></html>`;
}
