import { type Source, type Scalar, type Column, type Origin, coverage } from "./fields.ts";
import { type Topic, type Line, type Cell, line, topic, table, dist, metric, pct, host, hour, month, time, lengths, median, mean, numeric, freq, words, sum, fmt } from "./core.ts";
import type { Report } from "../model.ts";

export type Selection={column:Column;file:number};
export function fieldsOf(sources:Source[]) {
  const groups=new Map<string,Selection[]>();
  for (const source of sources) for (const column of source.columns) {
    const id=[column.empty||"",column.path].join("|");
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id)!.push({column,file:source.file});
  }
  return Array.from(groups.values()).map(parts=>{
    const {name,path,key,empty}=parts[0].column;
    return {name,path,key,empty,parts,count:sum(parts.map(v=>v.column.values.length))};
  }).sort((a,b)=>b.count-a.count || a.name.localeCompare(b.name,"ko"));
}
export function referenceSummary(refs:Line[]) {
  const external=refs.filter(r=>r.media===undefined && r.cells[0]==="외부 주소").length;
  const found=refs.filter(r=>r.media!==undefined).length;
  const local=refs.length-external;
  const parts=[];
  if (local) parts.push("내부 첨부 경로 "+fmt(local)+"건 중 "+fmt(found)+"건이 ZIP 파일과 연결됐습니다.");
  if (local>found) parts.push("내부 경로 "+fmt(local-found)+"건은 일치하는 파일이 없습니다.");
  if (external) parts.push("외부 주소 "+fmt(external)+"건은 별도로 집계하고 내용을 내려받지 않았습니다.");
  return parts.join(" ");
}
export function audit(report:Report) {
  const {files,details:{sources,topics,failures}}=report;
  const json=files.filter(f=>/\.json$/i.test(f.path));
  const attachments=files.filter(f=>f.type!=="기록");
  const assigned=new Set(topics.flatMap(t=>t.files));
  const evaluated=sources.map(s=>({...coverage(s),id:s.file}));
  const expected=sum(sources.map(v=>v.expected)),observed=sum(evaluated.map(v=>v.values));
  const containers=sum(sources.map(v=>v.containers)),empty=sum(evaluated.map(v=>v.empty));
  const checked=evaluated.filter(v=>v.complete).length;
  const specialized=sources.filter(s=>assigned.has(s.file)).length;
  const bad=files.filter(f=>!["기록 분석","첨부 분석"].includes(f.status));
  const measured=attachments.filter(f=>f.detail && !f.detail.note).length;
  const kinds=new Set(sources.map(s=>s.kind)).size;
  return {expected,observed,containers,empty,assigned,checked,specialized,bad,measured,kinds,json:json.length,
    attachments:attachments.length,failures,
    complete:!!json.length && checked===json.length && !json.some(f=>f.status==="읽기 오류"||f.status==="암호화됨")};
}

const missing=(v:Scalar)=>v===null || typeof v==="string" && v.trim()==="";
const asText=(v:Scalar)=>v===null?"null":typeof v==="boolean"?v?"참":"거짓":v===""?'""':String(v);
const type=(v:Scalar)=>v===null?"null":typeof v==="boolean"?"논리":typeof v==="number"?"숫자":"문자";
const bools=new Map([["true","참"],["false","거짓"],["참","참"],["거짓","거짓"],["yes","예"],["no","아니요"]]);
function numberStats(t:Topic,a:number[],unit:string) {
  if (!a.length) return;
  const sorted=a.slice().sort((a,b)=>a-b);
  const avg=mean(a)!;
  const q=(p:number)=>sorted[Math.floor((sorted.length-1)*p)];
  table(t,"수치 분포"+unit,["표본","최소","하위 25%","중앙값","평균","상위 25% 경계","최대","표준편차","0인 값"],
    [line([a.length,sorted[0],q(.25),median(a),avg,q(.75),sorted.at(-1)!,Math.sqrt(a.reduce((s,v)=>s+(v-avg)**2,0)/a.length),a.filter(v=>v===0).length])],
    "빈 값은 제외합니다. 사분위 경계는 정렬된 표본에서 해당 위치를 내림해 고릅니다. 표준편차는 전체 표본 기준입니다.");
  if (a.length<2 || sorted[0]===sorted.at(-1)) return;
  const width=(sorted.at(-1)!-sorted[0])/8;
  if (!Number.isFinite(width) || !width) return;
  const bins=Array<number>(8).fill(0);
  for (const n of a) bins[Math.min(7,Math.floor((n-sorted[0])/width))]++;
  table(t,"구간별 분포",["이상","미만 · 마지막 포함","개수","비중(%)"],
    bins.map((n,i)=>line([sorted[0]+i*width,sorted[0]+(i+1)*width,n,pct(n,a.length)])),"",2);
}

// A profile is evaluated only when a field is selected. The compressed report keeps
// every occurrence; neither high-cardinality columns nor infrequent values are sampled.
export function distribution(parts:Selection[],fileNames:string[]) {
  const column=parts[0].column;
  const t=topic("field",column.name,"",[]);
  const distinct=new Map<Scalar,{n:number;ref:Origin}>();
  const valid:Exclude<Scalar,null>[]=[];
  const byType=new Map<string,number>();
  let total=0,blank=0,represented=0;
  for (const {column:c,file} of parts) {
    let previous=-1;
    c.values.forEach((v,i)=>{
      total++;
      if (previous!==c.rows[i]) {previous=c.rows[i];represented++;}
      const entry=distinct.get(v);
      if (!entry) distinct.set(v,{n:1,ref:[file,c.rows[i]]});
      else entry.n++;
      const key=c.empty||type(v);
      byType.set(key,(byType.get(key)||0)+1);
      if (missing(v)) blank++;
      else if (v!==null) valid.push(v);
    });
  }
  const different=Array.from(distinct.keys()).filter(v=>!missing(v)).length;
  metric(t,column.empty?"빈 구조":"전체 값",total,"개");
  metric(t,"포함된 원본 항목",represented,"개");
  if (!column.empty) {
    metric(t,"빈 문자열·null",blank,"개");
    metric(t,"고유한 유효 값",different,"개");
  }
  const stamp=/^(timestamp(_ms|_value)?|creation_timestamp|created_at|updated_at)$/i.test(column.key);
  const ms=(v:Scalar)=>Number(v)*(column.key==="timestamp_ms"?1:1000);
  const sample=valid.map(asText);
  const urls=sample.map(host).filter(Boolean);
  const numericData=valid.map(numeric).filter(v=>v!==null);
  const discrete=/ID\b|식별자|전화번호|우편번호|phone|포트|port\b|계정 번호|쿠키|cookie|code\b|코드|비밀번호|password|token|사용자 이름|username|기기 번호/i.test(column.name);
  if (stamp && valid.length) {
    const times=valid.map(ms).filter(v=>time(v)).sort((a,b)=>a-b);
    const dates=times.map(v=>time(v,10));
    table(t,"시간 범위",["가장 이른 시각","가장 늦은 시각","확인한 날짜 수","유효 시각","해석 제외"],
      [line([time(times[0]),time(times.at(-1)!),new Set(dates).size,times.length,total-times.length])],"한국 시간입니다. 0과 잘못된 시각은 원본 값 목록에만 남깁니다.");
    dist(t,"월별 분포","월",times.map(month));
    dist(t,"시간대별 분포","시간",times.map(v=>hour(v)+"시"));
    dist(t,"요일별 분포","요일",times.map(v=>"일월화수목금토"[new Date(v+32400000).getUTCDay()]+"요일"));
  } else if (urls.length) {
    dist(t,"도메인별 분포","도메인",urls,"정상적인 HTTP·HTTPS 주소만 집계합니다. 외부 페이지에 접속하지 않습니다.");
  } else if (column.key==="uri") {
    dist(t,"경로의 파일 형식","확장자",sample.map(v=>v.split("/").at(-1)!.match(/\.([a-z\d]+)$/i)?.[1].toLowerCase()||"없음"));
  } else if (valid.length && sample.every(v=>bools.has(v.toLowerCase()))) {
    dist(t,"상태 비중","상태",sample.map(v=>bools.get(v.toLowerCase())!));
  } else if (!discrete && valid.length && numericData.length===valid.length &&
      (sample.every(s=>s.endsWith("%")) || sample.every(s=>!s.endsWith("%")))) {
    numberStats(t,numericData,sample[0]?.endsWith("%")?" (%)":"");
  } else if (sample.length && sample.some(s=>s.length>0)) {
    const sizes=sample.map(lengths);
    table(t,"문자열 특성",["길이 중앙값","평균 길이","최장 길이","중복 등장","고유 값 비중(%)"],
      [line([median(sizes),mean(sizes),sizes.reduce((m,n)=>Math.max(m,n),0),sample.length-different,pct(different,sample.length)])],
      "중복 등장은 유효 값에서 각 값의 첫 등장을 뺀 횟수입니다. 공백을 포함한 유니코드 코드 포인트 기준입니다.");
    if (!discrete && /본문|공유 문구|댓글|캡션|설명|질문|답변|검색어|메시지 내용/.test(column.name) && !["label","title"].includes(column.key))
      dist(t,"단어 분포","단어",sample.flatMap(words),"URL과 기호를 제외한 두 글자 이상 연속된 글자 기준입니다.",true);
  }
  const kind=(v:Scalar)=>column.empty||type(v);
  const render=(v:Scalar)=>column.empty || asText(v);
  if (!column.empty) table(t,"값별 빈도",["값","유형","횟수","비중(%)",...(stamp?["한국 시간"]:[])],
    Array.from(distinct,([v,entry])=>line([render(v),kind(v),entry.n,pct(entry.n,total),...(stamp?[time(ms(v))]:[])],entry.ref))
      .sort((a,b)=>Number(b.cells[2])-Number(a.cells[2])),
    "전체 값 기준입니다. 원본은 해당 값이 처음 등장한 항목으로 연결됩니다. 같은 값의 다른 기록은 ‘모든 출현 위치’에서 확인하세요.",2,true);
  table(t,"모든 출현 위치",["값","유형","파일","항목 번호",...(stamp?["한국 시간"]:[])],
    parts.flatMap(({column:c,file})=>c.values.map((v,i)=>line([render(v),kind(v),fileNames[file],c.rows[i]+1,
      ...(stamp?[time(ms(v))]:[])],[file,c.rows[i]]))),
    "같은 항목 안에 반복된 값도 모두 표시합니다. 항목 번호는 활동 내역의 원본 순서 기준입니다.",undefined,!column.empty);
  return {t,types:Array.from(byType,([k,n])=>k+" "+fmt(n)+"개").join(" · ")};
}
