import { array, day, fmt, hour, line, mapped, mean, median, metric, numeric, pct, ratio, sum, table, text, time, groups, type Fact, type Topic, type Cell } from "./core.ts";

export const storyKeys = ["도달한 계정","노출","탐색","앞으로","뒤로","다른 계정 스토리로 이동","종료","공유","답장","공감","프로필 방문"];
const short = ["도달","노출","탐색","앞으로","뒤로","다른 계정","종료","공유","답장","공감","프로필 방문"];
const english = ["Accounts reached","Impressions","Navigation","Forward","Back","Next story","Exited","Shares","Replies","Likes","Profile visits"];

export function storyInsights(t:Topic,rows:Fact[],files:Map<string,number>,published:Set<string>) {
  const stories = rows.map(r=>{
    const thumbnail:any=Object.values(r.raw.media_map_data||{})[0] || {};
    const path=text(thumbnail.uri);
    const values=storyKeys.map((key,i)=>numeric(r.value(key,english[i])));
    const meta=thumbnail.media_metadata;
    const type=meta?.video_metadata || /\.(mp4|mov)$/i.test(path) ? "영상" :
      meta?.photo_metadata || path ? "사진" : "미확인";
    const exif=array((meta?.video_metadata||meta?.photo_metadata)?.exif_data)[0];
    const source=text(exif?.source_type) || "출처 미상";
    const [reach,,nav,,,,exits,shares,replies,likes,visits]=values;
    const reactions=shares!==null && replies!==null && likes!==null ? shares+replies+likes : null;
    return {r,path,values,type,source,reach,exits,nav,visits,reactions,
      exitShare:pct(exits,nav),visitRate:pct(visits,reach)};
  }).sort((a,b)=>b.r.time-a.r.time);
  const columns=storyKeys.map((_,i)=>stories.map(s=>s.values[i]).filter(v=>v!==null));
  if (columns[0].length) {
    t.notes.push("스토리당 도달 계정 수의 중앙값은 "+fmt(median(columns[0])!)+"개입니다.");
    const formats=Array.from(groups(stories.filter(s=>s.reach!==null),s=>s.type),([k,v])=>
      k+" "+v.length+"개는 평균 "+fmt(mean(v.map(s=>s.reach!))!)+"계정");
    if (formats.length>1) t.notes.push(formats.join(", ")+"에 도달했습니다.");
  }
  metric(t,"스토리",stories.length,"개");
  metric(t,"평균 도달",mean(columns[0]),"계정");
  const navigation=columns[2];
  if (navigation.length) {
    const totalNavigation=sum(navigation);
    metric(t,"전체 탐색",totalNavigation,"회");
    const actions=["내 다음 스토리로 이동","내 이전 스토리로 이동","다른 계정의 스토리로 이동","스토리 시청 종료"];
    const breakdown=actions.map((name,i)=>{
      const rows=stories.filter(s=>s.nav!==null && s.values[i+3]!==null);
      const count=rows.length?sum(rows.map(s=>s.values[i+3]!)):null;
      const total=rows.length?sum(rows.map(s=>s.nav!)):null;
      return line([name,count,pct(count,total),total]);
    });
    const partial=breakdown.some(row=>row.cells[3]!==totalNavigation);
    const headers=["행동","횟수","탐색 중 비중(%)"];
    if (partial) headers.push("기준 탐색 횟수");
    else breakdown.forEach(row=>row.cells.pop());
    table(t,"스토리 탐색 행동",headers,breakdown,
      "비중은 각 행동 횟수를 탐색 횟수로 나눈 값입니다."+(partial?" 일부 기록이 없어 행동별로 두 값이 모두 있는 스토리만 계산했습니다.":""),2);
  }
  table(t,"지표별 분포",["지표","값 있음","미제공","합계","평균","중앙값","최대","최대 기록일"],columns.map((a,i)=>{
    const top=stories.filter(s=>s.values[i]!==null).sort((a,b)=>b.values[i]!-a.values[i]!)[0];
    return line([storyKeys[i],a.length,stories.length-a.length,a.length?sum(a):null,mean(a),median(a),top?.values[i]??null,top?day(top.r.time):null],top?.r.ref);
  }),"스토리마다 값이 있는 항목만 계산합니다. 0은 포함하고 미제공은 제외합니다. 도달 합계에는 같은 계정이 여러 번 포함될 수 있습니다. 원본은 최댓값을 기록한 스토리 중 가장 최근 항목입니다.");
  const compare=(title:string,header:string,by:(s:typeof stories[number])=>string)=>{
    const lines=Array.from(groups(stories,by),([key,items])=>{
      const take=(i:number)=>items.map(s=>s.values[i]).filter(n=>n!==null);
      const valid=items.filter(s=>s.exits!==null && s.nav!==null && s.nav>0);
      return line([key,items.length,take(0).length,mean(take(0)),median(take(0)),mean(take(1)),
        pct(sum(valid.map(s=>s.exits!)),sum(valid.map(s=>s.nav!))),mean(take(8)),mean(take(10))]);
    }).sort((a,b)=>Number(b.cells[3]??-1)-Number(a.cells[3]??-1));
    table(t,title,[header,"스토리","도달 표본","평균 도달","도달 중앙값","평균 노출","종료 비중(%)","평균 답장","평균 방문"],lines,
      "종료 비중은 종료와 탐색이 모두 있는 스토리의 종료 합계를 탐색 합계로 나눈 값입니다. 시청자 이탈 확률을 뜻하지 않습니다.",3);
  };
  compare("미디어별 성과","유형",s=>s.type);
  compare("게시 시간대별 성과","시간대",s=>hour(s.r.time)?hour(s.r.time)+"시":"미상");
  compare("촬영 출처별 성과","출처",s=>s.source);
  const matched=stories.filter(s=>published.has(s.path)).length;
  table(t,"스토리별 성과",["게시 시각","유형","종료 비중(%)","도달 대비 방문(%)","반응 합계",...short,"출처"],
    stories.map(s=>({...line([time(s.r.time),s.type,s.exitShare,s.visitRate,s.reactions,...s.values,s.source],s.r.ref),media:files.get(s.path)})),
    "파일 경로로 게시 기록과 "+fmt(matched)+"개 연결했습니다. 반응 합계는 공유·답장·공감이 모두 제공된 경우만 표시합니다. 방문은 반복될 수 있습니다. 다른 계정은 다른 계정의 스토리로 이동한 횟수입니다.");
}
function breakdown(value:string) {
  const parts: [string,number][]=[];
  for (const match of value.matchAll(/(?:^|,\s*)([^:]+):\s*([\d.]+)%/g)) {
    const n=numeric(match[2]);
    if (n!==null) parts.push([match[1].trim(),n]);
  }
  return parts;
}
export function creator(t:Topic,rows:Fact[],entries:{lastModDate:Date}[]=[]) {
  let inferred=false;
  function dated(r:Fact,value:string) {
    const stamp=entries[r.source.file]?.lastModDate;
    return value.replace(/(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일\s*[-~–]\s*(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일/g,
      (raw,y1,m1,d1,y2,m2,d2)=>{
        const end=Number(m2)*100+Number(d2);
        const rollover=Number(m1)*100+Number(d1)>end?1:0;
        let year=Number(y2) || Number(y1)+rollover;
        if (!year) {
          if (!stamp || !(stamp.getFullYear()>1980)) return raw;
          year=stamp.getFullYear();
          if (end>(stamp.getMonth()+1)*100+stamp.getDate()) year--;
          inferred=true;
        }
        return (y1||year-rollover)+"년 "+m1+"월 "+d1+"일 ~ "+year+"년 "+m2+"월 "+d2+"일";
      });
  }
  const latest = (key:string) => rows.find(r=>r.key===key);
  const audience=latest("audience_insights"), reach=latest("profiles_reached"), content=latest("content_interactions");
  const following=numeric(audience?.value("팔로우")),lost=numeric(audience?.value("팔로우 취소"));
  const accounts=numeric(reach?.value("도달한 계정")), exposure=numeric(reach?.value("노출"));
  const interactions=numeric(content?.value("콘텐츠 상호 작용")),engaged=numeric(content?.value("참여한 계정"));
  const period=(item:Fact)=>dated(item,item.value("기간","Period")||"");
  if (audience && following!==null && lost!==null) t.notes.push((period(audience)||"인사이트 집계 기간")+" 팔로우 "+fmt(following)+"건 · 팔로우 취소 "+fmt(lost)+"건");
  if (accounts && engaged!==null && reach && content && period(reach) && period(reach)===period(content)) {
    const dates=period(reach).replace(/^(\d{4}년) (.+) ~ \1 /,"$1 $2 ~ ");
    const when=dates.includes(" ~ ")?dates.replace(" ~ ","부터 ")+"까지":dates;
    t.notes.push(when+" 내 콘텐츠를 본 "+fmt(accounts)+"개 계정 중 "+fmt(engaged)+"개 계정("+fmt(pct(engaged,accounts)!)+"%)이 좋아요, 댓글, 공유 등의 반응을 보였습니다.");
  }
  if (audience) metric(t,"팔로워 순증",following!==null && lost!==null ? following-lost : null,"명");
  const reachLabel="내 콘텐츠를 본 계정 수";
  if (reach) {
    metric(t,reachLabel,accounts,"개");
    metric(t,"계정당 평균 노출 횟수",ratio(exposure,accounts),"회");
  }
  if (content) metric(t,"반응한 계정당 평균 반응 횟수",ratio(interactions,engaged),"회");
  for (const r of rows) {
    const data=mapped(r).map(f=>({...f,value:dated(r,f.value)})), window=period(r);
    const prefix=window ? " · "+window : "";
    const values=data.filter(f=>f.key!=="기간" && f.key!=="Period" && !f.key.includes("델타") && !breakdown(f.value).length && !/요일 팔로워 활동/.test(f.key));
    const used=new Set<string>();
    const lines=values.map(f=>{
      const delta=data.find(d=>d.key===f.key+" 델타" || (f.key==="릴스 상호 작용" && d.key==="릴스 반응 델타"));
      if (delta) used.add(delta.key);
      const change=delta?.value.match(/[+-]?[\d,]+(?:\.\d+)?%/)?.[0];
      const label=f.key==="도달한 계정"?reachLabel:f.key;
      return line([label,f.value||null,change||null,delta?.value||null],r.ref);
    });
    for (const f of data.filter(f=>f.key.includes("델타") && !used.has(f.key)))
      lines.push(line([f.key,null,null,f.value],r.ref));
    table(t,r.name+prefix,["지표","값","증감률","비교 기준과 증감 내용"],lines,
      "기간은 내보내기에 적힌 범위입니다. 증감률은 플랫폼에서 제공한 값입니다. 집계 기간이 다른 개별 기록과 합산하지 않습니다.");
    const activity=data.filter(f=>/요일 팔로워 활동/.test(f.key) && numeric(f.value)!==null);
    const avg=mean(activity.map(f=>numeric(f.value)!));
    if (avg!==null) table(t,"요일별 팔로워 활동"+prefix,["요일","활동 값","요일 평균과 차이"],
      activity.map(f=>line([f.key.slice(0,3),numeric(f.value),numeric(f.value)!-avg],r.ref)),
      "내보내기의 요일별 활동 값과 제공된 요일 평균("+fmt(avg)+")을 비교합니다.",1);
    const segments=data.flatMap(f=>breakdown(f.value).map(([name,value])=>({group:f.key,name,value})));
    const age=segments.filter(s=>s.group.includes("연령별"));
    if (age.length) {
      const cohorts=Array.from(new Set(age.map(s=>s.group)));
      table(t,"연령대별 팔로워 구성"+prefix,["연령대",...cohorts.map(s=>s.split(" 연령별")[0]+"(%)")],
        Array.from(groups(age,a=>a.name),([name,values])=>line([name,...cohorts.map(c=>values.find(v=>v.group===c)?.value??null)],r.ref)),
        "각 열은 해당 집단 안에서의 구성비입니다. 표본 수가 없어 인원으로 환산하지 않습니다.",1);
    }
    for (const [key,items] of groups(segments.filter(s=>!s.group.includes("연령별")),s=>s.group))
      table(t,key+prefix,["분류","비율(%)"],items.sort((a,b)=>b.value-a.value).map(s=>line([s.name,s.value],r.ref)),
        "제공된 항목의 비율만 표시합니다. 일부 항목 생략과 반올림으로 합계는 100%와 다를 수 있습니다.",1);
    if (r.key==="content_interactions" && numeric(r.value("콘텐츠 상호 작용"))!==null) {
      const items=["게시물 반응","스토리 반응","동영상 반응","릴스 상호 작용","라이브 방송 반응"];
      table(t,"콘텐츠 유형별 참여 비중"+prefix,["유형","상호 작용","전체 대비(%)"],items.map(key=>{
        const value=numeric(r.value(key));
        return line([key,value,pct(value,numeric(r.value("콘텐츠 상호 작용")))],r.ref);
      }),"스토리 답장·공유는 하위 기록이므로 다시 더하지 않습니다.",1);
    }
  }
  if (inferred) t.notes.push("원본에 없는 연도는 ZIP 안의 인사이트 파일 수정일을 기준으로 추정했습니다.");
}
