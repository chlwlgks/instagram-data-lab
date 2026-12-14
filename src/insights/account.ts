import { type Topic, type Fact, type Line, day, month, hour, span, time, text, line, groups, dist, freq, median, mean, pct, metric, table, array, normalized, settingRows, mapped, leafLabels, lengths, dateSummary } from "./core.ts";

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
  const pairs:Line[]=[];
  const waiting=new Map<string,typeof events[number]>();
  for (const e of events) {
    if (e.cookie==="미확인" || !time(e.r.time)) continue;
    const v=waiting.get(e.cookie);
    if (e.login) waiting.set(e.cookie,e);
    else if (v) {
      waiting.delete(e.cookie);
      const seconds=(e.r.time-v.r.time)/1000;
      pairs.push(line([e.cookie,time(v.r.time),time(e.r.time),seconds/60,v.platform,e.platform,
        v.ip==="미확인"||e.ip==="미확인"?null:v.ip===e.ip?"동일":"다름"],v.r.ref));
    }
  }
  metric(t,"로그인",ins.length,"건");
  metric(t,"로그아웃",outs.length,"건");
  function tab(title:string,head:string,key:(e:typeof events[number])=>string,note:string) {
    table(t,title,[head,"로그인","로그아웃","IP 수","쿠키 수","기록일","첫날","마지막 날"],
      Array.from(groups(events,key),([name,items])=>{
        const dates=items.map(v=>v.r.time),logins=items.filter(v=>v.login).length;
        return line([name,logins,items.length-logins,new Set(items.map(v=>v.ip).filter(k=>k!=="미확인")).size,
          new Set(items.map(v=>v.cookie).filter(k=>k!=="미확인")).size,new Set(dates.map(day).filter(Boolean)).size,...span(dates)],items[0].r.ref);
      }).sort((a,b)=>Number(b.cells[1])-Number(a.cells[1])),note,1);
  }
  tab("접속 환경별 비교","환경",e=>e.platform,"사용자 에이전트에서 추정한 앱·운영체제입니다. 실제 기기 대수를 뜻하지 않습니다.");
  tab("시간대별 로그인·로그아웃","시간대",e=>hour(e.r.time)?hour(e.r.time)+"시":"미상","");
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
function elapsed(ms:number) {
  const seconds=ms/1000;
  const parts=[Math.floor(seconds/86400),Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,Number((seconds%60).toFixed(3))];
  return parts.map((n,i)=>n?n+["일","시간","분","초"][i]:"").filter(Boolean).join(" ") || "0초";
}
function statusHistory(t:Topic,rows:Fact[]) {
  const status=rows.filter(r=>r.key==="profile_status_changes")
    .map(r=>({r,code:r.value("Activation Type","유형","활성화 유형")||"미상",date:day(r.time)}))
    .sort((a,b)=>(a.r.time||Infinity)-(b.r.time||Infinity));
  metric(t,"계정 상태 변경",status.length,"건");
  if (!status.length) return;
  const dated=status.filter(s=>s.date);
  const days=groups(dated,s=>s.date);
  const types=groups(status,s=>s.code);
  const same=groups(dated,s=>JSON.stringify([s.code,time(s.r.time)]));
  if (dated.length) {
    const first=dated[0].date,last=dated.at(-1)!.date;
    const window=first===last?first+"에":first+"부터 "+last+"까지";
    t.notes.push(window+" 계정 상태 기록 "+dated.length+"건이 남았습니다. "+(days.size>1?"기록이 있는 날은 "+days.size+"일입니다. ":"")+
      (types.size===1 && status[0].code!=="미상"?"모두 같은 상태 코드입니다. ":"")+
      (same.size<dated.length?"같은 초에 같은 코드로 남은 기록을 묶으면 "+same.size+"건입니다.":""));
  }
  if (types.has("prevent_from_checkpointed"))
    t.notes.push("‘prevent_from_checkpointed’는 내보내기 파일에 적힌 상태 코드입니다. 이 기록만으로는 계정이 잠겼거나 해제됐는지 알 수 없습니다.");
  table(t,"날짜별 계정 상태 기록",["날짜","기록 수","서로 다른 시각 수","첫 기록","마지막 기록","첫 기록부터 마지막까지","상태 코드"],
    Array.from(days,([date,list])=>{
      const first=list[0].r,last=list.at(-1)!.r;
      return line([date,list.length,new Set(list.map(s=>time(s.r.time))).size,time(first.time).slice(11),time(last.time).slice(11),
        list.length>1?elapsed(last.time-first.time):null,[...new Set(list.map(s=>s.code))].join(", ")],first.ref);
    }).reverse(),"한국 시간 기준입니다. 같은 초에 남은 기록도 원본 건수에 모두 포함합니다.",1);
  table(t,"계정 상태 변화",["기록 시각","상태 코드","직전 기록과 비교","직전 기록과 간격","같은 초의 동일 코드 기록 수"],
    status.map(({r,code,date},i)=>{
      const prev=i && date?status[i-1]:undefined;
      const comparison=!date?"시각 미상":!prev?"첫 기록":code==="미상" || prev.code==="미상"?"비교 불가":prev.code===code?"같은 코드":"다른 코드";
      return line([time(r.time),code,comparison,prev?elapsed(r.time-prev.r.time):null,
        date?same.get(JSON.stringify([code,time(r.time)]))!.length:null],r.ref);
    }),"같은 코드가 반복되어도 각각 별개의 상태 변경인지는 확인할 수 없습니다.");
  table(t,"계정 상태 코드별 기록",["상태 코드","기록 수","비중(%)","기록일 수","첫 기록","마지막 기록"],
    Array.from(types,([code,list])=>{
      const dates=list.filter(s=>s.date);
      return line([code,list.length,pct(list.length,status.length),new Set(dates.map(s=>s.date)).size,
        dates.length?time(dates[0].r.time):null,dates.length?time(dates.at(-1)!.r.time):null],list[0].r.ref);
    }),"시각이 없는 항목은 기록 수에만 포함합니다.",1);
}
export function profile(t:Topic,rows:Fact[]) {
  const edits=rows.filter(r=>r.key==="profile_changes").sort((a,b)=>(b.time||0)-(a.time||0)).map(r=>{
    const kind=r.value("Changed","변경 항목"),before=r.value("Previous value","이전 값"),after=r.value("New value","새 값");
    const fields=r.raw.string_map_data;
    const known=(a:string,b:string)=>typeof (fields?.[a]?.value??fields?.[b]?.value)==="string";
    const action=!known("Previous value","이전 값") || !known("New value","새 값")?"미확인":
      before===after?"같은 값":!before?"추가":!after?"삭제":"수정";
    return {r,kind:Object.hasOwn(changes,kind)?changes[kind]:kind||"미상",before,after,action};
  });
  const signup=rows.find(r=>r.key==="signup_details");
  const milestones=rows.filter(r=>!["profile_changes","profile_status_changes"].includes(r.key))
    .flatMap(r=>[...mapped(r),...leafLabels(r)].filter(f=>time(f.time)).map(f=>({r,key:f.key,date:f.time}))).sort((a,b)=>a.date-b.date);
  const byKind=Array.from(groups(edits,e=>e.kind)).sort((a,b)=>b[1].length-a[1].length);
  const dates=groups(edits.filter(e=>day(e.r.time)),e=>day(e.r.time));
  if (edits.length) {
    const top=byKind[0][1].length;
    const names=byKind.filter(([,v])=>v.length===top).map(([k])=>k);
    t.notes.push("프로필 변경 "+edits.length+"건 중 가장 자주 바꾼 항목은 "+names.join(", ")+"입니다. "+
      (names.length>1?"각각 ":"")+top+"건("+pct(top,edits.length)!.toFixed(1)+"%)을 차지했습니다.");
  }
  if (dates.size) {
    const latest=edits[0];
    const repeated=Array.from(dates.values()).filter(v=>v.length>1).length;
    t.notes.push("가장 최근에는 "+day(latest.r.time)+"에 ‘"+latest.kind+"’ 항목을 변경했습니다."+
      (repeated?" 하루에 여러 번 변경한 날은 "+repeated+"일입니다.":""));
  }
  if (signup) metric(t,"가입일",day(signup.time));
  metric(t,"프로필 변경",edits.length,"회");
  const gaps=new Map<Fact,string>();
  table(t,"프로필 항목별 변경",["항목","변경","비중(%)","추가","수정","삭제","같은 값","미확인","변경 후 값 종류","변경 간격 중앙값","첫날","마지막 날"],
    byKind.map(([key,list])=>{
      const times=list.map(e=>e.r.time).filter(v=>time(v));
      const intervals=times.slice(1).map((v,i)=>times[i]-v);
      intervals.forEach((v,i)=>gaps.set(list[i].r,elapsed(v)));
      const typical=median(intervals);
      return line([key,list.length,pct(list.length,edits.length),
        ...["추가","수정","삭제","같은 값","미확인"].map(a=>list.filter(e=>e.action===a).length),
        new Set(list.map(v=>v.after).filter(Boolean)).size,
        typical===null?null:elapsed(typical),...span(times)],list[0].r.ref);
    }),"빈 값에 내용을 넣으면 추가, 내용을 비우면 삭제로 셉니다. 전후 필드가 누락되면 미확인으로 분류하고 빈 값은 값 종류에서 제외합니다.",1);
  const kinds=byKind.map(([key])=>key);
  table(t,"연도별 프로필 변경",["연도","변경 수","변경한 날",...kinds],
    Array.from(groups(edits.filter(e=>day(e.r.time)),e=>day(e.r.time).slice(0,4)),([year,list])=>
      line([year,list.length,new Set(list.map(e=>day(e.r.time))).size,...kinds.map(k=>list.filter(e=>e.kind===k).length)],list[0].r.ref)),
    "날짜가 확인되는 변경만 집계합니다.",1);
  table(t,"날짜별 프로필 변경",["날짜","변경 수","변경 순서","첫 변경부터 마지막까지"],
    Array.from(dates,([date,list])=>line([date,list.length,list.slice().reverse().map(e=>e.kind+"("+e.action+")").join(" → "),
      list.length>1?elapsed(list[0].r.time-list.at(-1)!.r.time):null],list[0].r.ref)),
    "같은 날 여러 항목을 바꾼 경우 시간순으로 표시합니다.",1);
  table(t,"변경 전후 비교",["시각","항목","구분","이전 값","새 값","글자 수 변화","같은 항목의 직전 변경과 간격"],
    edits.map(e=>line([time(e.r.time),e.kind,e.action,e.before,e.after,e.action==="미확인"?null:lengths(e.after)-lengths(e.before),gaps.get(e.r)??null],e.r.ref)),
    "글자 수는 내보내기 문자열 기준입니다. 같은 항목의 직전 기록이 있을 때만 간격을 표시합니다.",undefined,true);
  statusHistory(t,rows);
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
  const count=rows.reduce((n,r)=>n+r.fields.filter(f=>f.context==="관심 위치" && f.text).length,0);
  metric(t,"관심 위치",count,"건");
}
