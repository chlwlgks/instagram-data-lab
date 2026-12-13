import { expressionAnalysis, responsePatterns } from "./language.ts";
import { decoded, timestamp, type Social } from "../model.ts";
import { messageDirection } from "../dmStats.ts";
import { isObject, type Origin } from "./fields.ts";
import { array, day, dist, freq, groups, host, lengths, line, mean, median, metric, normalized, numeric, pct, span, sum, table, time, topic, url, words, type Data, type Fact, type Line, type Obj, type Topic } from "./core.ts";

const dirs={sent:"내가 보냄",received:"상대가 보냄",unknown:"방향 미확인"};
const attachmentKeys=["photos","videos","audio_files","files","gifs"];
const d=(v:unknown)=>decoded(v).trim();
const name=(v:unknown)=>d(v)||"이름 미상";
const reactionName=(v:Obj)=>d(v.reaction)||d(v.sticker_reaction)||(v.sticker_reaction?"스티커":"종류 미상");
const source=(v:string)=>{
  const u=url(v);
  if (!u) return "링크 없음";
  return /(^|\.)instagram\.com$/.test(u.hostname) ?
    (/\/reels?\//.test(u.pathname)?"릴스":/\/p\//.test(u.pathname)?"게시물":/\/stories\//.test(u.pathname)?"스토리":"Instagram 기타") : host(v);
};
type Event = {ref:Origin; time:number; sender:string; who:keyof typeof dirs; raw:Obj};
type Reaction = {event:Event; actor:string; room:string; roomId:string; when:number; symbol:string; sticker:string; self:boolean};
type Share = {event:Event; room:string; owner:string; kind:string; address:string; profile:string; caption:string};
const positive=(v:Event)=>numeric(v.raw.call_duration);
const isBody=(e:Event)=>!!e.raw.content;
const isMedia=(e:Event)=>attachmentKeys.some(k=>e.raw[k]?.length);
const isPlain=(e:Event)=>isBody(e) && !e.raw.share && !isMedia(e) && positive(e)===null;
function durations(events:Event[]) {
  return events.map(positive).filter((v):v is number=>v!==null && v>=0);
}
function gaps(events:Event[]) {
  const a:number[]=[],b:number[]=[];
  for (let i=1;i<events.length;i++) {
    const curr=events[i],prev=events[i-1];
    if (curr.who===prev.who || prev.who==="unknown" || curr.who==="unknown" ||
      !day(curr.time) || day(curr.time)!==day(prev.time)) continue;
    (curr.who==="sent"?a:b).push((curr.time-prev.time)/1000);
  }
  return [a,b];
}

export function messages(data:Data[],paths:string[],social:Social,fileMap:Map<string,number>) {
  const dm=topic("conversations","대화 패턴과 통화","사람과 대화",data);
  const reacts=topic("reactions","DM 반응과 공유","사람과 대화",data);
  const owners=new Set(social.ownerNames);
  const all:Event[]=[], reactions:Reaction[]=[], shares:Share[]=[];
  const rooms:Line[]=[], callRooms:Line[]=[], roomActivity:Line[]=[], headers:Line[]=[], ties:Line[]=[];
  const byRoom=groups(data,f=>paths[f.source.file].split("/").slice(0,-1).join("/"));
  const roomLabels=new Map<string,string>();
  for (const [id,parts] of byRoom) {
    const meta=parts.map(p=>p.items[0]).filter(isObject) as Obj[];
    const people=new Set(meta.flatMap(m=>array(m.participants).map(p=>d(p.name))).filter(Boolean));
    const room=d(meta[0]?.title) || [...people].join(", ") || "이름 없는 대화";
    roomLabels.set(id,room);
    const events:Event[]=[];
    const roomRef:Origin=[parts[0].source.file,0];
    let out=0,inc=0,reacted=0,stickers=0;
    for (const p of parts) {
      for (let i=1;i<p.items.length;i++) {
        const v=p.items[i],raw:Obj=isObject(v)?v:{};
        const sender=d(raw.sender_name),who=messageDirection(sender,owners);
        const event:Event={ref:[p.source.file,i],time:timestamp(raw),sender,who,raw};
        events.push(event);
        if (raw.share) {
          const link=d(raw.share.link);
          shares.push({event,room,owner:d(raw.share.original_content_owner),kind:source(link),address:link,
            profile:d(raw.share.profile_share_username)||d(raw.share.profile_share_name),caption:d(raw.share.share_text)});
        }
        const list=array(raw.reactions);
        if (list.length) reacted++;
        for (const reaction of list) {
          const actor=d(reaction.actor),self=owners.has(normalized(actor));
          if (self) out++; else if (who==="sent" && actor) inc++;
          if (reaction.sticker_reaction) stickers++;
          reactions.push({event,actor,room,roomId:id,when:timestamp(reaction),symbol:reactionName(reaction),
            sticker:d(reaction.sticker_reaction?.uri),self});
        }
      }
    }
    events.sort((a,b)=>a.time-b.time);
    for (const e of events) all.push(e);
    const [mine,theirs]=gaps(events);
    const sent=events.filter(e=>e.who==="sent").length,received=events.filter(e=>e.who==="received").length;
    const calls=durations(events), positiveCalls=calls.filter(n=>n>0);
    const chars=events.filter(isPlain).map(e=>lengths(decoded(e.raw.content)));
    const keyRef=events[0]?.ref||roomRef;
    const dayStarts=Array.from(groups(events.filter(e=>day(e.time)),e=>day(e.time)).values());
    const incoming=dayStarts.filter(v=>v[0].who==="received").length, outgoing=dayStarts.filter(v=>v[0].who==="sent").length;
    rooms.push({...line([room,events.length,sent,received,pct(sent,sent+received),median(chars),events.filter(isMedia).length,
      events.filter(e=>e.raw.share).length,events.filter(e=>!isBody(e)&&!isMedia(e)&&!e.raw.share&&positive(e)===null).length],keyRef),room:id});
    roomActivity.push({...line([room,outgoing,incoming,median(mine),median(theirs),mine.length,theirs.length],keyRef),room:id});
    if (calls.length) callRooms.push({...line([room,calls.length,positiveCalls.length,calls.length-positiveCalls.length,
      sum(calls)/60,median(positiveCalls),Math.max(...calls)],events.find(e=>positive(e)!==null)?.ref),room:id});
    if (reacted) ties.push({...line([room,reacted,pct(reacted,events.length),out,inc,stickers],keyRef),room:id});
    const flags=(key:string)=>Array.from(new Set(meta.map(m=>m[key]===true?"예":m[key]===false?"아니요":"미제공"))).join(" / ");
    headers.push({...line([room,parts.length,people.size,flags("is_still_participant"),flags("is_pending"),
      meta.some(m=>m.joinable_mode?.link)?"있음":"미제공",meta.some(m=>m.image?.uri)?"있음":"미제공",
      new Set(events.map(e=>e.sender).filter(Boolean)).size],roomRef),room:id});
  }
  const calls=durations(all);
  metric(dm,"메시지",all.length,"건");
  metric(dm,"본문만 있는 메시지",all.filter(isPlain).length,"건");
  metric(dm,"통화 시간 합계",sum(calls)/60,"분");
  metric(dm,"통화 시간 중앙값",median(calls.filter(v=>v>0)),"초");
  const descending=(a:Line,b:Line)=>Number(b.cells[1])-Number(a.cells[1]);
  table(dm,"대화방별 구성",["대화방","메시지","발신","수신","발신 비중(%)","본문 중앙값(자)","첨부 메시지","공유","내용 미제공"],
    rooms.sort(descending),"발신 비중은 방향이 확인된 메시지 기준입니다. 첨부·통화·공유가 없는 본문만 길이를 계산합니다. 자동 알림이 포함될 수 있습니다.",1);
  table(dm,"그날의 첫 메시지와 발신 전환",["대화방","내가 먼저(일)","상대 먼저(일)","내 차례 중앙값(초)","상대 차례 중앙값(초)","내 차례 표본","상대 차례 표본"],
    roomActivity.sort(descending),"한국 날짜별 첫 기록입니다. 같은 날 연속한 두 메시지의 방향이 바뀔 때만 간격을 잽니다. 실제 읽은 시각이나 답장 여부는 확인할 수 없습니다. 단체방의 상대는 나를 제외한 전체입니다.");
  table(dm,"통화 시간 비교",["대화방","통화 기록","양수","0초","합계(분)","양수 중앙값(초)","최장(초)"],
    callRooms.sort((a,b)=>Number(b.cells[4])-Number(a.cells[4])),"0초를 부재중 통화로 단정하지 않습니다. 중앙값은 0초를 제외합니다.",4);
  table(dm,"통화별 기록",["시각","대화방","메시지 발신자","시간(초)"],all.filter(e=>positive(e)!==null)
    .map(e=>line([time(e.time),roomLabels.get(paths[e.ref[0]].split("/").slice(0,-1).join("/"))||"",e.sender,positive(e)],e.ref)),"",3);
  table(dm,"대화방 상태와 참여자",["대화방","분할 파일","참여자명","참여 중","요청 대기","초대 링크","대표 사진","발신자명"],
    headers,"같은 경로의 분할 파일만 묶습니다. 참여자와 발신자는 표시 이름을 기준으로 하며 동명이인이 있을 수 있습니다.");
  table(dm,"메시지 상태",["필드","참","거짓","미제공"],[["is_geoblocked_for_viewer","지역 제한"],["is_unsent_image_by_messenger_kid_parent","보호자 전송 취소 표시"]].map(([k,title])=>
    line([title,all.filter(e=>e.raw[k]===true).length,all.filter(e=>e.raw[k]===false).length,all.filter(e=>typeof e.raw[k]!=="boolean").length])));
  const vocab=new Map<string,number[]>();
  const directions=Object.keys(dirs);
  for (const e of all) if (isPlain(e)) for (const token of words(decoded(e.raw.content))) {
    const bins=vocab.get(token)||[0,0,0];
    bins[directions.indexOf(e.who)]++;
    vocab.set(token,bins);
  }
  table(dm,"대화에서 반복된 단어",["단어","사용 횟수","발신","수신","방향 미확인"],
    Array.from(vocab).filter(([,v])=>sum(v)>=2).map(([k,v])=>line([k,sum(v),...v])).sort(descending),
    "본문만 있는 메시지에서 URL을 제외하고 두 글자 이상 연속된 글자를 셉니다. 두 번 이상 나온 단어를 표시합니다. 한국어 조사와 어미는 그대로 둡니다.",1,true);
  metric(reacts,"반응",reactions.length,"건");
  metric(reacts,"반응이 달린 메시지",new Set(reactions.map(v=>v.event)).size,"건");
  metric(reacts,"반응 시각 확인",reactions.filter(v=>time(v.when)).length,"건");
  metric(reacts,"공유 메시지",shares.length,"건");
  table(reacts,"대화방별 반응",["대화방","반응 달린 메시지","메시지 대비(%)","내가 남긴 반응","내 메시지에 받은 반응","스티커"],
    ties.sort(descending),"여러 반응이 달려도 메시지는 한 번만 셉니다. 내가 남긴 반응과 받은 반응은 본인 이름이 식별된 경우만 분류합니다.",1);
  table(reacts,"이모지와 스티커",["종류","반응","비중(%)","내가 남김","내 메시지에 받음","대화방","간격 표본","간격 중앙값(초)"],
    Array.from(groups(reactions,v=>v.symbol),([symbol,list])=>{
      const intervals=list.filter(v=>v.when>=v.event.time && v.event.time>0).map(v=>(v.when-v.event.time)/1000);
      return line([symbol,list.length,pct(list.length,reactions.length),owners.size?list.filter(v=>v.self).length:null,
        owners.size?list.filter(v=>!v.self && v.actor && v.event.who==="sent").length:null,new Set(list.map(v=>v.roomId)).size,
        intervals.length,median(intervals)],list[0].event.ref);
    }).sort(descending),"메시지부터 반응까지의 간격입니다. 반응 시각이 없거나 메시지보다 이른 항목은 제외합니다.",1);
  table(reacts,"반응자와 메시지 발신자",["대화방","반응","반응자","메시지 발신자","종류별 횟수","첫 반응일","마지막 반응일"],
    Array.from(groups(reactions,v=>JSON.stringify([v.roomId,v.actor,v.event.sender])),([,list])=>{
      const v=list[0];
      return {...line([v.room,list.length,v.actor,v.event.sender,freq(list.map(a=>a.symbol)).map(([k,n])=>k+" × "+n).join(" · "),
        ...span(list.map(a=>a.when))],v.event.ref),room:v.roomId};
    }).sort(descending),"같은 표시 이름도 대화방이 다르면 구분합니다.",1);
  table(reacts,"반응별 원본 메시지",["반응","반응자","대화방","메시지 시각","반응 시각","발신자"],
    reactions.map(v=>({...line([v.symbol,v.actor,v.room,time(v.event.time),time(v.when),v.event.sender],v.event.ref),media:fileMap.get(v.sticker)})));
  for (const [title,key] of [["공유한 콘텐츠 유형","kind"],["공유된 원작자","owner"]] as const) {
    table(reacts,title,[key==="kind"?"유형":"원작자","공유","발신","수신","고유 링크","대화방","최근 공유"],
      Array.from(groups(shares,v=>v[key]||"미제공"),([k,list])=>line([k,list.length,list.filter(v=>v.event.who==="sent").length,
        list.filter(v=>v.event.who==="received").length,new Set(list.map(v=>v.address).filter(Boolean)).size,
        new Set(list.map(v=>paths[v.event.ref[0]].split("/").slice(0,-1).join("/"))).size,span(list.map(v=>v.event.time))[1]],list[0].event.ref)).sort(descending),
      "공유 메시지 한 건을 한 번 셉니다. 같은 링크의 반복 전송을 포함합니다.",1);
  }
  table(reacts,"공유 상세",["시각","대화방","방향","유형","원작자","공유한 프로필","공유 문구(자)"],
    shares.map(v=>line([time(v.event.time),v.room,dirs[v.event.who],v.kind,v.owner,v.profile,v.caption?lengths(v.caption):null],v.event.ref)));
  expressionAnalysis(dm,all.filter(isPlain));
  responsePatterns(reacts,all);
  return [dm,reacts];
}

export function reported(t:Topic,rows:Fact[]) {
  const copies=rows.flatMap(r=>array(r.raw.messages));
  t.notes.push("신고 "+rows.length+"건에 담긴 메시지 사본 "+copies.length+"건은 대화방의 메시지와 겹칠 수 있어 DM 총계에서 제외했습니다.");
  metric(t,"신고 기록",rows.length,"건");
  metric(t,"포함된 메시지 사본",copies.length,"건");
  table(t,"신고에 포함된 대화 범위",["신고 시각","본인이 신고","메시지 사본","발신자명","본문 있음","첨부 포함","첫날","마지막 날"],
    rows.map(r=>{
      const items=array(r.raw.messages);
      return line([time(r.time),r.raw.is_reporter===true?"예":r.raw.is_reporter===false?"아니요":null,items.length,
        new Set(items.map(v=>v.sender_name).filter(Boolean)).size,items.filter(v=>v.content).length,
        items.filter(v=>attachmentKeys.some(k=>v[k]?.length)).length,...span(items.map(timestamp))],r.ref);
    }),"신고 사본은 기존 대화와 중복될 수 있어 DM 통계에서 제외합니다.");
}
