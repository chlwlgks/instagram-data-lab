import { type Fact, type Topic, text, time, line, table, groups, freq, dist, span, normalized, dateSummary, metric, pct, median, day, month, host, settingRows } from "./core.ts";

const relationshipKeys=["followers","following","close_friends","profiles_you've_favorited","recent_follow_requests",
  "pending_follow_requests","recently_unfollowed_profiles","suggested_profiles_viewed","removed_suggestions","subscriptions_reels"];
export function relationships(t:Topic,rows:Fact[],content:Fact[]) {
  const lists=groups(rows,r=>r.key), accounts=groups(rows.filter(r=>r.account()),r=>r.account());
  const members=(k:string)=>new Set((lists.get(k)||[]).map(r=>r.account()).filter(Boolean));
  const followers=members("followers"),following=members("following");
  const both=lists.has("followers") && lists.has("following");
  const mutual=Array.from(following).filter(n=>followers.has(n));
  const extra=groups(content.filter(r=>r.owner()),r=>r.owner());
  if (both) {
    metric(t,"맞팔로우",mutual.length,"계정");
    metric(t,"팔로잉 중 맞팔",pct(mutual.length,following.size),"%");
    metric(t,"팔로워에만 있음",followers.size-mutual.length,"계정");
    metric(t,"팔로잉에만 있음",following.size-mutual.length,"계정");
  } else metric(t,"사용자 이름 확인",accounts.size,"계정");
  const keys=relationshipKeys.filter(k=>lists.has(k));
  table(t,"각 목록과 팔로우 관계",["목록","고유 계정","팔로워","팔로잉","맞팔","교류 기록 있음","이름 미확인"],keys.map(k=>{
    const list=lists.get(k)!, who=Array.from(members(k));
    return line([list[0].name,who.length,lists.has("followers")?who.filter(v=>followers.has(v)).length:null,
      lists.has("following")?who.filter(v=>following.has(v)).length:null,both?who.filter(v=>followers.has(v)&&following.has(v)).length:null,
      who.filter(v=>extra.has(v)).length,list.filter(r=>!r.account()).length],list[0].ref);
  }),"목록 작성 시점은 서로 다를 수 있습니다. 교류에는 좋아요·댓글·투표·질문·퀴즈·스티커 등 소유자가 확인된 참여를 포함합니다. 추천·요청이 팔로우로 이어졌다고 단정하지 않습니다.",1);
  const closest=members("close_friends"),favorites=members("profiles_you've_favorited");
  if (both && closest.size) {
    const compare=(names:string[])=>names.filter(n=>extra.has(n)).length;
    const close=mutual.filter(n=>closest.has(n)),other=mutual.filter(n=>!closest.has(n));
    if (close.length && other.length) {
      const a=compare(close),b=compare(other);
      t.notes.push("맞팔 계정 중 좋아요·댓글·투표 등 참여 기록이 있는 비율은 친한 친구 목록 안에서 "+pct(a,close.length)!.toFixed(1)+"%("+a+"/"+close.length+"명), 목록 밖에서 "+pct(b,other.length)!.toFixed(1)+"%("+b+"/"+other.length+"명)입니다. 현재 목록과 전체 기간의 기록을 대조해 지정 전후의 변화는 알 수 없습니다.");
      table(t,"친한 친구와 다른 맞팔 계정 비교",["맞팔 계정","전체","참여한 상대","참여 기록 없음","참여한 상대 비중(%)"],
        ([["친한 친구",close.length,a],["목록 밖",other.length,b]] as const).map(([label,size,n])=>
          line([label,size,n,size-n,pct(n,size)])),"현재 맞팔인 계정에 한해 참여 상대의 사용자 이름을 대조합니다. 각 계정에서 참여한 횟수와 무관하게 한 번만 셉니다. DM은 포함하지 않습니다.",4);
    }
  }
  const stats=Array.from(accounts,([name,items])=>{
    const a=items.find(r=>r.key==="followers")?.time,b=items.find(r=>r.key==="following")?.time;
    const d=a&&b ? (a-b)/86400000 : null;
    const who=both ? followers.has(name) ? following.has(name)?"맞팔":"팔로워만":following.has(name)?"팔로잉만":"양쪽 없음" : "목록 부족";
    return {name,items,a,b,d,who,events:extra.get(name)||[]};
  });
  table(t,"계정별 관계와 참여",["계정","관계","참여","친한 친구","즐겨찾기","나를 팔로우","내가 팔로우","두 시점 차이(일)","기타 목록"],
    stats.sort((a,b)=>b.events.length-a.events.length).map(({name,items,who,events,a,b,d})=>
      line([name,who,events.length,closest.has(name)?"포함":null,favorites.has(name)?"포함":null,day(a!),day(b!),d===null?null:Math.abs(d),
        Array.from(new Set(items.filter(r=>!["followers","following","close_friends","profiles_you've_favorited"].includes(r.key)).map(r=>r.name))).join(" · ")],items[0].ref)),
    "정확히 일치하는 사용자 이름만 연결했습니다. 두 시점 차이는 현재 목록에 남은 두 기록의 간격입니다.",2);
  const paired=stats.filter(s=>s.d!==null);
  table(t,"맞팔 시점 비교",["먼저 기록된 쪽","계정","비중(%)","간격 중앙값(일)"],
    Array.from(groups(paired,s=>s.d!>0?"내가 먼저":s.d!<0?"상대가 먼저":"같은 시각"),([k,v])=>
      line([k,v.length,pct(v.length,paired.length),median(v.map(s=>Math.abs(s.d!)))])),
    "시각이 양쪽 모두 있는 맞팔 계정만 포함합니다. 최초 팔로우 이력을 보장하지 않습니다.",1);
  const dated=rows.filter(r=>["followers","following"].includes(r.key) && month(r.time));
  table(t,"현재 목록에 남은 팔로우 시점",["월","나를 팔로우","내가 팔로우","현재 맞팔인 팔로잉"],
    Array.from(groups(dated,r=>month(r.time)),([m,list])=>line([m,list.filter(r=>r.key==="followers").length,
      list.filter(r=>r.key==="following").length,both?list.filter(r=>r.key==="following" && followers.has(r.account())).length:null],list[0].ref))
      .sort((a,b)=>String(b.cells[0]).localeCompare(String(a.cells[0]))),
    "현재 목록에 없는 과거 팔로워를 알 수 없으므로 월별 순증으로 해석할 수 없습니다.",1);
  dateSummary(t,rows);
}

export function contactKey(s:string) {
  const v=normalized(s);
  if (!v) return {kind:"미제공",key:""};
  if (/^[^\s@]+@[^\s@]+$/.test(v)) return {kind:"이메일",key:v};
  if (/^\+?[\d ().-]{5,}$/.test(v)) return {kind:v.startsWith("+")?"국제 형식 전화":"전화",key:v.replace(/[ ().-]/g,"")};
  return {kind:"기타",key:v};
}
export function contacts(t:Topic,rows:Fact[]) {
  const list=rows.map(r=>{
    const info=r.value("Contact Information","연락처 정보","연락처");
    const {kind,key}=contactKey(info);
    const name=[r.value("Last Name","성"),r.value("First Name","이름")].filter(Boolean).join(" ");
    return {r,kind,key,name,info};
  });
  const keys=groups(list.filter(v=>v.key),v=>v.key);
  const names=groups(list.filter(v=>v.name),v=>normalized(v.name));
  const repeated=Array.from(keys.values()).filter(v=>v.length>1);
  const multiple=Array.from(names.values()).filter(v=>new Set(v.map(x=>x.key).filter(Boolean)).size>1);
  t.notes.push("동기화된 "+list.length+"건에서 같은 연락처 값이 반복된 경우는 "+repeated.length+"종입니다. 이름 하나에 여러 연락처가 있는 경우가 "+multiple.length+"건이므로 이름만으로 계정을 연결하지 않았습니다.");
  metric(t,"서로 다른 연락처",keys.size,"개");
  metric(t,"반복 연락처",repeated.length,"개");
  metric(t,"여러 연락처가 있는 이름",multiple.length,"개");
  metric(t,"가져온 시각 미제공",rows.filter(r=>!time(r.time)).length,"건");
  table(t,"연락처 형식과 기록 범위",["유형","기록","고유 값","가져온 날 확인","첫날","마지막 날"],
    Array.from(groups(list,s=>s.kind),([k,v])=>line([k,v.length,new Set(v.map(a=>a.key).filter(Boolean)).size,
      v.filter(a=>day(a.r.time)).length,...span(v.map(a=>a.r.time))],v[0].r.ref)),
    "전화번호에서는 공백·괄호·점·붙임표를 제거하고 이메일의 대소문자를 통일합니다. 국가번호를 임의로 붙이지 않습니다.",1);
  dist(t,"가져온 시점별 분포","월",rows.map(r=>month(r.time)),"가져온 시각을 제공한 기록만 사용합니다.");
  dist(t,"이메일 도메인","도메인",list.filter(v=>v.kind==="이메일").map(v=>v.key.split("@")[1]),"",true);
  table(t,"이름과 연락처의 중복 확인",["이름","유형","같은 이름의 연락처 수","같은 연락처의 이름 수","기록 시각"],
    list.map(v=>line([v.name,v.kind,v.name?new Set(names.get(normalized(v.name))?.map(s=>s.key).filter(Boolean)).size:null,
      v.key?new Set(keys.get(v.key)?.map(s=>s.name).filter(Boolean)).size:null,time(v.r.time)],v.r.ref)),
    "동명이인과 공용 번호가 있을 수 있어 계정·DM과 자동으로 연결하지 않습니다. 전화번호와 이메일은 원본에서 확인할 수 있습니다.",undefined,true);
}

export function threads(t:Topic,rows:Fact[],ig:Set<string>) {
  const views=rows.filter(r=>r.key==="threads/threads_viewed");
  const authors=groups(views,r=>r.owner()||r.value("Author")||"미확인");
  const urls=views.map(r=>r.link()).filter(Boolean);
  if (urls.length) t.notes.push("Threads 폴더의 조회 주소 "+urls.length+"건 중 "+(urls.length-new Set(urls).size)+"건은 같은 주소의 두 번째 이후 기록입니다. Instagram 자료와의 일치는 ‘조회·광고·공유 대조’에서 확인할 수 있습니다.");
  metric(t,"조회한 작성자",Array.from(authors.keys()).filter(k=>k!=="미확인").length,"명");
  metric(t,"고유 게시물 주소",new Set(urls).size,"개");
  metric(t,"같은 주소 반복",urls.length-new Set(urls).size,"회");
  const following=new Set(rows.filter(r=>r.key==="threads/following").map(r=>r.account()).filter(Boolean));
  table(t,"작성자별 조회와 팔로우",["작성자","조회","고유 주소","조회일","Threads 팔로잉","Instagram 동명 계정 팔로잉","최근 조회"],
    Array.from(authors,([name,items])=>line([name,items.length,new Set(items.map(r=>r.link()).filter(Boolean)).size,
      new Set(items.map(r=>day(r.time)).filter(Boolean)).size,following.has(name)?"포함":null,ig.has(name)?"포함":null,
      span(items.map(r=>r.time))[1]],items[0].ref)).sort((a,b)=>Number(b.cells[1])-Number(a.cells[1])),
    "사용자 이름이 같은 경우에만 목록과 대조합니다. 서비스 간 동일인 여부를 판단하지 않습니다.",1);
  table(t,"팔로우·요청·취소",["목록","계정","같은 이름의 조회 기록","시각"],rows.filter(r=>/follow/.test(r.key))
    .map(r=>line([r.name,r.account(),r.account()?authors.get(r.account())?.length||0:null,time(r.time)],r.ref)));
  dist(t,"Threads 검색어","검색어",rows.filter(r=>r.key.includes("search")).map(r=>r.value("Search","검색어")));
  settingRows(t,rows.filter(r=>r.key==="threads/personal_information"),"Threads 가입·프로필·배지");
  dateSummary(t,rows);
}
