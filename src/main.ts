import { detailsPanel } from "./insights/panel";
import { dashboard, mountTrend } from "./dashboard";
import { reportMenu, reportNavigation, workspace, type Page } from "./navigation";
import { sectionFor } from "./mediaGallery";
import { glyph } from "./glyph";
import { icon } from "./icons";
import { recordViewer } from "./recordViewer";
import { socialPanel } from "./social";
import { closeDialog, observeCharts, showDialog, trackSelection } from "./motion";
import "./style.css";
import "./workspace.css";
import "./insights.css";
import "./brief.css";
import "./motion.css";
import { mediaSample, createSampler, addSamples, type Sample } from "./insights/samples";
import { hasDMComparison, headline, renderBrief } from "./brief";
import { compareRooms, periodBlock, privateRoomTable } from "./compare";
import { dmStats, orderConversations } from "./dmStats";
import { comparePeriods, concentration } from "./patterns";
import { activities, label } from "./catalog";
import { bin, merge, ranking, type Report, type Bin } from "./model";
const app = document.querySelector<HTMLElement>("#app")!;

// A click can move focus to another control, including a search or date field.
// Keep that focus, but show its outline only when navigating with the keyboard.
document.addEventListener("pointerdown", () => app.toggleAttribute("data-pointer", true), true);
document.addEventListener("keydown", event => {
  if (event.key === "Tab" || event.key.startsWith("Arrow")) app.removeAttribute("data-pointer");
}, true);

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const num = (n: number) => n.toLocaleString("ko-KR");
const size = (bytes: number) => {
  if (bytes < 1_000) return bytes + " B";
  if (bytes < 1_000_000) return (bytes / 1_000).toFixed(1) + " KB";
  if (bytes < 1_000_000_000) return (bytes / 1_000_000).toFixed(1) + " MB";
  return (bytes / 1_000_000_000).toFixed(1) + " GB";
};
const opts = (keys: string[], names: (k: string) => string = label) =>
  keys
    .map((k) => '<option value="' + esc(k) + '">' + esc(names(k)) + "</option>")
    .join("");
const stamp = (n: number) =>
  Number.isFinite(n)
    ? new Date(n + 32400000).toISOString().slice(0, 10).replaceAll("-", ". ")
    : "—";
let loading: AbortController | undefined;
let worker: Worker | undefined,
  epoch = 0;
let dispose: (()=>void) | undefined;
function openImporter() {
  epoch++;
  loading?.abort();
  loading = undefined;
  worker?.terminate();
  worker = undefined;
  const standalone = !dispose;
  const overlay = standalone ? document.createElement("section") : document.createElement("dialog");
  overlay.id = "importer";
  overlay.setAttribute("aria-labelledby", "import-title");
  if (standalone) { app.replaceChildren(); window.scrollTo(0,0); }
  app.append(overlay);
  overlay.onclose = () => overlay.remove();

  overlay.innerHTML = standalone
    ? `<div class="import-heading">
        <h1 id="import-title">${glyph("chart-column-big")}인스타그램 데이터 랩</h1>
      </div>`
    : `<div class="row"><h2 id="import-title" tabindex="-1" autofocus>데이터 열기</h2><button id="dismiss" aria-label="닫기">${glyph("x")}</button></div>`;
  overlay.insertAdjacentHTML("beforeend", `
  <div class="landing"><section class="intro">
    <button class="dropzone" id="choose">${glyph("file-archive")}<strong>ZIP 파일 열기</strong><span>인스타그램 ZIP 파일을 끌어 놓거나 선택하세요.</span></button>
    <input id="file" type="file" accept=".zip,application/zip" hidden>
    <p role="alert" id="error"></p>
  </section></div>
  <div class="sample-actions"><button id="demo">예시 데이터로 실습하기 ${icon("arrow")}</button></div>`);
  if (overlay instanceof HTMLDialogElement) {
    showDialog(overlay, openImporter);
    el("dismiss").onclick = () => closeDialog(overlay);
  }
  const choose = el<HTMLButtonElement>("choose"),
    demo = el<HTMLButtonElement>("demo"),
    file = el<HTMLInputElement>("file");
  choose.onclick = () => file.click();
  file.onchange = () => { if (file.files?.length) selectZip(file.files); };
  demo.onclick = () => void run(null, true);
}
function selectZip(files: FileList) {
  if (files.length !== 1 || !/\.zip$/i.test(files[0].name) || !files[0].size) {
    el("error").textContent = "비어 있지 않은 ZIP 파일 한 개를 선택해 주세요.";
    el<HTMLInputElement>("file").value = "";
    el("choose").focus();
    return;
  }
  void run(files[0], false);
}
// Open the importer when dragging a ZIP over a report.
window.addEventListener("dragover", event => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  app.toggleAttribute("data-pointer", true);
  if (dispose && !el("importer") && !document.querySelector("dialog[open]")) openImporter();
  document.querySelector(".landing")?.classList.add("dragging");
});
window.addEventListener("dragleave", event => {
  if (!event.relatedTarget) document.querySelector(".landing")?.classList.remove("dragging");
});
window.addEventListener("drop", event => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  const landing = document.querySelector(".landing");
  if (!landing) return;
  landing.classList.remove("dragging");
  selectZip(event.dataTransfer.files);
});
function rankBars(r: Report, order: string[]) {
  const max = r.groups[order[0]]?.count || 1;
  return `<ol class="rank-bars">${order.map(k => {
    const count = r.groups[k].count;
    return `<li><span>${esc(label(k))}</span><b>${num(count)}건</b><i aria-hidden="true"><u style="width:${100 * count / max}%"></u></i></li>`;
  }).join("")}</ol>`;
}
async function run(file: File | null, demo: boolean) {
  loading?.abort();
  loading = new AbortController();
  const {signal} = loading;
  worker?.terminate();
  dispose?.();
  dispose = undefined;
  const importer = el("importer");
  if (importer instanceof HTMLDialogElement) importer.close();
  importer?.remove();
  const id = ++epoch;
  app.innerHTML = `<div class="loading-screen"><section class="loading" aria-labelledby="loading-title">
    <svg class="loading-chart" viewBox="0 0 120 80" aria-hidden="true">
      <circle cx="60" cy="40" r="40" fill="#fff2f6"/>
      <g fill="currentColor">
        <rect x="37" y="40" width="12" height="20" rx="5" fill="#ee98b7"/>
        <rect x="54" y="19" width="12" height="41" rx="5"/>
        <rect x="71" y="30" width="12" height="30" rx="5" fill="#db578c"/>

      </g>
    </svg>
    <h1 id="loading-title">활동 기록 분석 중</h1>
    <p id="loading-file">${file ? "선택한 ZIP 파일 · " + size(file.size) : "예시 ZIP 파일"}</p>
    <div class="loading-info">
      <span role="status" id="status">${demo ? "예시 데이터 받는 중…" : "파일 여는 중…"}</span>
      <strong id="percent" aria-hidden="true"></strong>
    </div>
    <progress id="progress" value="0" aria-label="ZIP 파일 처리 진행률"></progress>
    <div class="loading-footer">
      <button id="cancel">취소</button>
    </div>
  </section></div>`;
  el("cancel").focus({preventScroll:true});
  window.scrollTo(0,0);
  el("cancel").onclick = () => { openImporter(); el("choose").focus(); };
  function fail(message: string) {
    if (id !== epoch) return;
    openImporter();
    el("error").textContent = message;
    el(demo ? "demo" : "choose").focus();
  }
  try {
    let source: Blob;
    if (demo) {
      const res = await fetch(import.meta.env.BASE_URL + "example.zip", {signal});
      if (!res.ok) throw Error();
      source = await res.blob();
    } else source = file!;
    if (id !== epoch) return;
    if (demo) {
      el("loading-file").textContent = "예시 ZIP 파일 · " + size(source.size);
      el("status").textContent = "파일 여는 중…";
    }
    worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onerror = () =>
      fail("분석을 마치지 못했습니다. 파일을 다시 선택해 주세요.");
    let done = 0, total = 0;
    let frame: number | undefined;
    function renderProgress() {
      frame = undefined;
      if (id !== epoch) return;
      const p = el<HTMLProgressElement>("progress");
      p.max = total;
      p.value = done;
      el("percent").textContent = Math.floor(100 * done / total) + "%";
      el("status").textContent = done === total
        ? "리포트 준비 중…"
        : "기록 읽는 중…";
    }
    const measure=createSampler(signal);
    const samples=new Map<number,Sample>();
    worker.onmessage = async ({ data,ports }) => {
      if (id !== epoch) return;
      if (data.sample) {
        const {file,index,blob}=data.sample;
        const item=mediaSample(file,index);
        samples.set(index,item);
        try { await measure(item,blob); }
        finally { ports[0].postMessage(null); ports[0].close(); }
        return;
      }
      if (data.error) {
        fail(data.error);
        return;
      }
      if (data.report) {
        worker?.terminate();
        worker = undefined;
        if (!data.report.files.length) { fail("ZIP이 비어 있습니다. 다른 파일을 선택해 주세요."); return; }
        if (frame!==undefined) cancelAnimationFrame(frame);
        loading = undefined;
        const report:Report=data.report;
        const topic=report.details.topics.find(t=>t.id==="media");
        if (topic && samples.size) addSamples(topic,[...samples.values()].sort((a,b)=>a.index-b.index));
        // The standalone example also comes through the file picker.
        const sample = demo || report.files.some(f => f.path.normalize() === "네시반_실습_안내.txt");
        result(report, sample, source);
        return;
      }
      if (!data.total) return;
      done = data.done;
      total = data.total;
      if (done === total) {
        if (frame !== undefined) cancelAnimationFrame(frame);
        renderProgress();
      } else if (frame === undefined) {
        frame = requestAnimationFrame(renderProgress);
      }
    };
    worker.postMessage(source);
  } catch {
    fail(demo ? "예시 데이터를 불러오지 못했습니다. 다시 시도해 주세요." : "데이터를 열 수 없습니다. 파일을 다시 선택해 주세요.");
  }
}
function graph(title: string, points: [string, number][]) {
  const max = Math.max(1, ...points.map((p) => p[1]));
  return `<div class="chart"><h3>${title}</h3><div class="bars" tabindex="0">${points.map(([k, v]) => `<div class="bar${v === max ? " is-peak" : ""}" title="${esc(k)} · ${num(v)}건"><strong>${num(v)}</strong><i style="height:${(80 * v) / max}px"></i><small>${esc(k)}</small></div>`).join("") || "<p>날짜가 있는 기록이 없습니다.</p>"}</div>
    <div class="chart-scroll" hidden role="group" aria-label="${title} 그래프 이동">
      <button type="button" aria-label="왼쪽으로 이동">${icon("arrow")}</button>
      <input type="range" min="0" value="0" aria-label="${title} 그래프 가로 위치">
      <button type="button" aria-label="오른쪽으로 이동">${icon("arrow")}</button>
    </div></div>`;
}
function months(b: Bin): [string, number][] {
  const keys = Object.keys(b.months).sort();
  if (!keys.length) return [];
  const values: [string, number][] = [];
  const end = new Date(keys.at(-1) + "-01T00:00:00Z");
  for (
    const d = new Date(keys[0] + "-01T00:00:00Z");
    d <= end;
    d.setUTCMonth(d.getUTCMonth() + 1)
  ) {
    const k = d.toISOString().slice(0, 7);
    values.push([k, b.months[k] || 0]);
  }
  return values;
}
function result(r: Report, demo: boolean, source: Blob) {
  const order = ranking(r.groups),
    keys = Object.keys(r.groups).sort((a, b) =>
      label(a).localeCompare(label(b), "ko"),
    ),
    all = bin();
  Object.values(r.groups).forEach((b) => merge(all, b));
  const peak = r.groups[order[0]]?.count || 0,
    winners = order.filter((k) => r.groups[k].count === peak);
  const types = new Map<string, { count: number; bytes: number }>();
  for (const f of r.files) {
    const v = types.get(f.type) || { count: 0, bytes: 0 };
    v.count++;
    v.bytes += f.size;
    types.set(f.type, v);
  }
  const statuses = new Map<string, number>();
  for (const f of r.files) statuses.set(f.status, (statuses.get(f.status) || 0) + 1);
  const ranked = bin();
  for (const k of order) if (k !== "received") merge(ranked,r.groups[k]);
  const period = Number.isFinite(all.first) ? stamp(all.first)+" ~ "+stamp(all.last) : "날짜 확인 불가";
  orderConversations(r.social);
  const dmRows=dmStats(r.social).rows;
  const roomNames=new Map(dmRows.map(row=>[row.index,row.name]));
  function snapshot(days:number) {
    const pair=comparePeriods(r.groups,days);
    return {pair,rows:dmRows,rooms:pair?compareRooms(r.social,dmRows,pair):[]};
  }
  let current=snapshot(28);
  const menu=reportMenu(new Set(r.files.map(sectionFor)));
  app.innerHTML = workspace(menu,demo,period) + `
 <div id="report-content">
 <div id="overview">
 ${dashboard(ranked,r)}
 <div class="brief-entry">${glyph("chart-no-axes-combined")}<div><strong id="brief-lead"></strong><small id="brief-range"></small></div></div>
 <div class="overview-lists">
 <section><h2>상위 활동</h2>
 ${order.length?rankBars(r,order.slice(0,5)):"<p>순위에 포함할 활동이 없습니다.</p>"}</section>
 <section><h2>최근 대화</h2><div id="recent"></div></section>
 </div>
 <details class="scope"><summary>활동 집계 기준</summary><p>${Object.values(activities).map(esc).join(" · ")}</p><p>활동일은 날짜가 있는 기록으로 셉니다. DM과 대화방 수에는 모든 대화가 포함됩니다.</p></details>
 </div><div id="analysis" hidden>
 <div class="brief-tools" id="brief-tools" hidden>
   <label>비교 기간 <select id="brief-days">${[7,14,28,90].map(n=>'<option value="'+n+'" '+(n===28?'selected':'')+'>'+n+'일씩</option>').join("")}</select></label>
 </div>
 <div id="brief" hidden><div id="brief-body"></div></div>
 <div id="ranking">
 <section class="verdict"><small>${winners.length ? "활동 순위 · " + (winners.length > 1 ? "공동 " : "") + "1위" : "활동 순위"}</small><h2>${winners.length ? winners.map((k) => esc(label(k))).join(" · ") : "순위를 낼 활동이 없습니다"} ${peak ? `<em>${winners.length > 1 ? "각 " : ""}${num(peak)}건</em>` : ""}</h2></section>

 <div class="ranking-layout">
 <section><h2>활동 순위</h2><ol class="activity-ranks">${order.map((k) => {
   const count = r.groups[k].count;
   const rank = order.findIndex(v=>r.groups[v].count===count)+1;
   return `<li><button data-activity="${esc(k)}" aria-label="${rank}위 ${esc(label(k))} ${num(count)}건 시간대 보기" aria-controls="peak-hours"><small>${rank}위</small><span>${esc(label(k))}</span><i><u style="width:${100*count/peak}%"></u></i><b>${num(count)}건</b></button></li>`;
 }).join("") || "<li>순위에 포함할 활동이 없습니다.</li>"}</ol>
 </section>
 <section class="panel top-hours"><h2>활동 시간대</h2>${order.length?`<label>활동 선택 <select id="winner">${opts(order)}</select></label>`:""}<div id="peak-hours" aria-live="polite"></div></section>
</div></div>
 <div class="brief" id="changes" hidden></div>
 <section class="panel" id="timing"><div class="row"><h2>활동 시간 분석</h2><label>기록 선택 <select id="group"><option value="">전체 기록(계정 정보 포함)</option>${opts(keys)}</select></label></div><p id="period"></p><div id="pattern"></div><div id="charts"></div></section>
 </div><div id="deep" hidden></div><div id="records" class="panel record-viewer" hidden></div><div id="social" hidden></div><div id="files" hidden><details class="panel"${keys.length?"":" hidden"}><summary>기록별 통계</summary><div class="stats">${keys.map((k) => `<div>${esc(label(k))}<b>${num(r.groups[k].count)}건</b></div>`).join("")}</div></details>
 <section class="panel"><h2>파일 ${num(r.files.length)}개</h2><p>압축 해제 후 ${size(r.files.reduce((s, f) => s + f.size, 0))}</p><div class="stats">${[...types].map(([k, v]) => `<div>${esc(k)}<b>${num(v.count)}개</b><small>${size(v.bytes)}</small></div>`).join("")}</div></section>
 <section class="panel" id="file-results"><div class="row"><h2>파일 목록</h2><button id="reset-files">필터 초기화</button></div><div class="filters"><label>파일 검색 <input type="search" id="search" placeholder="파일명 또는 경로"></label><label>파일 유형 <select aria-label="파일 유형" id="type"><option value="">모든 유형</option>${opts([...types.keys()], (k) => k)}</select></label><label>상태 <select id="state" aria-label="상태"><option value="">전체</option>${opts([...statuses.keys()], k=>k+" · "+num(statuses.get(k)!)+"개")}</select></label></div><div class="tablewrap"><table><thead><tr><th>경로</th><th>유형</th><th>용량</th><th>형식·상태</th><th>기록</th></tr></thead><tbody id="rows"></tbody></table></div><div class="pager"><button id="prev">이전</button><span id="page" role="status"></span><button id="next">다음</button></div></section></div></div>`;
  const barCharts = observeCharts(app);
  function drawComparison() {
    const {pair,rooms}=current;
    el("brief-range").textContent=pair && hasDMComparison(rooms)?"직전 "+pair.length+"일과 최근 "+pair.length+"일 · "+pair.start+" ~ "+pair.end:"전체 기록";
    el("brief-lead").textContent=headline(r,rooms);
    const previousTopic=el<HTMLSelectElement>("summary-topic")?.value;
    el("brief-body").innerHTML=renderBrief(r,current);
    const topic=el<HTMLSelectElement>("summary-topic");
    if (topic) {
      if (previousTopic) topic.value=previousTopic;
      const filterTopic=()=>{
        const id=topic.selectedOptions[0]?.dataset.insight;
        for (const section of el("brief-body").querySelectorAll<HTMLElement>(".summary-section")) {
          for (const summary of section.querySelectorAll<HTMLElement>("[data-summary-id]")) {
            summary.hidden=!!id && summary.dataset.summaryId!==id;
          }
          section.hidden=!section.querySelector(".brief-topic:not([hidden])");
        }
        el("topic-link").hidden=!id;
      };
      topic.onchange=filterTopic;
      filterTopic();
    }
    el("changes").innerHTML="<h2>기간별 활동 변화</h2>"+
      periodBlock(pair,rooms)+privateRoomTable(rooms);
  }
  function updateComparison() {
    current=snapshot(Number(el<HTMLSelectElement>("brief-days").value));
    drawComparison();
    barCharts.refresh();
  }
  el("brief-days").onchange=updateComparison;
  drawComparison();
  function selectAnalysis(page:Page) {
    el("brief-tools").hidden=page!=="brief" && page!=="changes";
    for (const id of ["brief","ranking","changes","timing"]) el(id).hidden=page!==id;
  }
  const rankedActivities = app.querySelectorAll<HTMLButtonElement>("[data-activity]");
  for (const button of rankedActivities) {
    button.onclick = () => {
      el<HTMLSelectElement>("winner").value=button.dataset.activity!;
      updateActivity();
      const chart=el("peak-hours");
      if (chart.getBoundingClientRect().top < el("page-name").closest(".toolbar")!.getBoundingClientRect().bottom) {
        chart.scrollIntoView({block:"center"});
      }
    };
  }
  function jump(target: HTMLElement) {
    if (!(target instanceof HTMLButtonElement)) target.tabIndex = -1;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"start"});
  }
  function peakHours() {
    const key = el<HTMLSelectElement>("winner")?.value || winners[0];
    for (const button of rankedActivities) button.setAttribute("aria-pressed",String(button.dataset.activity===key));
    const b = r.groups[key];
    if (!b || !b.hours.some(Boolean)) { el("peak-hours").textContent = "시간을 확인할 수 있는 활동이 없습니다."; return; }
    const points: [string, number][] = [];
    for (let h = 0; h < 24; h += 4) points.push([h + "–" + (h+3) + "시", b.hours.slice(h,h+4).reduce((a,n) => a+n,0)]);
    el("peak-hours").innerHTML = graph(esc(label(key)) + " · " + num(b.count-b.missing) + "건", points) + (b.missing ? `<p>날짜 미상 ${num(b.missing)}건 제외</p>` : "");
  }
  peakHours();
  function updateActivity() {
    el<HTMLSelectElement>("group").value = el<HTMLSelectElement>("winner").value;
    peakHours();
    charts();
  }
  if (el("winner")) el("winner").onchange = updateActivity;
  const viewer = recordViewer(el("records"), source, r.files, r.social.conversations, demo);
  function navigate(page:Page,trigger?:HTMLElement,room?:number) { navigation.open(page,trigger,room); }
  const social=socialPanel(r.social,viewer.photo,navigate,roomNames);
  const details=detailsPanel(el("deep"),r,{
    open: ([id,row]) => viewer.open(r.files[id].path,row),
    room: (path,trigger) => {
      const index=r.social.conversations.findIndex(c=>c.path===path);
      if (index>=0) social.openRoom(index,trigger);
    },
  },navigate);
  el("brief-body").onclick=event=>{
    const target=(event.target as HTMLElement).closest("button");
    if (!target) return;
    if (target.hasAttribute("data-coverage")) navigate("audit",target);
    if (target.id==="topic-link") {
      const topic=el<HTMLSelectElement>("summary-topic").selectedOptions[0]?.dataset.insight;
      if (topic) details.topic(topic,target);
    }
  };
  el("changes").onclick=event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>("[data-change-room]");
    if (button) social.openRoom(Number(button.dataset.changeRoom),button);
  };
  mountTrend(ranked);
  const recent = el("recent");
  r.social.conversations.slice(0,5).forEach((room,index)=>{
    const button = document.createElement("button");
    const title = roomNames.get(index) || room.title || room.members.join(", ") || "이름 없는 대화";
    button.innerHTML = `<span aria-hidden="true">${esc(Array.from(title)[0])}</span><strong>${esc(title)}</strong><small>${num(room.messages.length)}건</small>${glyph("chevron-right")}`;
    button.title = title+" 대화 열기";
    button.onclick = () => social.openRoom(index,button);
    recent.append(button);
  });
  if (!recent.children.length) recent.textContent = "대화 기록이 없습니다.";
  const navigation=reportNavigation(app,menu,(section,page,room)=>{
    const visible=section==="archive" ? (page==="files"?"files":"records") : section;
    for (const id of ["overview","analysis","deep","social","records","files"]) el(id).hidden=id!==visible;
    if (section==="analysis") selectAnalysis(page);
    if (page==="topic" || page==="field" || page==="audit") details.show(page);
    if (page==="person" || page==="account" || page==="dm" || page==="dm-rank") return social.show(page,room);
    if (visible==="records") viewer.show(page);
  }, {deep:r.details.topics.length?"topic":"audit"});
  app.addEventListener("open-attachment", attachment);
  const stopTracking = trackSelection(app);
  function attachment(event: Event) {
    viewer.open((event as CustomEvent<string>).detail);
  }
  dispose = () => {
    navigation.close();
    stopTracking();
    barCharts.close();
    app.removeEventListener("open-attachment", attachment);
    social.close();
    viewer.close();
  };
  el("again").onclick = () => {
    el("source-button").focus({preventScroll:true});
    openImporter();
  };
  el("leave").onclick = () => {
    dispose?.();
    dispose = undefined;
    openImporter();
    el("choose").focus();
  };
  function charts() {
    const b = r.groups[el<HTMLSelectElement>("group").value] || all;
    const c = concentration(b);
    if (!c) {
      el("period").textContent = b.count ? `총 ${num(b.count)}건 · 날짜 미상` : "기록이 없습니다.";
      el("pattern").replaceChildren();
      el("charts").replaceChildren();
      barCharts.refresh();
      return;
    }
    el("period").textContent = `${stamp(b.first)} ~ ${stamp(b.last)} · ${num(b.count)}건` +
      (b.missing ? ` · 날짜 미상 ${num(b.missing)}건 제외` : "");
    el("pattern").innerHTML = `<p>활동일 ${num(c.days)}일 · 하루 중앙값 ${num(c.median)}건</p>` +
      (c.days>1 ? `<p>활동이 가장 많았던 ${num(c.topDays)}일에 ${num(c.topCount)}건(${(100 * c.topCount / c.dated).toFixed(1)}%)이 몰렸습니다.</p>` : "");
    el("charts").innerHTML =
      graph("월별", months(b)) +
      graph(
        "요일별",
        Array.from("월화수목금토일", (k, i) => [k, b.days[i]]),
      ) +
      graph(
        "시간대별",
        b.hours.map((v, i) => [i + "시", v]),
      );
    barCharts.refresh();
  }
  el("group").onchange = charts;
  charts();
  const fieldFiles=new Map(r.details.sources.map(s=>[r.files[s.file].path,s.file]));
  function fileFormat(f:Report["files"][number]) {
    const format=f.detail?.format || f.path.match(/\.([a-z0-9]+)$/i)?.[1].toUpperCase() || "—";
    return ["기록 분석","첨부 분석"].includes(f.status) ? format : format+" · "+f.status;
  }
  let page = 0;
  function table() {
    const val = (id: string) => el<HTMLInputElement>(id).value;
    const query = val("search").trim().toLowerCase(), type = val("type"), state = val("state");
    el<HTMLButtonElement>("reset-files").disabled = !(val("search") || type || state);
    const filtered = r.files.filter(
      (f) =>
        f.path.toLowerCase().includes(query) &&
        (!type || f.type === type) &&
        (!state || f.status === state),
    );
    const pages = Math.ceil(filtered.length / 40);
    el("rows").innerHTML = filtered
      .slice(page * 40, page * 40 + 40)
      .map(f=>{
        const split=f.path.lastIndexOf("/")+1;
        const name=esc(f.path.slice(split));
        const dir=esc(f.path.slice(0,split));
        return `<tr>
          <td><button data-open-path="${esc(f.path)}" aria-haspopup="dialog"><strong>${name}</strong>${dir?`<small>${dir}</small>`:""}${glyph("chevron-right")}</button></td>
          <td>${esc(f.type)}</td><td>${size(f.size)}</td><td>${esc(fileFormat(f))}</td>
          <td>${f.type==="기록"?num(f.count)+"건":"—"}</td></tr>`;
      })
      .join("");
    if (!filtered.length) el("rows").innerHTML = '<tr><td colspan="5">조건에 맞는 파일이 없습니다.</td></tr>';
    el("page").textContent =
      num(filtered.length) + "개" + (pages>1 ? ` · ${page+1} / ${pages}` : "");
    el<HTMLButtonElement>("prev").hidden = el<HTMLButtonElement>("next").hidden = pages <= 1;
    el<HTMLButtonElement>("prev").disabled = page === 0;
    el<HTMLButtonElement>("next").disabled = page + 1 >= pages;
  }
  for (const id of ["search", "type", "state"])
    el(id).oninput = () => {
      page = 0;
      table();
    };
  el("reset-files").onclick = () => {
    for (const id of ["search","type","state"]) el<HTMLInputElement>(id).value = "";
    page = 0;
    table();
    el("search").focus();
  };
  el("rows").onclick = event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-open-path]");
    if (!button) return;
    const path=button.dataset.openPath!;
    const field=fieldFiles.get(path);
    viewer.open(path,undefined,field===undefined?undefined:()=>details.field(field,button));
  };
  el("prev").onclick = () => {
    page--;
    table();
    jump(el("file-results"));
  };
  el("next").onclick = () => {
    page++;
    table();
    jump(el("file-results"));
  };
  table();
  for (const wrap of app.querySelectorAll<HTMLElement>(".tablewrap")) {
    if (!wrap.closest("#files")) {
      const hint = document.createElement("small");
      hint.className = "scroll-hint";
      hint.textContent = "표를 옆으로 밀어 더 보기 →";
      wrap.before(hint);
    }
    wrap.tabIndex = 0;
    wrap.setAttribute("role","region");
    wrap.setAttribute("aria-label", wrap.closest("section")!.querySelector("h2")!.textContent + " 표");
  }
}
openImporter();
