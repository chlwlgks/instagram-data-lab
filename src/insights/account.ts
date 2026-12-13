import { type Topic, type Fact, type Line, day, month, hour, span, time, text, line, groups, dist, freq, median, mean, numeric, pct, metric, table, array, normalized, settingRows, mapped, leafLabels, lengths, dateSummary } from "./core.ts";

function platform(agent:string) {
  const os=/iPad/i.test(agent)?"iPadOS":/iPhone|iOS/i.test(agent)?"iOS":/Android/i.test(agent)?"Android":
    /Windows/i.test(agent)?"Windows":/Macintosh|Mac OS/i.test(agent)?"macOS":/Linux/i.test(agent)?"Linux":"운영체제 미상";
  const client=/^Instagram/i.test(agent)?"Instagram":/^Barcelona/i.test(agent)?"Barcelona":
    /Edg\//i.test(agent)?"Edge":/Firefox|FxiOS/i.test(agent)?"Firefox":/Chrome|CriOS/i.test(agent)?"Chrome":
      /Safari/i.test(agent)?"Safari":agent.split(/[ /]/)[0]||"앱 미상";
  return os+" · "+client;
}
function alias() {
  const values=new Map<string,string>();
  return (s:string)=> {
    if (!s) return "미확인";
    if (!values.has(s)) values.set(s,"#"+(values.size+1));
    return values.get(s)!;
  };
}
export function sessions(t:Topic,rows:Fact[]) {
  const addresses=alias(),cookies=alias();
  const events=rows.filter(r=>["login_activity","logout_activity"].includes(r.key)).sort((a,b)=>a.time-b.time).map(r=>{
    const ip=r.value("IP Address","IP 주소"),cookie=r.value("Cookie Name","쿠키 이름");
    return {r,login:r.key==="login_activity",platform:platform(r.value("User Agent","사용자 에이전트")),
      version:ip.includes(":")?"IPv6":/^\d+\.\d+\.\d+\.\d+$/.test(ip)?"IPv4":"미확인",ip:addresses(ip),cookie:cookies(cookie),
      lang:r.value("Language Code","언어 코드"),port:r.value("Port","포트")};
  });
  const ins=events.filter(e=>e.login), outs=events.filter(e=>!e.login);
  const pairs:Line[]=[], durations:number[]=[];
  const waiting=new Map<string,typeof events[number]>();
  for (const e of events) {
    if (e.cookie==="미확인" || !time(e.r.time)) continue;
    const v=waiting.get(e.cookie);
    if (e.login) waiting.set(e.cookie,e);
    else if (v) {
      waiting.delete(e.cookie);
      const seconds=(e.r.time-v.r.time)/1000;
      durations.push(seconds);
      pairs.push(line([e.cookie,time(v.r.time),time(e.r.time),seconds/60,v.platform,e.platform,
        v.ip==="미확인"||e.ip==="미확인"?null:v.ip===e.ip?"동일":"다름"],v.r.ref));
    }
  }
  if (ins.length) t.notes.push("로그인 "+ins.length+"건 중 같은 쿠키 이름의 로그아웃과 연결한 기록은 "+pairs.length+"건입니다. 나머지 "+(ins.length-pairs.length)+"건의 종료 시각을 추정하지 않았습니다. 두 기록의 간격은 화면 사용 시간이 아닙니다.");
  metric(t,"로그인",ins.length,"건");
  metric(t,"로그아웃",outs.length,"건");
  metric(t,"연결 가능한 쌍",pairs.length,"쌍");
  metric(t,"기록 간격 중앙값",median(durations.map(n=>n/60)),"분");
  function tab(title:string,head:string,key:(e:typeof events[number])=>string,note:string) {
    table(t,title,[head,"로그인","로그아웃","IP 수","쿠키 수","기록일","첫날","마지막 날"],
      Array.from(groups(events,key),([name,items])=>{
        const dates=items.map(v=>v.r.time),logins=items.filter(v=>v.login).length;
        return line([name,logins,items.length-logins,new Set(items.map(v=>v.ip).filter(k=>k!=="미확인")).size,
          new Set(items.map(v=>v.cookie).filter(k=>k!=="미확인")).size,new Set(dates.map(day).filter(Boolean)).size,...span(dates)],items[0].r.ref);
      }).sort((a,b)=>Number(b.cells[1])-Number(a.cells[1])),note,1);
  }
  tab("접속 환경별 비교","환경",e=>e.platform,"사용자 에이전트에서 추정한 앱·운영체제입니다. 실제 기기 대수를 뜻하지 않습니다.");
  tab("시간대별 로그인·로그아웃","시간대",e=>hour(e.r.time)?hour(e.r.time)+"시":"미상","한국 시간 기준입니다.");
  tab("접속 주소별 분포","IP 구분",e=>e.version+" "+e.ip,"동일한 IP 문자열에 같은 번호를 부여했습니다. IP로 지역이나 사람을 추정하지 않습니다.");
  tab("월별 접속","월",e=>month(e.r.time)||"미상","날짜가 확인되는 기록 기준입니다.");
  table(t,"같은 쿠키의 로그인과 로그아웃",["쿠키","로그인","로그아웃","간격(분)","로그인 환경","로그아웃 환경","IP"],
    pairs.sort((a,b)=>Number(b.cells[3])-Number(a.cells[3])),
    "같은 쿠키 이름에서 연속한 로그인과 로그아웃을 한 쌍으로 봅니다. 실제 이용 시간은 알 수 없습니다. 연결되지 않은 로그인 "+(ins.length-pairs.length)+"건, 로그아웃 "+(outs.length-pairs.length)+"건입니다.",3);
  dist(t,"접속 언어","언어 코드",events.map(e=>e.lang||"미제공"));
  dist(t,"접속 포트","포트",events.map(e=>e.port||"미제공"),"포트 기록만으로 네트워크 상태를 판단하지 않습니다.");
  const detail=rows.filter(r=>r.key==="profile_activity");
  table(t,"최근 프로필 접속 대조",["최근 로그인","환경","앱","접속 IP 구분","로그인 목록 같은 IP","위치 정보"],
    detail.map(r=>{
      const ip=addresses(r.value("IP 주소"));
      return line([time(r.date("마지막 로그인")),platform(r.value("사용자 에이전트")),r.value("앱"),ip,ip==="미확인"?null:ins.filter(e=>e.ip===ip).length,r.value("위치")?"있음":"없음"],r.ref);
    }),"접속 목록과 프로필 기록의 시점은 다를 수 있습니다.");
  const devices=rows.filter(r=>r.key==="device_camera_effects_support");
  const ids=alias();
  const info=devices.map(r=>({r,fields:leafLabels(r).filter(f=>f.key!=="기기 ID")}));
  table(t,"기기별 카메라 지원 비교",["기능",...devices.map((r,i)=>"기기 "+(i+1))],
    Array.from(new Set(info.flatMap(v=>v.fields.map(f=>f.key))),key=>line([key,...info.map(v=>v.fields.find(f=>f.key===key)?.value||null)])),
    "내보내기 순서로 기기를 표시합니다. 지원 정보가 없으면 —로 표시합니다.");
  const factors=rows.filter(r=>r.key==="two-factor_authentication");
  table(t,"인증 기기와 기기 목록",["기기 구분","이름 제공","별명 제공","카메라 목록과 ID 일치"],
    factors.map(r=>line([ids(r.value("기기 ID")),r.value("기기 이름")?"예":"아니요",r.value("별명")?"예":"아니요",
      r.value("기기 ID")&&devices.length ? devices.some(v=>v.value("기기 ID")===r.value("기기 ID"))?"예":"아니요":null],r.ref)),
    "기기 기록만으로 현재 인증 설정을 단정하지 않습니다.");
  settingRows(t,[...detail,...factors],"접속과 인증의 세부 설정");
}

const changes:Record<string,string>={"Profile Bio Text":"소개","Profile Name":"프로필 이름",Username:"사용자 이름","Multiple links":"링크"};
export function profile(t:Topic,rows:Fact[]) {
  const edits=rows.filter(r=>r.key==="profile_changes").sort((a,b)=>b.time-a.time).map(r=>{
    const kind=r.value("Changed","변경 항목"),before=r.value("Previous value","이전 값"),after=r.value("New value","새 값");
    return {r,kind:Object.hasOwn(changes,kind)?changes[kind]:kind||"미상",before,after};
  });
  const signup=rows.find(r=>r.key==="signup_details"),info=rows.find(r=>r.key==="instagram_profile_information");
  const milestones=rows.filter(r=>!["profile_changes","profile_status_changes"].includes(r.key))
    .flatMap(r=>[...mapped(r),...leafLabels(r)].filter(f=>time(f.time)).map(f=>({r,key:f.key,date:f.time}))).sort((a,b)=>a.date-b.date);
  const first=info?.date("첫 스토리 타임"),last=info?.date("마지막 스토리 타임");
  if (edits.length) t.notes.push("프로필 변경 "+edits.length+"건 중 소개 변경은 "+edits.filter(e=>e.kind==="소개").length+"건, 사용자 이름 변경은 "+edits.filter(e=>e.kind==="사용자 이름").length+"건입니다. 이름의 변경은 과거 대화와 현재 계정의 연결에 영향을 줄 수 있습니다.");
  if (signup) metric(t,"가입일",day(signup.time));
  metric(t,"프로필 변경",edits.length,"회");
  if (first && last && last>=first) metric(t,"첫·마지막 스토리 간격",Math.floor((last-first)/86400000),"일");
  metric(t,"계정 상태 변경",rows.filter(r=>r.key==="profile_status_changes").length,"회");
  table(t,"프로필 항목별 변경",["항목","변경","비중(%)","변경 후 값 종류","변경 간격 중앙값(일)","첫날","마지막 날"],
    Array.from(groups(edits,e=>e.kind),([key,list])=>{
      const times=list.map(e=>e.r.time).filter(v=>time(v));
      return line([key,list.length,pct(list.length,edits.length),new Set(list.map(v=>v.after).filter(Boolean)).size,
        median(times.slice(1).map((v,i)=>(times[i]-v)/86400000)),...span(times)],list[0].r.ref);
    }).sort((a,b)=>Number(b.cells[1])-Number(a.cells[1])),"변경 후 값이 비어 있으면 고유 값 계산에서 제외합니다.",1);
  table(t,"변경 전후 비교",["시각","항목","이전 값","새 값","글자 수 변화"],
    edits.map(e=>line([time(e.r.time),e.kind,e.before,e.after,lengths(e.after)-lengths(e.before)],e.r.ref)),
    "내보내기 문자열 기준으로 계산하며 값이 비어 있으면 0자로 셉니다.",undefined,true);
  const status=rows.filter(r=>r.key==="profile_status_changes").sort((a,b)=>a.time-b.time);
  table(t,"계정 상태 변화",["기록 시각","상태","직전 변경과 간격(일)"],status.map((r,i)=>line([time(r.time),r.value("Activation Type","유형"),
    i && r.time && status[i-1].time ? (r.time-status[i-1].time)/86400000:null],r.ref)));
  table(t,"가입 이후 주요 시점",["시각","기록","항목","가입일과 간격(일)"],
    milestones.map(m=>line([time(m.date),m.r.name,m.key,signup?.time?Math.floor((m.date-signup.time)/86400000):null],m.r.ref)),
    "개별 항목에 적힌 시각 기준입니다. Edits 등록과 프로필 정보 갱신은 각각의 시각을 사용합니다.");
  const data=rows.filter(r=>!["profile_changes","profile_status_changes"].includes(r.key));
  table(t,"프로필과 가입 정보의 차이",["항목","비교","가입 당시 제공","현재 제공"],
    [["사용자 이름","Username","Username"],["전화번호","Phone Number","전화번호"]].map(([title,key,other])=>{
      const a=signup?.value(key),b=rows.find(r=>r.key===(key==="Username"?"personal_information":"possible_phone_numbers"))?.value(other);
      return line([title,a&&b?normalized(a)===normalized(b)?"일치":"표기 다름":"비교 불가",a?"예":"아니요",b?"예":"아니요"]);
    }),"표기만 대조합니다. 가능한 전화번호가 실제 인증 번호임을 뜻하지 않습니다.");
  settingRows(t,data,"계정·가입·프로필 원본 값");
}

export function locations(t:Topic,rows:Fact[]) {
  const geo=rows.filter(r=>r.key==="last_known_location");
  const base=rows.find(r=>r.key==="profile_based_in");
  const places=rows.filter(r=>r.key==="locations_of_interest").flatMap(r=>r.fields.filter(f=>f.context==="관심 위치").map(f=>f.text)).filter(Boolean);
  const map=rows.filter(r=>r.key==="instagram_friend_map");
  if (places.length||geo.length) t.notes.push("관심 위치 "+places.length+"건과 최근 위치 기록 "+geo.length+"건은 별개입니다. 관심 목록을 방문 이력으로 사용하거나 좌표로 이동 경로를 만들지 않았습니다.");
  metric(t,"관심 위치 표기",new Set(places).size,"개");
  if (geo.length) metric(t,"최근 GPS 기록일",day(geo[0].date("GPS 업로드 시간")||geo[0].time));
  if (map.length) metric(t,"최근 지도 확인",day(map[0].date("마지막으로 친구 지도를 본 시간"))||null);
  table(t,"좌표 정보 비교",["기록일","대략 좌표","정확 좌표","두 좌표 거리(m)"],geo.map(r=>{
    function pair(prefix:string) {
      const a=numeric(r.value(prefix+" 위도")),b=numeric(r.value(prefix+" 경도"));
      return a!==null && b!==null && Math.abs(a)<=90 && Math.abs(b)<=180 ? [a*Math.PI/180,b*Math.PI/180] : null;
    }
    const a=pair("대략적인"),b=pair("정확한");
    const h=a&&b ? Math.sin((a[0]-b[0])/2)**2+Math.cos(a[0])*Math.cos(b[0])*Math.sin((a[1]-b[1])/2)**2:null;
    return line([day(r.time),a?"제공":"미제공",b?"제공":"미제공",h===null?null:12742000*Math.asin(Math.sqrt(Math.min(1,h)))],r.ref);
  }),"두 좌표 사이의 구면거리입니다. 실제 이동 거리나 위치 오차로 볼 수 없습니다.");
  const area=[base?.value("시/군"),base?.value("지역"),base?.value("국가")].filter(Boolean);
  table(t,"관심 위치와 프로필 지역",["관심 위치","프로필 지역과 같은 표기"],places.map(p=>line([p,area.length?area.includes(p)?"예":"아니요":null])),
    "관심 위치는 실제 방문 기록이 아닙니다.",undefined,true);
  table(t,"친구 지도 설정 시점",["항목","시각","상태"],map.flatMap(r=>leafLabels(r).map(f=>line([f.key,time(f.time),f.value],r.ref))),
    "시각이 0이면 미제공으로 처리합니다.",undefined,true);
  settingRows(t,rows.filter(r=>r.key!=="instagram_friend_map"),"위치 세부 값");
}
