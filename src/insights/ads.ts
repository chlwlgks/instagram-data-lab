import { contentID, byOwner } from "./content.ts";
import { type Fact, type Topic, type Obj, line, metric, table, dist, groups, span, time, array, normalized, url, text, pct, sum, numeric, dateSummary } from "./core.ts";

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
  if (clicks.length) t.notes.push("클릭 "+clicks.length+"건 중 "+traced.filter(v=>v.last).length+"건에서 같은 ID의 이전 노출을 확인했습니다. 두 목록의 수록 기간이 다를 수 있어 전체 노출로 나눠 클릭률을 계산하지 않습니다.");
  metric(t,"광고 노출",shows.length,"건");
  metric(t,"기록된 클릭",clicks.length,"건");
  metric(t,"이전 노출 확인",traced.filter(v=>v.last).length,"건");
  metric(t,"동일 ID의 클릭이 있는 노출",connected.size,"건");
  table(t,"클릭과 노출의 연결",["클릭 시각","연결 기준","같은 ID 노출","직전 노출","간격(분)","소유자","행동","제목"],
    traced.map(({r,matched,last,method})=>line([time(r.time),method,matched.length,last?time(last.time):null,
      last?(r.time-last.time)/60000:null,last?.owner()||null,r.value("행동"),r.value("제목")],r.ref)),
    "광고 라이브러리 ID가 같거나, 광고 ID가 충돌하지 않고 게시물 코드가 같을 때만 연결합니다. 직전 노출은 클릭 시점 이전 또는 같은 시각입니다. 기록 기간이 달라 클릭률을 추정하지 않습니다.");
  const advertisers=groups(shows,r=>r.owner()||"미확인");
  table(t,"광고 소유자별 반복 노출",["소유자","노출","비중(%)","고유 광고 ID","클릭과 연결된 노출","첫날","마지막 날"],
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
export function adLists(t:Topic,rows:Fact[]) {
  const lists=rows.filter(r=>r.key==="advertisers_using_your_activity_or_information")
    .flatMap(r=>r.fields.filter(f=>Array.isArray(f.node.vec)).map((f,i)=>({
      r,name:f.key,code:"목록 "+(i+1),values:array(f.node.vec).map(n=>text(n.value))})));
  const entries=lists.flatMap((l,i)=>l.values.filter(Boolean).map(v=>({v,i,ref:l.r.ref})));
  const byName=groups(entries,e=>normalized(e.v));
  const overlap=Array.from(byName.values()).filter(v=>new Set(v.map(e=>e.i)).size>1);
  if (lists.length) {
    t.notes.push("광고주 이름을 정리한 뒤 여러 목록에 함께 나타난 이름은 "+overlap.length+"개입니다. 같은 이름의 추가 기록 "+(entries.length-byName.size)+"건에는 같은 목록 안에서의 반복도 포함됩니다.");
    metric(t,"목록 항목",sum(lists.map(l=>l.values.length)),"개");
    metric(t,"서로 다른 광고주명",byName.size,"개");
    metric(t,"여러 목록에 등장",overlap.length,"개");
    metric(t,"같은 이름의 추가 항목",entries.length-byName.size,"개");
  }
  table(t,"광고주 목록별 중복",["목록","항목","고유 이름","다른 목록과 공통","목록 안 중복","등록 근거"],
    lists.map((l,i)=>{
      const values=l.values.filter(Boolean),set=new Set(values.map(normalized));
      return line([l.code,l.values.length,set.size,overlap.filter(entries=>entries.some(v=>v.i===i)).length,values.length-set.size,l.name],l.r.ref);
    }),"앞뒤 공백·유니코드 표기·대소문자를 통일한 이름 기준입니다. 같은 회사인지 또는 실제로 광고를 보았는지는 판단하지 않습니다.",1);
  table(t,"광고주별 목록 비교",["광고주명","전체 등장","목록 수",...lists.map(l=>l.code)],
    Array.from(byName.values(),vs=>line([vs[0].v,vs.length,new Set(vs.map(v=>v.i)).size,...lists.map((l,i)=>vs.filter(v=>v.i===i).length)],vs[0].ref))
      .sort((a,b)=>Number(b.cells[2])-Number(a.cells[2])||Number(b.cells[1])-Number(a.cells[1])),
    "각 목록 열은 그 이름이 해당 목록에 나타난 횟수입니다.",1);
  const categories=rows.filter(r=>r.key==="other_categories_used_to_reach_you").flatMap(r=>r.fields.map(f=>f.text).filter(Boolean));
  const less=rows.filter(r=>r.key==="see_less_topics");
  const reduced=less.map(r=>r.fields.find(f=>f.node.title)?.key || r.value("이름"));
  table(t,"광고 타기팅과 주제 선택",["주제","타기팅 분류","덜 보기 선택"],
    Array.from(new Set([...categories,...reduced].filter(Boolean)),name=>line([name,categories.includes(name)?"포함":"—",reduced.includes(name)?"포함":"—"])),
    "내보내기에 기재된 명칭이 같은 경우만 대조합니다. 관심사를 추론하지 않습니다.");
  const preferences=rows.filter(r=>r.key==="ad_preferences");
  const events=preferences.flatMap(r=>r.fields.filter(f=>f.key && Array.isArray(f.node.dict) && !f.context)
    .flatMap(f=>array(f.node.dict).map(node=>({r,name:f.key,node,date:Number(array(node.dict).find(d=>d.label==="생성 시간")?.timestamp_value)*1000}))));
  table(t,"숨김과 광고 동의 변경",["생성 시각","종류","이벤트·관리 유형","광고주 또는 제목","이전","이후"],
    events.sort((a,b)=>b.date-a.date).map(({r,name,node,date})=>line([time(date),name,dictValue(node,"이벤트")||dictValue(node,"광고 관리 유형"),
      dictValue(node,"광고주")||dictValue(node,"광고 제목"),dictValue(node,"이전 동의 상태"),dictValue(node,"새로운 동의 상태")],r.ref)),
    "이벤트 시각이 없는 항목은 시각을 비워 둡니다.");
  table(t,"광고 설정과 업데이트",["항목","값","시각"],
    [...preferences,...less].flatMap(r=>r.fields.filter(f=>!f.context && ("value" in f.node||f.time)).map(f=>
      line([r.key==="see_less_topics"?"덜 보기 · "+(r.fields.find(v=>v.node.title)?.key||"주제 미상"):f.key,f.text,time(f.time)],r.ref))));
}
