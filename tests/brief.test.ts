import test from "node:test";
import assert from "node:assert/strict";
import { add, bin, type Social, type Report, type Item } from "../src/model.ts";
import { dmStats, orderConversations } from "../src/dmStats.ts";
import { compareRooms, periodBlock, periodSummary, privateRoomTable } from "../src/compare.ts";
import { comparePeriods } from "../src/patterns.ts";
import { headline, savedReport, renderBrief } from "../src/brief.ts";
import { expressionFlags } from "../src/insights/language.ts";
import { matchViews, crossChecks, photoComparison } from "../src/insights/cross.ts";
import { frameStats, soundStats, addSamples, playableFiles } from "../src/insights/samples.ts";
import { readData, generate } from "../src/insights/index.ts";
import { facts, metric, topic } from "../src/insights/core.ts";
import { audit, referenceSummary } from "../src/insights/distribution.ts";

const at=(n:number)=>Date.UTC(2026,0,n)-9*3600000;
const history=(...days:number[])=>{
  const b=bin();
  days.forEach(d=>add(b,at(d)));
  return b;
};
const message=(d:number,sender="self")=>({sender,time:at(d),body:"private-body"});
const createSocial=():Social=>({ownerNames:["self"],conversations:[
  {title:"private-name",members:["self","friend"],messages:[message(1),message(1,"friend"),message(2),message(3)]},
  {title:"private-name",members:["self","friend","other"],messages:[message(1),message(3),message(4,"other"),message(4),message(5),message(NaN)]},
]});

test("한국 날짜와 자정 경계, 기간을 덮지 않는 조회, 마지막 날 제외를 독립적으로 계산한다",()=>{
  const groups={sent:history(1,2,3,4,5),posts_viewed:history(3,4,4),received:history(6)};
  const pair=comparePeriods(groups,2,true)!;
  assert.deepEqual([pair.start,pair.priorEnd,pair.middle,pair.end],["2026-01-01","2026-01-02","2026-01-03","2026-01-04"]);
  const {inside,outside,all,views}=periodSummary(pair);
  assert.deepEqual(inside,{prior:2,recent:2,delta:0});
  assert.deepEqual(outside,{prior:0,recent:3,delta:3});
  assert.deepEqual(views,outside);
  assert.deepEqual(all,{prior:2,recent:5,delta:3});
  assert.equal(comparePeriods(groups,90)?.length,2);
  assert.equal(comparePeriods(groups,0),null);
  assert.equal(comparePeriods({likes:history(4,5)},28,true),null);
  assert.equal(comparePeriods({received:history(1,3)}),null);
  assert.doesNotMatch(periodBlock(pair,[],true),/NaN|Infinity|undefined/);
});

test("같은 방 이름을 합치지 않고 기간을 되돌려도 정렬 후 방 번호와 발수신 합계가 유지된다",()=>{
  const social=createSocial(),groups={sent:history(1,2,3,4,5)};
  orderConversations(social);
  const rows=dmStats(social).rows;
  const calc=(omit:boolean)=>compareRooms(social,rows,comparePeriods(groups,2,omit)!);
  const first=calc(true);
  assert.deepEqual(first.map(v=>[v.kind,v.index,v.prior.total,v.recent.total,v.delta]),
    [["group",0,1,3,2],["direct",1,3,1,-2]]);
  assert.equal(first[0].recent.sent,2);
  assert.equal(first[0].recent.received,1);
  assert.notDeepEqual(first,calc(false));
  assert.deepEqual(first,calc(true));
  assert.match(privateRoomTable(first),/data-change-room="0"/);
  assert.match(headline({groups} as Report,first),/그룹 대화는 2건 늘고 1대1 대화는 2건/);
});

test("공유, 채팅, 원본 경로와 문자열 지표는 HTML에 들어가지 않으며 수치와 비교 범위는 남는다",()=>{
  const social=createSocial(),groups={sent:history(1,2,3,4)};
  const t=topic("check","통계","분류",[]);
  t.notes.push("3건을 <대조>했습니다.");
  t.tables.push({title:"private-table",rows:[{cells:["private-row"]}],headers:["private-heading"]});
  metric(t,"본문","private-field");
  metric(t,"집계",3,"건");
  const r:Report={files:[{path:"private-folder/test.json",size:1,type:"기록",count:0,status:"읽기 오류"}],social,groups,details:{topics:[t],sources:[],failures:[]}};
  const pair=comparePeriods(groups,2)!;
  const rows=dmStats(social).rows;
  const snapshot={rows,pair,days:2,omitLast:false,rooms:compareRooms(social,rows,pair)};
  const html=savedReport(r,snapshot,"");
  assert.doesNotMatch(html,/private-|friend|<button|<script|data-change-room|<대조>|NaN|undefined|Infinity/);
  assert.match(html,/3건을 &lt;대조&gt;/);
  assert.match(html,/2026-01-03 ~ 2026-01-04/);
  assert.match(html,/대조하지 못한 JSON/);
  assert.match(renderBrief(r,snapshot),/data-insight="check"/);
});

test("같은 URL과 시각은 양쪽 출현 횟수의 최솟값만 짝지으며 URL이 없으면 제외한다",()=>{
  const event=(url:string,time=15)=>({timestamp:time,label_values:[{label:"URL",href:url}]});
  const link="https://www.instagram.com/reel/ABC/";
  const a=readData(0,"posts_viewed.json",[event(link),event(link),event(""),event(link,14)]);
  const b=readData(1,"videos_watched.json",[event(link),event(""),event(link,16)]);
  assert.equal(matchViews(facts([a]),facts([b])).length,1);
  const c=readData(2,"stories_viewed.json",[event(link)]);
  const chat=readData(3,"messages/inbox/test/message_1.json",{messages:[
    {sender_name:"self",timestamp_ms:18000,share:{link:"https://www.instagram.com/p/ABC/?x=1"}},
    {sender_name:"self",timestamp_ms:10000,share:{link}},
  ]});
  const t=topic("cross","비교","비교",[a,b,c]);
  crossChecks(t,facts([a,b,c]),[chat],createSocial(),["","","","messages/inbox/test/message_1.json"]);
  assert.ok(t.notes.some(s=>s.includes("릴스")));
  assert.ok(t.notes.some(s=>s.includes("공유 메시지 2건 중 1건") && s.includes("2초")));
});

test("문자 표기는 URL을 제외하고 같은 문장 내 여러 범주를 독립 판정한다",()=>{
  assert.deepEqual(expressionFlags("https://example.org/?q=ㅋㅋ"),Array(8).fill(false));
  assert.deepEqual(expressionFlags("고마워 ㅋㅋ ! ㅋㅋ"),[true,false,true,false,false,false,false,true]);
  assert.deepEqual(expressionFlags("미안 ㅠㅠ 힘내❤?"),[false,true,false,true,true,true,true,false]);
});

test("도달 미제공은 제외하고 0은 보존하며 해당 파일의 밝기를 연결한다",()=>{
  const sample=[0,20,40,null].map((v,i)=>({media_map_data:{Image:{uri:i+".jpg"}},
    string_map_data:v===null?{}:{"도달한 계정":{value:String(v)}}}));
  const data=readData(0,"past_instagram_insights/stories.json",sample);
  const images:Item[]=sample.map((_,i)=>({path:i+".jpg",size:5,status:"첨부 분석",type:"사진",count:0,detail:{format:"JPEG",brightness:i*10}}));
  const t=topic("stories","","",[]);
  photoComparison(t,facts([data]),new Map(images.map((f,i)=>[f.path,i])),images);
  assert.equal(t.tables[1].rows.length,3);
  assert.equal(t.tables[0].rows[0].cells[3],0);
  assert.equal(t.tables[0].rows[1].cells[3],30);
});

test("사진 밝기와 프레임 변화, 다채널 오디오의 실효값과 마지막 짧은 구간을 계산한다",()=>{
  const frame=(n:number)=>new Uint8ClampedArray([n,n,n,255]);
  const result=frameStats([frame(0),frame(255),frame(255)])!;
  assert.equal(result.change,50);
  assert.ok(Math.abs(result.range-100)<1e-8);
  assert.equal(frameStats([]),undefined);
  assert.equal(soundStats([],24000),undefined);
  const ch=new Float32Array([0,0,0.5,0.5,0]);
  const sound=soundStats([ch,ch],40)!;
  assert.equal(sound.quiet,3/40);
  assert.equal(sound.seconds,5/40);
  assert.equal(sound.peak,50);
  assert.ok(Math.abs(sound.rms-100*Math.sqrt(.1))<1e-7);
  const entries=playableFiles([{type:"영상",size:1,path:"test.mp4",count:0,detail:{format:"MP4",audio:"aac"},status:"첨부 분석"}]);
  const t=topic("media","","",[]);
  addSamples(t,entries);
  assert.equal(t.tables.length,2);
  assert.equal(t.tables[1].rows[0].cells[2],null);
  assert.equal(t.tables[1].rows[0].media,0);
  assert.ok(!t.notes.join("").includes("NaN"));
});

test("빈 객체와 배열, 빈 문자열, false, null, 0을 구분하고 미확인 구조도 대조한다",()=>{
  const obj={nested:[{empty:[],emptyObj:{},value:null},{value:false},{value:0},{value:""}]};
  const data=readData(0,"other.json",obj);
  const files=[{path:"other.json",count:0,size:1,type:"기록",status:"미지원 구조"}];
  const social:Social={ownerNames:[],conversations:[]};
  const details=generate([data],files,social);
  const r={files,details,groups:{},social};
  const a=audit(r);
  assert.equal(a.observed,4);
  assert.equal(a.empty,2);
  assert.equal(a.checked,1);
  assert.equal(a.specialized,0);
  const rendered=savedReport(r,{days:28,pair:null,rooms:[],rows:[],omitLast:false},"");
  assert.doesNotMatch(rendered,/undefined|NaN|Infinity/);
  assert.match(rendered,/순위 대상 활동과 대화 기록이 없습니다/);
});

test("외부 주소를 누락된 내부 첨부파일로 세지 않고 0번 파일도 연결한다",()=>{
  const msg=referenceSummary([{cells:["파일 있음"],media:0},{cells:["외부 주소"]},{cells:["ZIP에 없음"]}]);
  assert.match(msg,/내부 첨부 경로 2건 중 1건/);
  assert.match(msg,/내부 경로 1건은 일치/);
  assert.match(msg,/외부 주소 1건/);
});
