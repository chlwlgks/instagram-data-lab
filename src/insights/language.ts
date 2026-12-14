import { decoded } from "../model.ts";
import { fmt, line, median, numeric, pct, table, type Topic, type Obj } from "./core.ts";
import type { Origin } from "./fields.ts";

type Message={raw:Obj;who:"sent"|"received"|"unknown";ref:Origin;sender:string;time:number};
const signals=[
  ["웃음 표기",/[ㅋㅎ]{2,}|하하|히히|😂|🤣|😆/u],
  ["눈물 표기",/[ㅠㅜ]{2,}|😭|😢/u],
  ["감사",/고마워|고맙|고마웠|감사|땡큐|thank(s|\s+you)\b/iu],
  ["사과",/미안|죄송|쏘리|sorry\b/iu],
  ["응원",/파이팅|화이팅|힘내|잘했|수고했|축하|👏/u],
  ["하트",/[♥❤💜💛💙🧡💕💗💖🤍🩷💚]/u],
  ["물음표",/[?？]/u],
  ["느낌표",/[!！]/u],
] as const;

export function expressionFlags(content:string) {
  const clean=content.replace(/https?:\/\/\S+/gi,"");
  return signals.map(([,pattern])=>pattern.test(clean));
}

export function expressionAnalysis(t:Topic,events:Message[]) {
  const byDirection={sent:0,received:0,unknown:0};
  const totals=signals.map(()=>({...byDirection,ref:undefined as Origin|undefined}));
  const sizes={sent:[] as number[],received:[] as number[],unknown:[] as number[]};
  for (const e of events) {
    const s=decoded(e.raw.content);
    if (!s.trim()) continue;
    byDirection[e.who]++;
    sizes[e.who].push(Array.from(s).length);
    expressionFlags(s).forEach((flag,i)=>{
      if (!flag) return;
      totals[i][e.who]++;
      totals[i].ref??=e.ref;
    });
  }
  const dirs=["sent","received","unknown"] as const;
  const names={sent:"발신",received:"수신",unknown:"방향 미확인"};
  if (!events.length) return;
  table(t,"대화에 쓰인 표현",["표현","발신","발신 중(%)","수신","수신 중(%)","방향 미확인"],
    totals.map((c,i)=>line([signals[i][0],c.sent,pct(c.sent,byDirection.sent),c.received,pct(c.received,byDirection.received),c.unknown],c.ref)),
    "공유·통화·첨부가 없는 본문을 방향별로 나눕니다. 한 본문에 같은 표현이 반복돼도 한 번, 다른 표현은 각각 셉니다. ㅋㅋ·ㅎㅎ·😂, ㅠㅠ·😭, 고마워·감사 등 정해 둔 문자만 찾아 실제 감정이나 의도는 판단하지 않습니다.",2);
  table(t,"메시지 길이와 방향",["방향","본문","길이 중앙값(자)","1~5자","6~20자","21~50자","51자 이상"],
    dirs.filter(k=>sizes[k].length).map(k=>{
      const values=sizes[k];
      return line([names[k],values.length,median(values),values.filter(n=>n<=5).length,
        values.filter(n=>n>5 && n<=20).length,values.filter(n=>n>20 && n<=50).length,values.filter(n=>n>50).length]);
    }),"첨부·통화·공유를 제외한 본문입니다. 공백을 포함한 유니코드 코드 포인트 수로 계산합니다.");
  if (byDirection.sent && byDirection.received && (totals[0].sent || totals[0].received)) {
    const value=totals[0];
    t.notes.push("본문만 있는 발신 "+fmt(byDirection.sent)+"건 중 웃음 표기가 있는 비율은 "+pct(value.sent,byDirection.sent)!.toFixed(1)+
      "%, 수신 "+fmt(byDirection.received)+"건에서는 "+pct(value.received,byDirection.received)!.toFixed(1)+"%입니다.");
  }
}

export function responsePatterns(t:Topic,events:Message[]) {
  const classes=["공유","사진·영상 등 첨부","통화","본문","기타"];
  const buckets=classes.map(()=>({all:0,reacted:0,reactions:0,ref:undefined as Origin|undefined}));
  for (const e of events) {
    const m=e.raw;
    const i=m.share ? 0 : ["photos","videos","gifs","audio_files","files"].some(k=>m[k]?.length) ?
      1 : numeric(m.call_duration)!==null?2:m.content?3:4;
    const bucket=buckets[i];
    bucket.all++;
    if (Array.isArray(m.reactions) && m.reactions.length) {
      bucket.reacted++;
      bucket.reactions+=m.reactions.length;
      bucket.ref??=e.ref;
    }
  }
  table(t,"메시지 유형별 반응",["유형","메시지","반응 달린 메시지","비중(%)","반응 수"],
    buckets.flatMap((b,i)=>b.all?[line([classes[i],b.all,b.reacted,pct(b.reacted,b.all),b.reactions],b.ref)]:[]),
    "공유, 첨부, 통화, 본문, 기타 순서에서 처음 맞는 유형으로 한 번만 분류합니다. 발신·수신 전체에 달린 반응이며 답장과는 구분합니다.",3);
  if (buckets[0].all && buckets[3].all) {
    t.notes.push("공유 메시지 "+fmt(buckets[0].all)+"건 중 "+fmt(buckets[0].reacted)+"건("+fmt(pct(buckets[0].reacted,buckets[0].all)!)+"%), 본문 메시지 "+
      fmt(buckets[3].all)+"건 중 "+fmt(buckets[3].reacted)+"건("+fmt(pct(buckets[3].reacted,buckets[3].all)!)+"%)에 반응이 달렸습니다.");
  }
}
