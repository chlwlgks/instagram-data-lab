import { fmt, type Fact, type Topic, day, time, span, hour, line, table, groups, dist, freq, text, words, pct, mean, median, sum, metric, lengths, url, dateSummary, array } from "./core.ts";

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
    if (seen.length) t.notes.push("콘텐츠 "+seen.length.toLocaleString("ko-KR")+"개 중 "+repeats.length+"개("+pct(repeats.length,seen.length)!.toFixed(1)+"%)가 두 번 이상 표시됐습니다. 자동 재생도 포함될 수 있습니다.");
    metric(t,"내가 본 콘텐츠의 총 조회 횟수",views.length,"건");
    if (seen.length) {
      metric(t,"중복을 제외한 콘텐츠 수",seen.length,"개");
      metric(t,"내가 두 번 이상 본 콘텐츠",repeats.length,"개");
      if (saved.length) metric(t,"내가 보고 저장한 콘텐츠",seen.filter(v=>v.some(r=>r.key==="saved_posts")).length,"개");
    }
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
  const accounts=new Set(identified).size;
  if (accounts>leaders.length) t.notes.push("참여 "+fmt(identified.length)+"건 중 상위 "+leaders.length+"개 계정에 "+fmt(sum(leaders.map(v=>v[1])))+"건("+pct(sum(leaders.map(v=>v[1])),identified.length)!.toFixed(1)+"%)이 모였습니다.");
  metric(t,"참여",rows.length,"건");
  metric(t,"교류한 계정",accounts,"개");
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
