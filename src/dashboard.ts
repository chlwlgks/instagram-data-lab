import {glyph} from "./glyph";
import {trendData,type Scale} from "./trend";
import type {Bin,Report} from "./model";
const num = (value:number) => value.toLocaleString("ko-KR");
export const sections = [
  ["overview","한눈에 보기","홈","layout-dashboard"],
  ["analysis","활동 분석","분석","chart-no-axes-combined"],
  ["deep","심층 분석","심층","explore"],
  ["social","계정별 교류","교류","users"],
  ["dm","DM 대화","DM","messages-square"],
  ["records","활동 내역","내역","files"],
  ["files","파일 내역","파일","folder-open"],
] as const;
export function workspace(demo:boolean,period:string) {
  return `<aside class="rail">
    <div class="brand">${glyph("chart-column-big")}<span>인스타그램 데이터 랩</span></div>
    <nav aria-label="리포트 메뉴">${sections.map(([id,name,short,key],i) =>
      `${i===0?"<small>리포트</small>":i===3?"<small>사람과 대화</small>":i===5?"<small>보관함</small>":""}
      <button data-view="${id}" aria-label="${name}">${glyph(key)}<span>${name}</span><b>${short}</b></button>`).join("")}</nav>
    <footer><small>데이터분석 전문가 특강</small></footer>
  </aside>
  <div class="toolbar"><span>${glyph("database")}${demo?"예시 데이터":"내 ZIP"}</span>
    <small>${period}</small>
    <button id="leave">리포트 닫기</button>
    <button id="again" class="primary">${glyph("folder-open")}데이터 열기</button>
  </div><h1 id="page-name" tabindex="-1"></h1>`;
}
export function dashboard(b:Bin,r:Report) {
  const chats = r.social.conversations;
  const metrics = [
    ["활동 수", b.count, "건","analysis"],
    ["활동한 날", Object.keys(b.dates).length,"일","timing"],
    ["주고받은 DM",chats.reduce((s,c)=>s+c.messages.length,0),"건","dm"],
    ["대화방",chats.length,"개","rooms"],
  ] as const;
  return `<section class="summary-grid" aria-label="주요 지표">${metrics.map(([name,n,unit,target]) =>
    `<button data-route="${target}"><span>${name}${glyph("chevron-right")}</span><strong>${num(n)}</strong>${unit}</button>`).join("")}</section>
    <section class="trend"><div class="row"><h2>활동 추이</h2><div class="segment" role="group" aria-label="활동 추이 기준">
    <button data-scale="date">날짜별</button><button data-scale="weekday">요일별</button><button data-scale="hour">시간대별</button></div></div>
    <div id="plot"></div>
    <div class="plot-caption"><small>순위 대상 활동 · 한국 시간${b.missing ? " · 날짜 미상 "+num(b.missing)+"건 제외" : ""}</small><button data-route="changes">기간 비교 ${glyph("arrow-right")}</button></div></section>`;
}
export function mountTrend(b:Bin) {
  const root = document.getElementById("plot")!;
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-scale]");
  function draw(scale:Scale) {
    for (const btn of buttons) btn.setAttribute("aria-pressed", String(btn.dataset.scale===scale));
    const points = trendData(b,scale);
    if (!Object.keys(b.dates).length) {
      root.innerHTML = "<p>날짜가 있는 활동이 없습니다.</p>";
      return;
    }
    const max = Math.max(...points.map(p=>p.count));
    const step = Math.max(1,Math.ceil(max/4));
    const xy = points.map(({count},i)=>[100*(points.length === 1 ? 0.5 : i / (points.length - 1)),100-25*count/step]);
    const line = xy.map(pair=>pair.join(",")).join(" ");
    const peak = points.findIndex(p=>p.count===max);
    const stride = Math.max(1,Math.ceil((points.length-1)/8));
    root.innerHTML = `<div class="axis">${[4,3,2,1,0].map(n=>`<small>${num(step*n)}</small>`).join("")}</div>
      <div class="plot-area">
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
      <defs><linearGradient id="tint" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".21"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/></linearGradient></defs>
      ${points.length>1?`<polygon points="0,100 ${line} 100,100" fill="url(#tint)"/><polyline points="${line}" stroke="currentColor" fill="none" stroke-linejoin="round" stroke-width="2.6" vector-effect="non-scaling-stroke"/>`:""}
      </svg>
      ${points.map(({label,count},i)=>{
        const [x,y]=xy[i];
        const last = i===points.length-1;
        const tick = scale==="date"?label.slice(5,10).replace("-","/"):label;
        const show = last || (i%stride===0 && (points.length-1-i>=stride || !i));
        return `<button class="point" style="left:${x}%;--at:${x/100};--y:${y}%;width:${100/Math.max(1,points.length-1)}%" aria-label="${label} ${num(count)}건" tabindex="${i===peak ? 0 : -1}" aria-pressed="${i===peak}">
        <i></i>${show?`<small class="${!last && (i/stride)%2 && points.length>5?"minor":""}">${tick}</small>`:""}
        <span class="${x<34?"start":x>66?"end":""}">${label} · ${num(count)}건</span></button>`;
      }).join("")}</div>`;
    const dots = root.querySelectorAll<HTMLButtonElement>(".point");
    const plot = root.querySelector<HTMLElement>(".plot-area")!;
    // Pointer and keyboard exploration always take priority over the initial draw.
    const explore = () => plot.classList.add("exploring");
    plot.addEventListener("pointermove", explore, {once:true});
    plot.addEventListener("pointerdown", explore, {once:true});
    plot.addEventListener("focusin", explore, {once:true});
    dots.forEach((dot,i)=>{
      const select=()=>{
        for(const item of dots) {
          item.tabIndex = item===dot ? 0 : -1;
          item.setAttribute("aria-pressed",String(item===dot));
        }
      };
      dot.onpointerenter=select;
      dot.onclick=dot.onfocus=select;
      dot.onkeydown=e=>{
        if (e.key==="ArrowRight"||e.key==="ArrowLeft") {
          e.preventDefault();
          dots[i+(e.key==="ArrowLeft"?-1:1)]?.focus();
        }
      };
    });
  }
  for (const btn of buttons) btn.onclick = () => {
    if (btn.getAttribute("aria-pressed") !== "true") draw(btn.dataset.scale as Scale);
  };
  draw("date");
}
