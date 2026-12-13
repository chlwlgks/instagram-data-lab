import { type Fact, type Topic, array, day, time, span, text, line, table, groups, freq, dist, metric, numeric, sum, pct, settingRows, leafLabels, words, lengths, median } from "./core.ts";
import { dictValue } from "./ads.ts";

const delta=(start:number,end:number,seconds=1)=>end>=start && start>0 ? (end-start)/(seconds*1000) : null;
export function settings(t:Topic,rows:Fact[]) {
  const prefs=rows.filter(r=>r.key==="notification_preferences");
  const apps=rows.filter(r=>r.key==="expired_apps");
  const policy=rows.filter(r=>["notification_of_privacy_policy_updates","consents","your_activity_off_meta_technologies_settings"].includes(r.key));
  const channel=(r:Fact)=>r.value("채널","Channel")||"미상";
  const value=(r:Fact)=>r.value("값","Value")||"미제공";
  const options=Array.from(new Set(prefs.map(value)));
  if (prefs.length) t.notes.push("알림 설정 "+prefs.length+"개 중 "+prefs.filter(r=>value(r)==="해제").length+"개가 해제 상태입니다. 실제 알림 수신 빈도는 이 설정만으로 알 수 없습니다.");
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
  const exports=rows.filter(r=>r.key==="your_information_download_requests");
  const surveys=rows.filter(r=>r.key==="surveys");
  const surveyData=surveys.map((r,i)=>({r,i,fields:r.fields.filter(f=>f.key==="설문조사 응답").flatMap(f=>array(f.node.vec))
    .map(v=>({q:dictValue(v,"질문"),a:dictValue(v,"응답")}))}));
  const pairs=surveyData.flatMap(s=>s.fields);
  const attempts=exports.map(r=>numeric(r.value("파일 다운로드 시도 횟수"))).filter(n=>n!==null);
  if (exports.length) {
    metric(t,"내보내기 요청",exports.length,"건");
    metric(t,"다운로드 시도",attempts.length?sum(attempts):null,"회");
  }
  if (surveys.length) {
    t.notes.push("설문 "+surveys.length+"개 중 완료 시각이 남은 설문은 "+surveys.filter(r=>r.date("설문조사 완료 시간")).length+"개입니다. 응답이 비어 있어도 중간에 그만뒀다고 단정하지 않습니다.");
    metric(t,"설문 응답 칸",pairs.length,"개");
    metric(t,"응답 값이 있는 비중",pct(pairs.filter(f=>f.a).length,pairs.length),"%");
  }
  table(t,"요청별 내보내기 범위",["완료 시각","형식","품질","시작일","종료일","두 날짜 차이(일)","다운로드 시도","보관함 확인"],
    exports.map(r=>line([time(r.date("요청 완료 시간")),r.value("출력 형식"),r.value("미디어 품질"),day(r.date("시작 날짜")),day(r.date("종료 날짜")),
      delta(r.date("시작 날짜"),r.date("종료 날짜"),86400),numeric(r.value("파일 다운로드 시도 횟수")),r.value("이 보관함 확인 여부")],r.ref)),
    "요청 대상 기간과 요청 처리 시간을 구분합니다. 시작과 종료가 불명확하면 일수를 계산하지 않습니다.");
  table(t,"설문별 응답 상태",["설문","시작 시각","완료 시각","소요(초)","응답 칸","값 있음","값 비중(%)","최근 갱신"],
    surveyData.map(({r,i,fields})=>{
      const start=r.date("설문조사 시작 시간"),end=r.date("설문조사 완료 시간");
      const answered=fields.filter(f=>f.a).length;
      return line([i+1,time(start),time(end),delta(start,end),fields.length,answered,pct(answered,fields.length),time(r.date("마지막 업데이트 시간"))],r.ref);
    }),"완료 시간이 없으면 소요 시간을 추정하지 않습니다.");
  table(t,"설문별 질문과 응답",["설문","질문","응답","응답 길이(자)"],surveyData.flatMap(s=>s.fields.map(f=>
    line([s.i+1,f.q,f.a,lengths(f.a)],s.r.ref))),"",undefined,true);
  settingRows(t,exports,"요청 조건 전체");
}
export function shopping(t:Topic,rows:Fact[]) {
  const products=rows.filter(r=>r.key==="recently_viewed_items").flatMap(r=>r.fields.filter(f=>Array.isArray(f.node.vec))
    .flatMap(f=>array(f.node.vec).map(node=>({r,name:text(node.value)}))));
  const checkout=rows.filter(r=>r.key==="checkout_payment_information"),eligible=rows.filter(r=>r.key==="eligibility");
  const productNames=products.map(v=>v.name).filter(Boolean);
  if (products.length) t.notes.push("상품 조회 "+products.length+"건에서 상품명 "+new Set(productNames).size+"종을 확인했습니다. 결제 프로필이 있어도 구매·지출 증거로 사용할 수 없습니다.");
  metric(t,"고유 상품명",new Set(productNames).size,"개");
  metric(t,"중복 상품명 기록",productNames.length-new Set(productNames).size,"건");
  if (checkout.length) metric(t,"결제 정보 갱신일",day(checkout[0].date("업데이트 시간"))||null);
  dist(t,"최근 조회한 상품","상품명",productNames,"조회 기록은 구매 또는 지출 내역을 뜻하지 않습니다.");
  dist(t,"상품명에서 반복된 표현","표현",productNames.flatMap(words).filter((v,_,a)=>a.indexOf(v)!==a.lastIndexOf(v)));
  table(t,"결제 프로필의 등록 상태",["수단","항목","값 있음","인증 시각 제공"],
    checkout.flatMap(r=>r.fields.filter(f=>f.key && Array.isArray(f.node.dict) && !f.context).map(f=>{
      const data=array(f.node.dict);
      return line([f.key,data.length,data.filter(n=>array(n.dict).some(k=>text(k.value))).length,
        data.filter(n=>array(n.dict).some(k=>k.label==="인증 시간" && Number(k.timestamp_value)>0)).length],r.ref);
    })),"개인 식별값은 세부 필드에서만 확인할 수 있습니다. 등록 상태만으로 결제 여부를 판단하지 않습니다.");
  table(t,"수익화 제품별 자격",["제품","결정","이유"],eligible.map(r=>line([r.value("제품명"),r.value("결정"),r.value("이유")],r.ref)),
    "내보내기 당시 제공된 결정과 사유입니다.");
  settingRows(t,checkout,"결제 관련 세부 정보");
}
