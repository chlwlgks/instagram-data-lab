import test from "node:test";
import assert from "node:assert/strict";
import { add, bin, type Social, type Report, type Item } from "../src/model.ts";
import { dmStats, orderConversations } from "../src/dmStats.ts";
import { compareRooms, periodBlock, periodSummary, privateRoomTable } from "../src/compare.ts";
import { comparePeriods } from "../src/patterns.ts";
import { headline, renderBrief } from "../src/brief.ts";
import { storyInsights } from "../src/insights/creator.ts";
import { expressionFlags } from "../src/insights/language.ts";
import { photoComparison } from "../src/insights/cross.ts";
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
  const pair=comparePeriods(groups,2)!;
  assert.deepEqual([pair.start,pair.priorEnd,pair.middle,pair.end],["2026-01-01","2026-01-02","2026-01-03","2026-01-04"]);
  const {inside,outside,all,views}=periodSummary(pair);
  assert.deepEqual(inside,{prior:2,recent:2,delta:0});
  assert.deepEqual(outside,{prior:0,recent:3,delta:3});
  assert.deepEqual(views,outside);
  assert.deepEqual(all,{prior:2,recent:5,delta:3});
  assert.equal(comparePeriods(groups,90)?.length,2);
  assert.equal(comparePeriods(groups,0),null);
  assert.equal(comparePeriods({likes:history(4,5)},28),null);
  assert.equal(comparePeriods({received:history(1,3)}),null);
  const html=periodBlock(pair,[]);
  assert.doesNotMatch(html,/NaN|Infinity|undefined/);
  assert.match(html,/<thead><tr><th>활동<\/th><th>직전 2일<\/th><th>최근 2일<\/th><th>증감<\/th><\/tr><\/thead>/);
});

test("활동 요약에 기간별 건수와 증감을 변화 폭 순으로 표시한다",()=>{
  const groups={sent:history(1,2,3,4,5),likes:history(1,2),posts_viewed:history(3,4,4),received:history(3)};
  const html=periodBlock(comparePeriods(groups,2),[]);
  assert.match(html,/합계에 포함된 활동<\/strong> · 게시물 조회 · 좋아요 · 보낸 DM/);
  assert.doesNotMatch(periodBlock(comparePeriods(groups,1),[]).split("brief-change")[0],/좋아요/);
  const note=html.split('class="brief-explain">')[1].split("</div>")[0];
  assert.match(note,/조회·시청 기록 · 0건 → 3건/);
  assert.doesNotMatch(html,/기록 범위|비교 기간의 일부|양 끝 포함|일부 기간/);
  assert.doesNotMatch(note,/보낸 DM|활동 .*종|%/);
  assert.doesNotMatch(periodBlock(comparePeriods({sent:groups.sent},2),[]),/brief-explain/);
  const table=(days:number)=>periodBlock(comparePeriods(groups,days),[]).split("<tbody>")[1].split("</tbody>")[0]
    .split("</tr>").filter(Boolean).map(row=>row.replace(/<[^>]+>/g," ").trim().split(/\s+/).join(" "));
  assert.deepEqual(table(2),["게시물 조회 0 3 +3건","좋아요 2 0 -2건","보낸 DM 2 2 0건"]);
  assert.deepEqual(table(1),["게시물 조회 1 2 +1건","보낸 DM 1 1 0건"]);
});

test("같은 방 이름을 합치지 않고 기간을 되돌려도 정렬 후 방 번호와 발수신 합계가 유지된다",()=>{
  const social=createSocial(),groups={sent:history(1,2,3,4,5)};
  orderConversations(social);
  const rows=dmStats(social).rows;
  const calc=(days:number)=>compareRooms(social,rows,comparePeriods(groups,days)!);
  const first=calc(2);
  assert.deepEqual(first.map(v=>[v.kind,v.index,v.prior.total,v.recent.total,v.delta]),
    [["group",0,1,3,2],["direct",1,3,1,-2]]);
  assert.equal(first[0].recent.sent,2);
  assert.equal(first[0].recent.received,1);
  assert.notDeepEqual(first,calc(1));
  assert.deepEqual(first,calc(2));
  assert.match(privateRoomTable(first),/data-change-room="0"/);
  assert.match(headline({groups} as Report,first),/그룹 대화는 2건 늘고 1대1 대화는 2건/);
});

test("내가 한 활동과 주고받은 DM의 비율은 각각의 합계를 기준으로 계산한다",()=>{
  const social=createSocial();
  const groups={sent:history(1,2,3,4,5,6,7,8),likes:history(1,2,3,4),received:history(1,4)};
  const report:Report={files:[],social,groups,details:{topics:[],sources:[],failures:[]}};
  const html=renderBrief(report,{rows:dmStats(social).rows,pair:null,rooms:[]});
  const text=html.replace(/<[^>]+>/g," ").replace(/\s+/g," ");
  assert.match(text,/내가 한 활동 12건 DM 전송 8건 66.7% 기타 활동 4건 33.3%/);
  assert.match(text,/주고받은 DM 10건 보낸 메시지 8건 80.0% 받은 메시지 2건 20.0%/);
  assert.doesNotMatch(text,/DM 발신|방향 미확인/);
});

test("공유, 채팅, 원본 경로와 문자열 지표는 종합 분석에 들어가지 않으며 수치와 비교 범위는 남는다",()=>{
  const social=createSocial(),groups={sent:history(1,2,3,4,5)};
  const t=topic("check","통계","분류",[]);
  t.notes.push("3건을 <대조>했습니다.");
  t.tables.push({title:"private-table",rows:[{cells:["private-row"]}],headers:["private-heading"]});
  metric(t,"본문","private-field");
  metric(t,"집계",3,"건");
  const r:Report={files:[{path:"private-folder/test.json",size:1,type:"기록",count:0,status:"읽기 오류"}],social,groups,details:{topics:[t],sources:[],failures:[]}};
  const pair=comparePeriods(groups,2)!;
  const rows=dmStats(social).rows;
  const snapshot={rows,pair,rooms:compareRooms(social,rows,pair)};
  const html=renderBrief(r,snapshot);
  assert.match(html,/<h3>기간별 대화방 수<\/h3>\s*<p>두 기간 모두/);
  assert.match(periodBlock(pair,snapshot.rooms),/<h3>기간별 대화방 수<\/h3>\s*<p>두 기간 모두/);
  assert.doesNotMatch(html,/private-|friend|<script|data-change-room|<대조>|NaN|undefined|Infinity/);
  assert.match(html,/3건을 &lt;대조&gt;/);
  assert.match(html,/2026-01-03 ~ 2026-01-04/);
  assert.match(html,/일부 기록이 빠졌을 수 있습니다/);
  assert.match(html,/확인이 필요한 파일 1개/);
  assert.match(html,/data-insight="check"/);
});

test("내 정보 다운로드와 만족도 설문, 스토리 투표는 각각 해당 기록만 사용한다",()=>{
  const data=["your_information_download_requests","surveys","polls"].map((key,i)=>
    readData(i,key+".json",[{timestamp:15,label_values:[{label:"이름",value:"예시"}]}]));
  const ids=["requests","surveys","participation"];
  for (const input of [data,...data.map(d=>[d])]) {
    const {topics,failures}=generate(input,[],createSocial());
    assert.deepEqual(failures,[]);
    for (const [i,id] of ids.entries()) {
      assert.deepEqual(topics.find(t=>t.id===id)?.files,input.includes(data[i])?[i]:undefined);
    }
  }
});

test("광고주 목록 분석을 제외해도 광고 노출과 클릭 분석은 유지한다",()=>{
  const data=["ads_viewed","ads_clicked","other_categories_used_to_reach_you"].map((key,i)=>
    readData(i,key+".json",[{timestamp:15,label_values:[{label:"이름",value:"예시"}]}]));
  const {topics,failures,sources}=generate(data,[],createSocial());
  assert.deepEqual(failures,[]);
  assert.equal(sources.length,3);
  assert.ok(topics.some(t=>t.id==="ads"));
  assert.ok(!topics.some(t=>t.id==="lists"));
});

test("동기화한 연락처는 중복을 포함한 전체 수만 표시한다",()=>{
  const entry={string_map_data:{"Contact Information":{value:"demo@example.org"}}};
  const data=readData(0,"synced_contacts.json",[entry,entry]);
  const {topics,failures}=generate([data],[],createSocial());
  assert.deepEqual(failures,[]);
  const contacts=topics.find(t=>t.id==="contacts");
  assert.deepEqual(contacts?.metrics,[["동기화한 연락처",2,"개"]]);
  assert.deepEqual(contacts?.tables,[]);
  assert.deepEqual(contacts?.notes,[]);
});

test("검색과 링크 방문 기록은 원본 목록에만 남고 별도 분석 섹션은 생성하지 않는다",()=>{
  const data=["profile_searches.json","link_history.json"].map((path,i)=>readData(i,path,[{timestamp:15}]));
  const {sources,topics,failures}=generate(data,[],createSocial());
  assert.deepEqual(failures,[]);
  assert.deepEqual(sources.map(s=>s.key),["search","link_history"]);
  assert.ok(!topics.some(t=>t.id==="search"));
});

test("조회 기록은 콘텐츠 분석에 남고 별도 대조 섹션은 생성하지 않는다",()=>{
  const event={timestamp:15,label_values:[{label:"URL",href:"https://www.instagram.com/reel/ABC/"}]};
  const data=["posts_viewed.json","videos_watched.json","stories_viewed.json"].map((path,i)=>readData(i,path,[event]));
  const {topics,failures}=generate(data,[],createSocial());
  assert.deepEqual(failures,[]);
  assert.ok(topics.some(t=>t.id==="content"));
  assert.ok(!topics.some(t=>t.id==="cross"));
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
  const rendered=renderBrief(r,{pair:null,rooms:[],rows:[]});
  assert.doesNotMatch(rendered,/undefined|NaN|Infinity/);
  assert.match(rendered,/활동과 대화 기록이 없습니다/);
});

test("외부 주소를 누락된 내부 첨부파일로 세지 않고 0번 파일도 연결한다",()=>{
  const msg=referenceSummary([{cells:["파일 있음"],media:0},{cells:["외부 주소"]},{cells:["ZIP에 없음"]}]);
  assert.match(msg,/내부 첨부 경로 2건 중 1건/);
  assert.match(msg,/내부 경로 1건은 일치/);
  assert.match(msg,/외부 주소 1건/);
});

test("영상과 음성 분석 결과에는 처리 건수나 완료 안내가 섞이지 않는다",()=>{
  const files:Item[]=Array.from({length:130},(_,i)=>({
    path:"private-"+i+".mp4",type:"영상",size:8,status:"첨부 분석",count:0,
    detail:{format:"MP4",audio:"aac",duration:2},
  }));
  const items=playableFiles(files);
  const media=topic("media","사진·영상·음성","첨부파일",[]);
  const report:Report={files,groups:{likes:history(1,3)},social:{ownerNames:[],conversations:[]},
    details:{topics:[media],sources:[],failures:[]}};
  const snapshot={pair:comparePeriods(report.groups,7),rows:[],rooms:[]};
  const noStatus=/측정 완료|분석 중|측정 불가|130개 중|말단 값|근거 표|JSON 대조|48×48|디코딩|해시|private-/;
  assert.doesNotMatch(renderBrief(report,snapshot),noStatus);
  for (const item of items) {
    item.picture={count:5,brightness:40,range:10,change:15};
    item.sound={seconds:2,quiet:1,peak:70,rms:12};
  }
  addSamples(media,items);
  const page=renderBrief(report,snapshot);
  assert.doesNotMatch(page,noStatus);
  assert.doesNotMatch(page,/장면 간 색상 차이 중앙값|소리가 작은 구간/);
  assert.deepEqual(media.notes,[]);
  assert.equal(media.tables[0].rows[0].cells[5],15);
  assert.equal(media.tables[1].rows[0].cells[5],1);
  for (const table of media.tables) {
    assert.equal(table.rows.length,130);
    assert.ok(table.rows.every(row=>row.cells.length===table.headers.length));
    assert.doesNotMatch(JSON.stringify(table),/측정 완료|"완료"|"측정"/);
  }
});

test("스토리 탐색 행동별 비중을 계산하고 미제공과 0회를 구분한다",()=>{
  const analyze=(values:Record<string,number>[])=>{
    const data=readData(0,"past_instagram_insights/stories.json",values.map(row=>({
      string_map_data:Object.fromEntries(Object.entries(row).map(([key,n])=>[key,{value:String(n)}]))
    })));
    const t=topic("stories","","",[]);
    storyInsights(t,facts([data]),new Map(),new Set());
    return t.tables[0].rows.map(r=>r.cells);
  };
  const sample={탐색:200,앞으로:120,뒤로:20,"다른 계정 스토리로 이동":40,종료:20};
  assert.deepEqual(analyze([sample]),[
    ["내 다음 스토리로 이동",120,60],["내 이전 스토리로 이동",20,10],
    ["다른 계정의 스토리로 이동",40,20],["스토리 시청 종료",20,10]
  ]);
  const partial=analyze([sample,{탐색:200,종료:0}]);
  assert.deepEqual(partial[0].slice(1),[120,60,200]);
  assert.deepEqual(partial[3].slice(1),[20,5,400]);
  assert.equal(analyze([{탐색:0,종료:0}])[3][2],null);
});

test("쇼핑과 수익화는 같은 상품의 반복 조회를 포함한 조회 건수만 표시한다",()=>{
  const data=readData(0,"recently_viewed_items.json",{media:[],label_values:[
    {label:"최근 조회한 상품",vec:[{value:"상품 A"},{value:"상품 A"},{value:"상품 B"}]}
  ]});
  const extra=readData(1,"eligibility.json",[{title:"other"}]);
  const {topics}=generate([data,extra],[],createSocial());
  const shopping=topics.find(t=>t.id==="shopping");
  assert.deepEqual(shopping?.metrics,[["상품 조회",3,"건"]]);
  assert.deepEqual(shopping?.files,[0]);
  assert.deepEqual(shopping?.tables,[]);
  assert.deepEqual(shopping?.notes,[]);
});

test("프로필 변경을 전후 값과 날짜별로 구분하고 상태의 동시 기록을 보존한다",()=>{
  const edit=(n:number,before:string|undefined,after:string)=>({string_map_data:{
    Changed:{value:"Profile Bio Text"},"Change date":{timestamp:n},
    "Previous value":{value:before},"New value":{value:after}
  }});
  const base=at(1)/1000;
  const edits=readData(0,"profile_changes.json",[edit(base,"","A"),edit(base+12,"A","B"),
    edit(base+24,"B",""),edit(base+86400,undefined,"C")]);
  const status=readData(1,"profile_status_changes.json",[3,0,3].map(n=>({string_map_data:{
    Time:{timestamp:base+n},"Activation Type":{value:"prevent_from_checkpointed"}
  }})));
  const profile=generate([edits,status],[],createSocial()).topics.find(t=>t.id==="profile")!;
  const rows=(title:string)=>profile.tables.find(b=>b.title===title)!.rows.map(r=>r.cells);
  assert.deepEqual(profile.metrics,[["프로필 변경",4,"회"],["계정 상태 변경",3,"건"]]);
  assert.deepEqual(rows("프로필 항목별 변경")[0].slice(3,8),[1,1,1,0,1]);
  assert.equal(rows("프로필 항목별 변경")[0][9],"12초");
  assert.equal(rows("날짜별 프로필 변경")[1][2],"소개(추가) → 소개(수정) → 소개(삭제)");
  assert.deepEqual(rows("날짜별 계정 상태 기록")[0].slice(1,3),[3,2]);
  assert.deepEqual(rows("계정 상태 변화").map(r=>r[3]),[null,"3초","0초"]);
  assert.equal(rows("계정 상태 변화")[2][4],2);
});

test("위치와 친구 지도는 중복을 포함한 관심 위치 건수만 표시한다",()=>{
  const places=readData(0,"locations_of_interest.json",{label_values:[
    {label:"관심 위치",vec:[{value:"서울"},{value:"서울"},{value:"부산"},{value:""}]},
    {label:"기타",value:"별도 기록"}
  ]});
  const gps=readData(1,"last_known_location.json",[{title:"GPS"}]);
  const topic=generate([places,gps],[],createSocial()).topics.find(t=>t.id==="locations")!;
  assert.deepEqual(topic.metrics,[["관심 위치",3,"건"]]);
  assert.deepEqual(topic.files,[0]);
  assert.deepEqual(topic.notes,[]);
  assert.deepEqual(topic.tables,[]);
});
