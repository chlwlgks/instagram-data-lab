import { type Fact, type Topic, array, day, time, span, line, table, groups, freq, metric, numeric, sum, pct, settingRows, leafLabels, lengths, median } from "./core.ts";
import { dictValue } from "./ads.ts";

const delta=(start:number,end:number,seconds=1)=>end>=start && start>0 ? (end-start)/(seconds*1000) : null;
export function settings(t:Topic,rows:Fact[]) {
  const prefs=rows.filter(r=>r.key==="notification_preferences");
  const apps=rows.filter(r=>r.key==="expired_apps");
  const policy=rows.filter(r=>["notification_of_privacy_policy_updates","consents","your_activity_off_meta_technologies_settings"].includes(r.key));
  const channel=(r:Fact)=>r.value("채널","Channel")||"미상";
  const value=(r:Fact)=>r.value("값","Value")||"미제공";
  const options=Array.from(new Set(prefs.map(value)));
  if (prefs.length) t.notes.push("알림 설정 "+prefs.length+"개 중 "+prefs.filter(r=>value(r)==="해제").length+"개가 해제 상태입니다.");
  metric(t,"알림 채널",new Set(prefs.map(channel)).size,"개");
  metric(t,"알림 설정 중 해제",pct(prefs.filter(r=>value(r)==="해제").length,prefs.length),"%");
  metric(t,"만료된 연결 앱",apps.length,"개");
  table(t,"채널별 알림 설정",["채널","설정 수",...options,"해제 비중(%)","최근 업데이트"],
    Array.from(groups(prefs,channel),([k,items])=>{
      const counts=options.map(v=>items.filter(r=>value(r)===v).length);
      return line([k,items.length,...counts,pct(items.filter(r=>value(r)==="해제").length,items.length),
        span(items.map(r=>r.date("업데이트 시간")||r.time))[1]],items[0].ref);
    }),"‘해제’로 명시된 설정만 해제에 포함합니다. 실제 알림 수신 건수와는 다릅니다.",1);
  const channels=Array.from(new Set(prefs.map(channel)));
  table(t,"항목별 알림 차이",["알림 유형",...channels],Array.from(groups(prefs,r=>r.value("알림 유형")||"미상"),([k,items])=>
    line([k,...channels.map(c=>items.filter(r=>channel(r)===c).map(value).join(" · "))],items[0].ref)),
    "같은 채널에 설정이 여러 개면 모두 표시합니다.");
  table(t,"연결 앱의 활동 기간",["앱","추가일","마지막 활동","두 시점 간격(일)","앱 ID 제공"],
    apps.map(r=>line([r.value("이름","Name"),day(r.date("추가됨")),day(r.date("마지막 활동 시간")),
      delta(r.date("추가됨"),r.date("마지막 활동 시간"),86400),r.value("이 앱에서 회원님의 ID")?"예":"아니요"],r.ref)),
    "마지막 활동과 실제 만료 시각은 다를 수 있습니다.");
  const events=policy.flatMap(r=>leafLabels(r).filter(f=>f.time||/\d{4}-\d{2}-\d{2}/.test(f.key))
    .map(f=>({r,key:f.key,date:time(f.time)||f.key.match(/\d{4}-\d{2}-\d{2}/)?.[0]||"",value:f.value})));
  table(t,"동의·정책·외부 활동 시점",["시각","기록","항목","제공된 값"],
    events.sort((a,b)=>b.date.localeCompare(a.date)).map(s=>line([s.date,s.r.name,s.key,s.value],s.r.ref)),
    "날짜만 있는 항목은 시각을 추정하지 않습니다.");
  const off=policy.filter(r=>r.key==="your_activity_off_meta_technologies_settings");
  table(t,"외부 활동 제어 사용 내역",["전체","내역 지우기","연결 활성화","연결 비활성화","세 항목 합계와 차이"],
    off.map(r=>{
      const total=numeric(r.value("Combined number of times you've used these privacy settings"));
      const items=[numeric(r.value("Number of times you used clear history settings")),numeric(r.value("프로필 연결 설정 활성화를 사용한 횟수")),
        numeric(r.value("프로필 연결 설정 비활성화를 사용한 횟수"))];
      return line([total,...items,total!==null && items.every(n=>n!==null)?total-sum(items):null],r.ref);
    }),"각 설정에 기록된 횟수입니다. 현재 연결 상태는 아래 설정에서 확인할 수 있습니다.");
  settingRows(t,policy,"동의와 개인정보 설정",false);
}

export function requests(t:Topic,rows:Fact[]) {
  const attempts=rows.map(r=>numeric(r.value("파일 다운로드 시도 횟수"))).filter(n=>n!==null);
  metric(t,"내 정보 다운로드 요청",rows.length,"건");
  metric(t,"파일 다운로드 시도",attempts.length?sum(attempts):null,"회");
  table(t,"요청별 다운로드 범위",["완료 시각","형식","품질","시작일","종료일","대상 기간(일)","다운로드 시도","보관함 확인"],
    rows.map(r=>line([time(r.date("요청 완료 시간")),r.value("출력 형식"),r.value("미디어 품질"),day(r.date("시작 날짜")),day(r.date("종료 날짜")),
      delta(r.date("시작 날짜"),r.date("종료 날짜"),86400),numeric(r.value("파일 다운로드 시도 횟수")),r.value("이 보관함 확인 여부")],r.ref)),
    "대상 기간은 종료일과 시작일의 차이입니다. 다운로드 시도에는 같은 파일을 여러 번 받으려 한 경우도 포함됩니다.");
  settingRows(t,rows,"요청 조건 전체");
}

export function surveys(t:Topic,rows:Fact[]) {
  const surveyData=rows.map((r,i)=>({r,i,fields:r.fields.filter(f=>f.key==="설문조사 응답").flatMap(f=>array(f.node.vec))
    .map(v=>({q:dictValue(v,"질문"),a:dictValue(v,"응답")}))}));
  const pairs=surveyData.flatMap(s=>s.fields);
  metric(t,"설문 기록",rows.length,"건");
  metric(t,"완료 시각이 있는 설문",rows.filter(r=>r.date("설문조사 완료 시간")).length,"건");
  metric(t,"설문 응답 항목",pairs.length,"개");
  metric(t,"답변이 기록된 항목 비율",pct(pairs.filter(f=>f.a).length,pairs.length),"%");
  t.notes.push("Instagram이 광고나 추천 게시물 등에 대해 물어본 설문입니다. 스토리 투표는 ‘좋아요·댓글·스토리 참여’에서 확인할 수 있습니다.");
  table(t,"설문별 응답 상태",["설문","시작 시각","완료 시각","소요(초)","응답 항목","답변 있음","답변 기록 비율(%)","최근 갱신"],
    surveyData.map(({r,i,fields})=>{
      const start=r.date("설문조사 시작 시간"),end=r.date("설문조사 완료 시간");
      const answered=fields.filter(f=>f.a).length;
      return line([i+1,time(start),time(end),delta(start,end),fields.length,answered,pct(answered,fields.length),time(r.date("마지막 업데이트 시간"))],r.ref);
    }),"질문이나 답변이 비어 있는 항목도 전체에 포함합니다. 답변이 비어 있어도 실제로 응답하지 않았다고 단정할 수 없습니다.");
  table(t,"설문별 질문과 응답",["설문","질문","응답","응답 길이(자)"],surveyData.flatMap(s=>s.fields.map(f=>
    line([s.i+1,f.q,f.a,lengths(f.a)],s.r.ref))),"",undefined,true);
}
export function shopping(t:Topic,rows:Fact[]) {
  const count=sum(rows.flatMap(r=>r.fields.map(f=>array(f.node.vec).length)));
  metric(t,"상품 조회",count,"건");
}
