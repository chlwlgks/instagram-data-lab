import { fmt, type Fact, type Topic, type Cell, type Line, day, time, span, hour, line, table, groups, dist, freq, text, normalized, words, pct, mean, median, sum, metric, lengths, host, url, dateSummary, numeric, array } from "./core.ts";

export const viewKeys=["posts_viewed","videos_watched","stories_viewed"];
export const responseKeys=["likes","comments","polls","questions","quizzes","emoji_sliders","story_reaction_sticker_reactions","question_media_response"];
const viewed=(r:Fact)=>viewKeys.includes(r.key);
const feedbackKey="posts_you're_interested_or_not_interested_in";
export function contentID(link:string) {
  const u=url(link);
  if (!u || !/(^|\.)instagram\.com$/i.test(u.hostname)) return "";
  const path=u.pathname.match(/^\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([\w-]+)\/?$/);
  if (path) return "게시물 "+path[1];
  const story=u.pathname.match(/^\/stories\/[\w.]+\/(\d+)\/?$/);
  return story ? "스토리 "+story[1] : "";
}
export function byOwner(t:Topic,rows:Fact[],title:string) {
  const by=groups(rows,r=>r.owner()||"미확인"), kinds=Array.from(new Set(rows.map(r=>r.name)));
  const lines=Array.from(by,([owner,items])=>{
    const counts=groups(items,r=>r.name);
    return line([owner,items.length,new Set(items.map(r=>day(r.time)).filter(Boolean)).size,
      ...kinds.map(k=>counts.get(k)?.length||0),...span(items.map(r=>r.time))],items[0].ref);
  }).sort((a,b)=>Number(b.cells[1])-Number(a.cells[1]));
  table(t,title,["계정","전체","기록일",...kinds,"첫날","마지막 날"],lines,
    "내보내기의 소유자나 작성자 정보로 묶습니다. 같은 계정의 활동이라도 동일한 게시물이라고 가정하지 않습니다.",1);
}
export function content(t:Topic,rows:Fact[]) {
  const views=rows.filter(viewed);
  const items=rows.filter(r=>r.key!=="saved_collections");
  const ids=groups(items.filter(r=>contentID(r.link())),r=>contentID(r.link()));
  const seen=Array.from(ids.values()).filter(v=>v.some(viewed));
  const repeats=seen.filter(v=>v.filter(viewed).length>1);
  const saved=rows.filter(r=>r.key==="saved_posts");
  const liked=rows.filter(r=>r.key==="likes");
  if (views.length) {
    if (seen.length) t.notes.push("콘텐츠 코드를 확인한 "+seen.length.toLocaleString("ko-KR")+"개 중 "+repeats.length+"개("+pct(repeats.length,seen.length)!.toFixed(1)+"%)가 두 번 이상 등장했습니다. 반복 기록에는 자동 재생이나 다시 노출된 경우도 포함될 수 있습니다.");
    metric(t,"조회·시청 기록",views.length,"건");
    metric(t,"식별한 콘텐츠",seen.length,"개");
    metric(t,"2회 이상 기록",repeats.length,"개");
    metric(t,"조회와 저장이 모두 있는 콘텐츠",seen.filter(v=>v.some(r=>r.key==="saved_posts")).length,"개");
  }
  if (views.length) table(t,"유형별 반복 조회",["유형","기록","ID 확인","고유 콘텐츠","반복 기록","작성자 수","가장 잦은 시간"],
    Array.from(groups(views,r=>r.name),([name,items])=>{
      const valid=items.map(r=>contentID(r.link())).filter(Boolean), n=new Set(valid).size;
      return line([name,items.length,valid.length,n,valid.length-n,new Set(items.map(r=>r.owner()).filter(Boolean)).size,
        freq(items.map(r=>hour(r.time))).filter(([,n],i,bins)=>n===bins[0][1]).map(([k])=>k+"시").join(" · ")]);
    }),"반복 기록은 같은 유형에서 동일한 콘텐츠 ID가 처음 나온 뒤 다시 등장한 횟수입니다. 재생 시간 정보가 없으면 시청 시간은 계산하지 않습니다.",4);
  byOwner(t,items,"작성자별 조회·저장·반응");
  const tags=items.flatMap(r=>r.tags().map(tag=>({r,tag})));
  table(t,"해시태그와 활동",["해시태그","기록","작성자","조회·시청","저장","좋아요","관심도 표시","마지막 날"],
    Array.from(groups(tags,s=>s.tag),([tag,vs])=>{
      const set=vs.map(v=>v.r);
      return line(["#"+tag,set.length,new Set(set.map(r=>r.owner()).filter(Boolean)).size,set.filter(viewed).length,
        ...["saved_posts","likes",feedbackKey].map(k=>set.filter(r=>r.key===k).length),span(set.map(r=>r.time))[1]],set[0].ref);
    }).sort((a,b)=>Number(b.cells[1])-Number(a.cells[1])),"한 기록 안에서 같은 태그는 한 번만 셉니다. 별도 태그가 없는 경우 캡션의 # 표기를 이용합니다.",1);
  const detail=Array.from(ids,([id,list])=>{
    const v=list.filter(viewed), s=list.filter(r=>r.key==="saved_posts"), likes=list.filter(r=>r.key==="likes");
    const first=list[0];
    return line([id,first.owner(),v.length,s.length,likes.length,...span(list.map(r=>r.time)),list.map(r=>r.value("피드백")).filter(Boolean).join(", ")],
      (s[0]||likes[0]||first).ref);
  }).sort((a,b)=>Number(b.cells[2])-Number(a.cells[2]));
  table(t,"콘텐츠별 교차 기록",["콘텐츠 ID","작성자","조회·시청","저장","좋아요","첫날","마지막 날","피드백"],detail,
    "Instagram 게시물·릴스의 코드 또는 스토리 번호가 같은 기록만 연결합니다. 내보내기에 조회가 없더라도 실제로 보지 않았다고 판단할 수 없습니다.",2);
  const feedback=rows.filter(r=>r.key===feedbackKey || r.key==="posts_you're_not_interested_in");
  table(t,"관심도 표시 경로",["표시","화면","출처","건수","비중(%)","작성자 수"],Array.from(groups(feedback,r=>
    JSON.stringify([r.value("피드백")||r.name,r.value("화면"),r.value("출처")])),([k,list])=>
    line([...JSON.parse(k),list.length,pct(list.length,feedback.length),new Set(list.map(r=>r.owner()).filter(Boolean)).size],list[0].ref)), "",3);
  const collections=rows.filter(r=>r.key==="saved_collections");
  table(t,"컬렉션 구성",["이름","유형","공개 범위","미디어 링크","저장 목록과 일치","업데이트"],
    collections.map(r=>{
      const urls=r.fields.filter(f=>f.key==="URL" && /^(미디어|media)$/i.test(f.context)).map(f=>contentID(f.url||f.text)).filter(Boolean);
      return line([r.value("이름","Name"),r.value("유형"),r.value("공개 범위"),urls.length,
        urls.filter(id=>ids.get(id)?.some(x=>x.key==="saved_posts")).length,time(r.date("업데이트 시간"))],r.ref);
    }));
  const captions=items.map(r=>r.value("캡션","Caption")).filter(Boolean);
  dist(t,"캡션에 자주 등장한 단어","단어",captions.flatMap(v=>words(v)),"기호와 URL을 빼고 두 글자 이상 연속된 글자 단위로 셉니다. 같은 콘텐츠가 여러 기록에 있으면 각 기록을 포함합니다.",true);
  if (saved.length+liked.length+views.length) dateSummary(t,rows);
}

export function participation(t:Topic,rows:Fact[]) {
  const polls=rows.filter(r=>r.key==="polls"),comments=rows.filter(r=>r.key==="comments");
  const answers=rows.map(r=>r.value("답변","Answer")).filter(Boolean);
  const identified=rows.map(r=>r.owner()).filter(Boolean);
  const leaders=freq(identified).slice(0,5);
  if (leaders.length) t.notes.push("상대를 확인한 참여 "+fmt(identified.length)+"건 중 상위 "+leaders.length+"개 계정에 "+fmt(sum(leaders.map(v=>v[1])))+"건("+pct(sum(leaders.map(v=>v[1])),identified.length)!.toFixed(1)+"%)이 모였습니다. 상대를 특정하지 못한 "+(rows.length-identified.length)+"건은 제외했습니다.");
  metric(t,"확인된 상대",new Set(rows.map(r=>r.owner()).filter(Boolean)).size,"계정");
  metric(t,"상대 미확인",rows.filter(r=>!r.owner()).length,"건");
  if (polls.length) metric(t,"투표당 평균 선택지",mean(polls.map(r=>r.fields.filter(f=>/^옵션 \d+$/.test(f.key) && f.text).length).filter(Boolean)),"개");
  if (answers.length) metric(t,"답변 길이 중앙값",median(answers.map(lengths)),"자");
  byOwner(t,rows,"상대별 스토리 참여와 댓글");
  const voteData=polls.map(r=>{
    const options=r.fields.filter(f=>/^옵션 \d+$/.test(f.key) && f.text);
    const expires=r.date("만료 시간"),left=expires-r.time;
    return {r,options,expires,left};
  });
  table(t,"투표 형식과 만료 시점",["참여 시각","계정","설문 유형","익명","선택지 수","만료까지(분)","질문","선택지"],
    voteData.map(({r,options,left})=>line([time(r.time),r.owner(),r.value("유형"),r.value("익명 설문"),options.length||null,
      left>=0?left/60000:null,r.value("질문"),options.map(f=>f.text).join(" / ")],r.ref)),
    "옵션은 제시된 선택지입니다. 내가 선택한 답이 없는 기록에서 투표 결과를 추정하지 않습니다.");
  dist(t,"반응에 사용한 이모지","이모지",rows.flatMap(r=>r.fields.filter(f=>f.key==="이모티콘").map(f=>f.text)));
  table(t,"질문·답변·퀴즈·스티커",["종류","시각","계정","질문","답변","답변 길이","이모티콘"],
    rows.filter(r=>!["comments","polls","likes"].includes(r.key)).map(r=>line([r.name,time(r.time),r.owner(),r.value("질문"),r.value("답변"),lengths(r.value("답변"))||null,r.value("이모티콘")],r.ref)),
    "내보내기에 정답이나 점수가 없으면 퀴즈의 정답률을 계산하지 않습니다.",undefined,true);
  const commentValues=comments.map(r=>r.value("Comment","댓글")).filter(Boolean);
  table(t,"댓글 유형별 작성 패턴",["종류","본문 있음","평균 글자","길이 중앙값","멘션 포함","첨부 포함","소유자 미상"],
    Array.from(groups(comments,r=>r.name),([name,items])=>{
      const v=items.map(r=>r.value("Comment","댓글")).filter(Boolean);
      return line([name,v.length,mean(v.map(lengths)),median(v.map(lengths)),v.filter(s=>/@[\w.]+/.test(s)).length,
        items.filter(r=>array(r.raw.media_list_data).length).length,items.filter(r=>!r.owner()).length],items[0].ref);
    }),"본문의 멘션은 댓글을 단 게시물의 소유자로 간주하지 않습니다.");
  dist(t,"내가 쓴 댓글과 답변의 단어","단어",[...commentValues,...answers].flatMap(words),"URL과 기호를 제외한 두 글자 이상 연속된 글자 기준입니다.",true);
  dateSummary(t,rows);
}

// Instagram's Korean link-history timestamps are local clock strings without a zone.
// Only subtract two such clock readings, never compare them to Unix timestamps.
export function sessionClock(value:string) {
  const m=value.trim().match(/^(\d{1,2})월\s*(\d{1,2})일?,?\s*(\d{4})\s+(\d{1,2}):(\d\d):(\d\d)\s*(오전|오후)$/);
  if (!m) return NaN;
  const [,mo,d,y,h,min,s]=m.map(Number);
  if (h<1||h>12||min>59||s>59||mo<1||mo>12||d<1) return NaN;
  const ms=Date.UTC(y,mo-1,d,h%12+(m[7]==="오후"?12:0),min,s);
  return new Date(ms).getUTCDate()===d ? ms : NaN;
}
export function searchLinks(t:Topic,rows:Fact[],following:Set<string>) {
  const queries=rows.filter(r=>r.key==="search").map(r=>({r,
    q:r.value("검색어","Search") || text(r.raw.title) || text(r.raw.string_list_data?.[0]?.value) || r.account()}));
  const visits=rows.filter(r=>r.key==="link_history").map(r=>{
    const address=r.value("방문한 웹사이트 링크","URL")||r.link();
    const start=sessionClock(r.value("웹사이트 세션 시작 시간")),end=sessionClock(r.value("웹사이트 세션 종료 시간"));
    return {r,domain:host(address)||"주소 미확인",duration:end>=start ? (end-start)/1000 : null};
  });
  const terms=groups(queries.filter(s=>s.q),s=>normalized(s.q));
  const durations=visits.map(s=>s.duration).filter(d=>d!==null);
  if (durations.length) {
    const short=durations.filter(n=>n<=5).length;
    t.notes.push("시작과 종료가 있는 방문 "+durations.length+"건 중 "+short+"건이 5초 이내였습니다. 평균 "+mean(durations)!.toFixed(1)+"초와 중앙값 "+median(durations)+"초를 함께 보면 긴 세션의 영향을 구분할 수 있습니다.");
  }
  if (queries.length) {
    metric(t,"서로 다른 검색어",terms.size,"개");
    metric(t,"반복 검색어",Array.from(terms.values()).filter(v=>v.length>1).length,"개");
  }
  if (visits.length) {
    metric(t,"도메인",new Set(visits.map(v=>v.domain).filter(v=>v!=="주소 미확인")).size,"개");
    metric(t,"세션 길이 중앙값",median(durations),"초");
  }
  table(t,"검색어별 반복과 최근 기록",["검색어","유형","횟수","기록일","첫날","마지막 날","팔로잉 목록에 있음"],
    Array.from(terms,([q,items])=>{
      const dates=items.map(s=>s.r.time), isProfile=items.some(s=>s.r.kind==="profile_searches");
      return line([q,Array.from(new Set(items.map(s=>s.r.name))).join(" · "),items.length,new Set(dates.map(day).filter(Boolean)).size,
        ...span(dates),isProfile&&following.size?(following.has(q.replace(/^@/,""))?"예":"아니요"):null],items[0].r.ref);
    }).sort((a,b)=>Number(b.cells[2])-Number(a.cells[2])),
    "앞뒤 공백과 대소문자를 통일합니다. 프로필 검색만 팔로잉 목록과 비교합니다. 검색어 미제공 "+(queries.length-Array.from(terms.values()).flat().length)+"건은 제외했습니다.",2);
  table(t,"사이트별 방문과 세션 길이",["도메인","방문","활동일","시간 확인","합계(초)","중앙값(초)","최장(초)","마지막 날"],
    Array.from(groups(visits,s=>s.domain),([name,items])=>{
      const d=items.map(s=>s.duration).filter(v=>v!==null), dates=items.map(s=>s.r.time);
      return line([name,items.length,new Set(dates.map(day).filter(Boolean)).size,d.length,d.length?sum(d):null,median(d),
        d.length?Math.max(...d):null,span(dates)[1]],items[0].r.ref);
    }).sort((a,b)=>Number(b.cells[1])-Number(a.cells[1])),
    "세션 종료에서 시작을 뺀 시간입니다. 실제 집중 시간과 다를 수 있고 일부 세션은 겹칠 수 있습니다. 해석 불가·역순 "+(visits.length-durations.length)+"건은 제외했습니다.",1);
  table(t,"페이지별 세션",["방문 시각","도메인","세션(초)","페이지 제목"],visits.map(s=>
    line([time(s.r.time),s.domain,s.duration,s.r.value("방문한 웹사이트 페이지의 제목")],s.r.ref)),"",2,true);
  dateSummary(t,rows);
}
