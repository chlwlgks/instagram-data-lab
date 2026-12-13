import { label } from "../catalog.ts";
import { decoded, timestamp, type Item, type Social } from "../model.ts";
import { messageDirection } from "../dmStats.ts";
import { contentID, viewKeys } from "./content.ts";
import { day, fmt, groups, line, median, metric, numeric, pct, table, text, time, url, type Data, type Fact, type Line, type Topic } from "./core.ts";
import { isObject } from "./fields.ts";

const views = [...viewKeys, "threads/threads_viewed", "ads_viewed"];
export const overlapKeys = views;
const signature = (r:Fact) => r.time>0 && url(r.link()) ? JSON.stringify([r.time,r.link()]) : "";
const route = (r:Fact) => {
  const u=url(r.link());
  if (!u) return "주소 없음";
  if (!/(^|\.)instagram\.com$/.test(u.hostname)) return "Instagram 외부";
  const key=u.pathname.split("/")[1];
  return key==="p" ? "게시물 주소" : key==="reel"||key==="reels" ? "릴스 주소" :
    key==="stories" ? "스토리 주소" : "기타 주소";
};

// Duplicate keys can occur more than once on either side. Each occurrence pairs at most once per comparison.
export function matchViews(left:Fact[],right:Fact[]) {
  const a=groups(left,signature),b=groups(right,signature);
  const matches:[Fact,Fact][]=[];
  for (const [key,list] of a) {
    if (!key) continue;
    const other=b.get(key)||[];
    for (let i=0;i<Math.min(list.length,other.length);i++) matches.push([list[i],other[i]]);
  }
  return matches;
}

export function crossChecks(t:Topic,rows:Fact[],chats:Data[],social:Social,paths:string[]) {
  const sources=groups(rows.filter(v=>views.includes(v.key)),v=>v.key);
  const pairs:Line[]=[], refs:Line[]=[];
  const keys=views.filter(k=>sources.has(k));
  for (const [i,key] of keys.entries()) for (const other of keys.slice(i+1)) {
    const a=sources.get(key)!,b=sources.get(other)!;
    const matched=matchViews(a,b);
    const urls=new Set(a.map(r=>r.link()).filter(Boolean));
    const intersection=new Set(b.map(r=>r.link()).filter(u=>urls.has(u)));
    pairs.push(line([label(key),label(other),a.length,b.length,matched.length,pct(matched.length,b.length),intersection.size]));
    for (const [left,right] of matched) {
      for (const [r,s] of [[left,right],[right,left]]) {
        refs.push(line([time(r.time),r.name,s.name,r.link()],r.ref));
      }
    }
  }
  const story=sources.get("stories_viewed")||[];
  const alternate=story.filter(s=>route(s)==="릴스 주소");
  const matched=(a:string,b:string)=>matchViews(sources.get(a)||[],sources.get(b)||[]).length;
  const threadMatch=matched("posts_viewed","threads/threads_viewed");
  const adMatch=matched("videos_watched","ads_viewed");
  if (sources.has("threads/threads_viewed") && sources.has("posts_viewed")) {
    metric(t,"두 게시물 목록의 일치",threadMatch,"쌍");
    t.notes.push("Threads 폴더의 게시물 조회 "+fmt(sources.get("threads/threads_viewed")!.length)+"건 중 "+fmt(threadMatch)+"건은 Instagram 게시물 조회와 주소와 시각이 같습니다. 두 목록을 별개 조회로 더하지 않습니다.");
  }
  if (sources.has("ads_viewed") && sources.has("videos_watched")) {
    metric(t,"시청·광고 노출 일치",adMatch,"쌍");
    t.notes.push("영상 시청 "+fmt(sources.get("videos_watched")!.length)+"건 중 "+fmt(adMatch)+"건에 같은 주소와 시각의 광고 노출 기록이 있습니다. 영상과 광고가 서로 다른 이용 시간이라는 보장은 없습니다.");
  }
  if (story.length) {
    metric(t,"스토리 조회 중 릴스 주소",alternate.length,"건");
    if (alternate.length) t.notes.push("스토리 조회로 분류된 "+fmt(story.length)+"건 중 "+fmt(alternate.length)+"건의 링크가 릴스입니다. 원본 분류를 유지하되 스토리 시청 여부나 반응률을 이 링크만으로 추정하지 않습니다.");
  }
  table(t,"목록 간 중복 가능성",["기록 A","기록 B","A 건수","B 건수","주소·시각 일치","B 중 일치(%)","공통 URL 수"],
    pairs.sort((a,b)=>Number(b.cells[4])-Number(a.cells[4])),
    "같은 시각에 같은 URL이 나온 경우 한 건씩 짝짓습니다. 공통 URL 수는 시각을 무시한 고유 주소 수입니다. 중복 가능성을 보여 주며 원본은 삭제하지 않습니다.",4);
  table(t,"파일 분류와 실제 주소",["기록","주소 유형","건수","해당 기록 중 비중(%)"],
    Array.from(sources,([key,items])=>Array.from(groups(items,route),([name,list])=>
      line([label(key),name,list.length,pct(list.length,items.length)],list[0].ref))).flat(),
    "어떤 화면에서 보았는지는 URL만으로 확정할 수 없습니다. 원본은 해당 조합의 첫 번째 예시입니다.",2);
  table(t,"일치한 두 원본",["시각","원본 분류","같이 나타난 분류","주소"],refs,
    "한 쌍의 원본을 각각 열 수 있도록 두 행으로 표시합니다.",undefined,true);

  t.files.push(...chats.map(c=>c.source.file));
  const owners=new Set(social.ownerNames);
  const viewed=groups(rows.filter(r=>viewKeys.includes(r.key)&&r.time>0),r=>contentID(r.link()));
  for (const list of viewed.values()) list.sort((a,b)=>a.time-b.time);
  const links:Line[]=[];
  let outbound=0,after=0;
  const intervals:number[]=[];
  const summary=new Map<string,number[]>();
  for (const chat of chats) {
    const id=paths[chat.source.file].split("/").slice(0,-1).join("/");
    chat.items.forEach((m,row)=>{
      if (!isObject(m) || !isObject(m.share)) return;
      const code=contentID(decoded(m.share.link)), sent=timestamp(m);
      const direction=messageDirection(decoded(m.sender_name),owners);
      const key=direction==="sent"?"발신":direction==="received"?"수신":"방향 미확인";
      const stats=summary.get(key)||[0,0,0,0];
      summary.set(key,stats);
      stats[0]++;
      if (direction==="sent") outbound++;
      if (!code || !sent) return;
      stats[1]++;
      const seen=viewed.get(code)||[];
      if (!seen.length) return;
      stats[2]++;
      let lo=0,hi=seen.length;
      while (lo<hi) {
        const mid=Math.floor((lo+hi)/2);
        if (seen[mid].time<=sent) lo=mid+1;
        else hi=mid;
      }
      const previous=seen[lo-1],next=seen[lo];
      if (previous) {
        stats[3]++;
        if (direction==="sent") {after++;intervals.push((sent-previous.time)/60_000);}
      }
      links.push({...line([key,time(sent),code,seen.length,previous?.name||null,
        previous?(sent-previous.time)/60000:null,next?(next.time-sent)/60000:null],[chat.source.file,row]),room:id});
    });
  }
  if (outbound) {
    metric(t,"조회가 앞선 발신 공유",after,"건");
    t.notes.push("내가 보낸 공유 메시지 "+fmt(outbound)+"건 중 "+fmt(after)+"건은 같은 콘텐츠의 조회가 공유 시각 이전 또는 같은 시각에 남아 있습니다."+
      (intervals.length?" 직전 조회와 공유의 간격 중앙값은 "+fmt(median(intervals)!*60)+"초입니다.":"")+" 조회 이력이 짧아 전체 공유율로 볼 수 없습니다.");
  }
  table(t,"콘텐츠 조회와 DM 공유",["방향","전체 공유","코드·시각 확인","조회와 코드 일치","직전 조회 확인"],
    Array.from(summary,([k,v])=>line([k,...v])),"Instagram 콘텐츠 코드가 같은 경우만 연결합니다. 조회 기록이 없는 공유도 전체에 포함합니다.");
  table(t,"공유 전후 가장 가까운 조회",["방향","공유 시각","코드","일치한 조회","직전 분류","이전 간격(분)","이후 간격(분)"],
    links,"조회와 공유의 순서만 비교하며 누가 먼저 콘텐츠를 발견했는지는 알 수 없습니다.",undefined,true);
}

export function photoComparison(t:Topic,rows:Fact[],fileIndex:Map<string,number>,files:Item[]) {
  const pairs=rows.flatMap(r=>{
    const picture=Object.values(r.raw.media_map_data||{}).find(isObject);
    const index=fileIndex.get(text(picture?.uri));
    if (index===undefined || files[index].type!=="사진") return [];
    const detail=files[index].detail;
    const reach=numeric(r.value("도달한 계정","Accounts reached"));
    if (reach===null || detail?.brightness===undefined) return [];
    return [{r,index,brightness:detail.brightness,reach,contrast:detail.contrast}];
  });
  if (!pairs.length) return;
  const mid=median(pairs.map(v=>v.brightness))!;
  const split=Array.from(groups(pairs,v=>v.brightness<mid?"중앙값 미만":"중앙값 이상"),([k,values])=>{
    const dates=values.map(v=>day(v.r.time)).filter(Boolean).sort();
    return line([k,values.length,median(values.map(v=>v.brightness)),median(values.map(v=>v.reach)),dates[0]||null,dates.at(-1)||null]);
  }).sort((a,b)=>Number(a.cells[2])-Number(b.cells[2]));
  table(t,"사진 밝기와 도달",["밝기 구간","표본","밝기 중앙값(%)","도달 중앙값","첫날","마지막 날"],split,
    "사진 파일 경로가 일치하고 도달 값이 있는 스토리만 모아 표본 밝기 중앙값으로 나눴습니다. 게시 시기와 팔로워 수가 달라 인과관계는 알 수 없습니다.",3);
  if (split.length===2 && split.every(s=>Number(s.cells[1])>=3))
    t.notes.push("사진과 도달을 연결한 "+pairs.length+"개에서 밝기 중앙값 미만 "+split[0].cells[1]+"개의 도달 중앙값은 "+split[0].cells[3]+"계정, 나머지 "+split[1].cells[1]+"개는 "+split[1].cells[3]+"계정입니다. 촬영·게시 시기 차이도 고려해야 합니다.");
  table(t,"사진과 성과 원본",["게시일","밝기(%)","대비(%)","도달"],
    pairs.map(v=>({...line([day(v.r.time),v.brightness,v.contrast??null,v.reach],v.r.ref),media:v.index})),
    "전체 화면을 48×48로 축소한 표본입니다.",3);
}
