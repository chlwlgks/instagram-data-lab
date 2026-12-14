import { contentID, byOwner } from "./content.ts";
import { type Fact, type Topic, type Obj, line, metric, table, dist, groups, span, time, array, url, text, pct, sum, numeric, dateSummary } from "./core.ts";

function library(r:Fact) {
  const f=r.field("광고 라이브러리 공개 URL","Ad Library URL");
  const parsed=url(f?.url||f?.text||"");
  return parsed && /(^|\.)facebook\.com$/i.test(parsed.hostname) ? parsed.searchParams.get("id") || "" : "";
}
export function ads(t:Topic,rows:Fact[]) {
  const shows=rows.filter(r=>r.key==="ads_viewed"),clicks=rows.filter(r=>r.key==="ads_clicked");
  const traced=clicks.map(r=>{
    const id=library(r), code=contentID(r.link());
    const exact=shows.filter(s=>id && library(s)===id);
    const matched=exact.length ? exact : shows.filter(s=>code && contentID(s.link())===code && !(id && library(s) && library(s)!==id));
    const last=matched.filter(s=>s.time<=r.time).sort((a,b)=>b.time-a.time)[0];
    return {r,matched,last,method:exact.length?"광고 ID":matched.length?"콘텐츠 ID":"미연결"};
  });
  const connected=new Set(traced.flatMap(v=>v.matched));
  const clickedExposureLabel="내가 클릭한 광고의 총 노출 횟수";
  metric(t,"나에게 노출된 광고 횟수",shows.length,"회");
  metric(t,"내가 광고를 클릭한 횟수",clicks.length,"회");
  if (clicks.length) metric(t,clickedExposureLabel,connected.size,"회");
  table(t,"클릭과 노출의 연결",["클릭 시각","연결 기준","같은 ID 노출","직전 노출","간격(분)","소유자","행동","제목"],
    traced.map(({r,matched,last,method})=>line([time(r.time),method,matched.length,last?time(last.time):null,
      last?(r.time-last.time)/60000:null,last?.owner()||null,r.value("행동"),r.value("제목")],r.ref)),
    "광고 라이브러리 ID가 같거나, 광고 ID가 충돌하지 않고 게시물 코드가 같을 때만 연결합니다. 직전 노출은 클릭 시점 이전 또는 같은 시각입니다. 기록 기간이 달라 클릭률을 추정하지 않습니다.");
  const advertisers=groups(shows,r=>r.owner()||"미확인");
  table(t,"광고 소유자별 반복 노출",["소유자","노출","비중(%)","고유 광고 ID",clickedExposureLabel,"첫날","마지막 날"],
    Array.from(advertisers,([name,items])=>line([name,items.length,pct(items.length,shows.length),new Set(items.map(library).filter(Boolean)).size,
      items.filter(r=>connected.has(r)).length,...span(items.map(r=>r.time))],items[0].ref))
      .sort((a,b)=>Number(b.cells[1])-Number(a.cells[1])),"한 광고가 여러 차례 노출될 수 있습니다.",1);
  const campaigns=groups(shows,r=>library(r) ? "광고 "+library(r) : contentID(r.link())||"ID 미확인");
  table(t,"광고별 빈도",["광고 또는 게시물","소유자","노출","같은 ID 클릭","첫날","마지막 날"],
    Array.from(campaigns,([name,list])=>line([name,list[0].owner(),list.length,traced.filter(v=>v.matched.some(s=>list.includes(s))).length,...span(list.map(r=>r.time))],list[0].ref))
      .sort((a,b)=>Number(b.cells[2])-Number(a.cells[2])),"ID 미확인은 하나의 광고로 보지 않습니다.",2);
  dist(t,"노출된 광고의 해시태그","태그",shows.flatMap(r=>r.tags()));
  dist(t,"브랜드 파트너","파트너",shows.flatMap(r=>r.fields.filter(f=>f.context==="브랜드 파트너" && (f.key==="사용자 이름"||!f.key)).map(f=>f.text)));
  const banners=rows.filter(r=>r.key==="in-app_message");
  table(t,"앱 내 알림의 클릭 유형",["클릭 유형","기록","제공된 수 합계","마지막 날"],
    Array.from(groups(banners,r=>r.value("클릭 유형")||"미상"),([name,list])=>{
      const values=list.map(r=>numeric(r.value("수"))).filter(v=>v!==null);
      return line([name,list.length,values.length?sum(values):null,span(list.map(r=>r.time))[1]],list[0].ref);
    }),"내보내기의 ‘수’ 필드와 기록 건수를 구분합니다.");
  dateSummary(t,rows);
}

export function dictValue(node:Obj,key:string) {
  const child=array(node.dict).find(d=>text(d.label)===key);
  return text(child?.value);
}
