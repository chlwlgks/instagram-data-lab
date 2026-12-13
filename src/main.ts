import { detailsPanel } from "./insights/panel";
import { dashboard, mountTrend, sections, workspace } from "./dashboard";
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
import briefStyle from "./brief.css?inline";
import { playableFiles, sampleMedia, addSamples } from "./insights/samples";
import { headline, renderBrief, savedReport, updateSampleSummary } from "./brief";
import { compareRooms, periodBlock, privateRoomTable } from "./compare";
import { dmStats, orderConversations } from "./dmStats";
import { comparePeriods, concentration } from "./patterns";
import { activities, label } from "./catalog";
import { bin, merge, ranking, type Report, type Bin } from "./model";
const app = document.querySelector<HTMLElement>("#app")!;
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
let worker: Worker | undefined,
  epoch = 0;
let dispose: (()=>void) | undefined;
function openImporter() {
  epoch++;
  worker?.terminate();
  worker = undefined;
  const standalone = !dispose;
  const overlay = standalone ? document.createElement("section") : document.createElement("dialog");
  overlay.id = "importer";
  overlay.setAttribute("aria-labelledby", "import-title");
  if (standalone) { app.replaceChildren(); window.scrollTo(0,0); }
  app.append(overlay);
  let stopTracking: (() => void) | undefined;
  overlay.onclose = () => {
    stopTracking?.();
    if (overlay.isConnected) {
      epoch++;
      worker?.terminate();
      worker = undefined;
      overlay.remove();
    }
  };

  overlay.innerHTML = standalone
    ? `<div class="import-heading">
        <h1 id="import-title">${glyph("chart-column-big")}인스타그램 데이터 랩</h1>
      </div>`
    : `<div class="row"><h2 id="import-title">데이터 열기</h2><button id="dismiss" aria-label="닫기">${glyph("x")}</button></div>`;
  overlay.insertAdjacentHTML("beforeend", `
  <div class="landing"><section class="intro">
    <button class="dropzone" id="choose">${glyph("file-archive")}<strong>ZIP 파일 열기</strong><span>인스타그램 ZIP 파일을 끌어 놓거나 선택하세요.</span></button>
    <input id="file" type="file" accept=".zip,application/zip" hidden>
    <p role="alert" id="error"></p>
    ${standalone ? "" : `<details class="guide"><summary>ZIP 파일 준비 방법</summary>
      <ol><li>인스타그램 계정 센터에서 내 정보를 기기로 내보내세요.</li><li>파일 형식은 JSON을 선택하세요. HTML은 일부 기록만 분석할 수 있습니다.</li><li>압축을 풀지 않고 ZIP 파일 한 개를 열거나 이 화면에 끌어다 놓으세요.</li></ol>
    </details>`}
  </section></div>
  <div class="sample-actions"><button id="demo">예시 데이터로 실습하기 ${icon("arrow")}</button>
    ${standalone ? "</div>" : `<button id="show-preview" aria-expanded="false" aria-controls="sample-options">예시 미리보기 ${glyph("chevron-right")}</button></div>
  <div id="sample-options" hidden>
  <aside class="preview" aria-label="가상 데이터 미리보기">
    <div class="preview-head"><strong>예시 데이터</strong><div role="group" aria-label="그래프 선택"><button data-chart="week" aria-pressed="true">요일별 활동</button><button data-chart="top" aria-pressed="false">활동 순위</button></div></div>
    <div id="sample-bars" role="status">예시를 읽는 중…</div>
  </aside>
  <section class="features"><h2>항목별 예시 보기</h2><div class="examples">
    ${([
      ["analysis","chart","내 활동","활동 순위와 월별·요일별·시간대별 패턴"],
      ["deep","chart","심층 분석","주제별 비교·필드 분포·원본 대조"],
      ["account","people","계정별 교류","팔로우 관계와 상대에게 남긴 좋아요·댓글"],
      ["dm","chat","DM 대화","대화방별 메시지 수와 대화·반응·첨부 내역"],
      ["records","list","활동 내역","검색어·저장 게시물·방문 링크 등 파일별 기록"],
      ["files","folder","파일 내역","파일 유형·용량·처리 결과"],
    ] as const).map(([target,symbol,title,description])=>`<button data-example="${target}"><strong>${icon(symbol)}${title}${icon("arrow")}</strong><span>${description}</span></button>`).join("")}
  </div></section></div><details class="scope"><summary>순위에 포함되는 활동 ${Object.keys(activities).length}종</summary><p>${Object.values(activities).map(esc).join(" · ")}</p></details>`}`);
  for (const button of app.querySelectorAll<HTMLButtonElement>("[data-example]")) {
    button.onclick = () => void run(null, true, button.dataset.example);
  }
  for (const button of app.querySelectorAll<HTMLButtonElement>("[data-chart]")) {
    button.onclick = () => {
      if (button.getAttribute("aria-pressed") === "true") return;
      for (const item of app.querySelectorAll("[data-chart]")) item.setAttribute("aria-pressed", String(item === button));
      showSample();
    };
  }
  if (overlay instanceof HTMLDialogElement) {
    showDialog(overlay);
    stopTracking = trackSelection(overlay);
    el("dismiss").onclick = () => closeDialog(overlay);
    const toggle = el("show-preview"), options = el("sample-options");
    toggle.onclick = () => {
      options.hidden = !options.hidden;
      toggle.setAttribute("aria-expanded", String(!options.hidden));
      if (!options.hidden && !worker) void previewExample(epoch);
    };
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
function sampleChart(report: Report, order: string[]) {
  const total = bin();
  for (const key of order) merge(total, report.groups[key]);
  const points = Array.from("월화수목금토일", (day,i): [string,number] => [day,total.days[i]]);
  const dated = total.count - total.missing;
  return {
    week: `<h2>총 ${num(dated)}건</h2><small>날짜가 확인된 순위 대상 활동 · 한국 시간</small>${graph("요일별 활동",points)}`,
    top: `<h2>가장 많이 한 활동</h2>${rankBars(report,order.slice(0,4))}`,
  };
}
let sampleMarkup: ReturnType<typeof sampleChart> | undefined;
function showSample() {
  if (sampleMarkup) el("sample-bars").innerHTML = app.querySelector('[data-chart="top"][aria-pressed="true"]') ? sampleMarkup.top : sampleMarkup.week;
}
function rankBars(r: Report, order: string[]) {
  const max = r.groups[order[0]]?.count || 1;
  return `<ol class="rank-bars">${order.map(k => {
    const count = r.groups[k].count;
    return `<li><span>${esc(label(k))}</span><b>${num(count)}건</b><i aria-hidden="true"><u style="width:${100 * count / max}%"></u></i></li>`;
  }).join("")}</ol>`;
}
async function previewExample(id: number) {
  const box = el("sample-bars");
  if (sampleMarkup) { showSample(); return; }
  try {
    const res = await fetch(import.meta.env.BASE_URL + "example.zip");
    if (!res.ok) throw Error();
    const blob = await res.blob();
    if (id !== epoch) return;
    const reader = new Worker(new URL("./worker.ts", import.meta.url), {type:"module"});
    worker = reader;
    const fail = () => { reader.terminate(); if (id === epoch) { worker = undefined; box.textContent = "미리보기를 불러올 수 없습니다."; } };
    reader.onerror = fail;
    reader.onmessage = ({data}) => {
      if (data.error) { fail(); return; }
      if (!data.report || id !== epoch) return;
      const report: Report = data.report, order = ranking(report.groups);
      sampleMarkup = sampleChart(report, order);
      showSample();
      reader.terminate();
      worker = undefined;
    };
    reader.postMessage(blob);
  } catch { if (id === epoch) box.textContent = "미리보기를 불러올 수 없습니다."; }
}
async function run(file: File | null, demo: boolean, destination = "overview") {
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
    <p>${file ? "내 ZIP 파일 · " + size(file.size) : "예시 ZIP 파일"}</p>
    <div class="loading-info">
      <span role="status" id="status">파일 목록 확인 중…</span>
      <strong id="percent" aria-hidden="true"></strong>
    </div>
    <progress id="progress" aria-label="ZIP 파일 처리 진행률"></progress>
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
      const res = await fetch(import.meta.env.BASE_URL + "example.zip");
      if (!res.ok) throw Error();
      source = await res.blob();
    } else source = file!;
    if (id !== epoch) return;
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
        ? "리포트 정리 중…"
        : `파일 ${num(done)} / ${num(total)}개 처리`;
    }
    worker.onmessage = ({ data }) => {
      if (id !== epoch) return;
      if (data.error) {
        fail(data.error);
        return;
      }
      if (data.report) {
        worker?.terminate();
        worker = undefined;
        if (!data.report.files.length) { fail("ZIP이 비어 있습니다. 다른 파일을 선택해 주세요."); return; }
        result(data.report, demo, source, destination);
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
    fail("데이터를 열 수 없습니다. 파일을 다시 선택해 주세요.");
  }
}
function graph(title: string, points: [string, number][]) {
  const max = Math.max(1, ...points.map((p) => p[1]));
  return `<div class="chart"><h3>${title}</h3><div class="bars" tabindex="0">${points.map(([k, v]) => `<div class="bar${v === max ? " is-peak" : ""}" title="${esc(k)} · ${num(v)}건"><strong>${num(v)}</strong><i style="height:${(80 * v) / max}px"></i><small>${esc(k)}</small></div>`).join("") || "<p>날짜가 있는 기록이 없습니다.</p>"}</div></div>`;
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
function result(r: Report, demo: boolean, source: Blob, destination: string) {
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
  for (const k of order) merge(ranked,r.groups[k]);
  const period = Number.isFinite(all.first) ? stamp(all.first)+" – "+stamp(all.last)+" (한국 시간)" : "날짜 확인 불가";
  orderConversations(r.social);
  const dmRows=dmStats(r.social).rows;
  const playables=playableFiles(r.files);
  const mediaTopic=r.details.topics.find(t=>t.id==="media");
  const sampling=new AbortController();
  const pending="영상 화면과 소리는 추가 분석 중이라 이 시점에 저장한 요약에는 재생 정보만 포함됩니다.";
  if (mediaTopic && playables.length) mediaTopic.notes.push(pending);
  function snapshot(days:number,omitLast:boolean) {
    const pair=comparePeriods(r.groups,days,omitLast);
    return {days,omitLast,pair,rows:dmRows,rooms:pair?compareRooms(r.social,dmRows,pair):[]};
  }
  let current=snapshot(28,false);
  app.innerHTML = workspace(demo,period) + `
 <div id="overview">
 ${dashboard(ranked,r)}
 <div class="brief-entry"><div><small id="brief-range"></small><strong id="brief-lead"></strong><small data-av hidden></small></div><button data-route="brief">종합 분석 ${glyph("arrow-right")}</button></div>
 <div class="overview-lists">
 <section><div class="row"><h2>상위 활동</h2><button data-route="analysis">전체 순위 ${glyph("chevron-right")}</button></div>
 ${order.length?rankBars(r,order.slice(0,5)):"<p>순위에 포함할 활동이 없습니다.</p>"}</section>
 <section><div class="row"><h2>최근 대화</h2><button data-route="dm">전체 대화 ${glyph("chevron-right")}</button></div><div id="recent"></div></section>
 </div>
 <div class="deep-entry"><button id="show-topics">심층 분석 ${glyph("arrow-right")}</button><span>분석 주제 ${num(r.details.topics.length)}개 · JSON ${num(r.details.sources.length)}개</span><button id="check-scope">분석 범위 확인 ${glyph("chevron-right")}</button></div>
 <details class="scope"><summary>활동 수 집계 기준 · ${Object.keys(activities).length}종</summary><p>${Object.values(activities).map(esc).join(" · ")}</p><p>활동한 날은 이 중 날짜가 확인된 기록을 기준으로 셉니다. DM과 대화방 수는 전체 대화를 기준으로 합니다.</p></details>
 </div><div id="analysis" hidden>
 <nav class="analysis-tabs" aria-label="활동 분석 항목">
   <button data-to="brief">종합 분석</button><button data-to="ranking">전체 순위</button><button data-to="changes">기간 비교</button><button data-to="timing">시간 분석</button>
 </nav>
 <div class="brief-tools" id="brief-tools" hidden>
   <label>비교 기간 <select id="brief-days">${[7,14,28,90].map(n=>'<option value="'+n+'" '+(n===28?'selected':'')+'>'+n+'일씩</option>').join("")}</select></label>
   <label><input id="omit-last" type="checkbox">마지막 날 제외</label>
   <button type="button" id="save-brief" aria-describedby="save-note">HTML 저장</button>
 </div>
 <div id="brief" hidden><p id="save-note">기간 선택은 상단 비교에 적용됩니다. 저장 파일에는 날짜와 집계 결과가 포함되며 이름, 대화 원문, 첨부파일은 빠집니다.</p><small id="av-brief" data-av hidden></small><div id="brief-body"></div></div>
 <div id="ranking">
 <section class="verdict"><small>${winners.length ? "활동 순위 · " + (winners.length > 1 ? "공동 " : "") + "1위" : "활동 순위"}</small><h2>${winners.length ? winners.map((k) => esc(label(k))).join(" · ") : "순위를 낼 활동이 없습니다"} ${peak ? `<em>${winners.length > 1 ? "각 " : ""}${num(peak)}건</em>` : ""}</h2></section>

 <div class="ranking-layout">
 <section><h2>활동 순위</h2><ol class="activity-ranks">${order.map((k) => {
   const count = r.groups[k].count;
   const rank = order.findIndex(v=>r.groups[v].count===count)+1;
   return `<li><button data-activity="${esc(k)}" aria-label="${rank}위 ${esc(label(k))} ${num(count)}건 시간 분석"><small>${rank}위</small><span>${esc(label(k))}</span><i><u style="width:${100*count/peak}%"></u></i><b>${num(count)}건</b>${glyph("chevron-right")}</button></li>`;
 }).join("") || "<li>순위에 포함할 활동이 없습니다.</li>"}</ol>
 <p>활동을 선택하면 해당 기록의 시간 분석을 볼 수 있습니다. 광고 노출·로그인·팔로워 등 순위 밖 기록은 <button class="deep-plain" id="more-topics">심층 분석</button>에서 확인할 수 있습니다.</p></section>
  <section class="panel top-hours"><h2>활동 시간대</h2>${winners.length > 1 ? `<label>공동 1위 활동 <select id="winner">${opts(winners)}</select></label>` : ""}<div id="peak-hours"></div></section>
</div></div>
 <div class="brief" id="changes" hidden></div>
 <section class="panel" id="timing"><div class="row"><h2>활동 시간 분석</h2><label>기록 선택 <select id="group"><option value="">전체 기록(계정 정보 포함)</option>${opts(keys)}</select></label></div><p id="period"></p><div id="pattern"></div><div id="charts"></div></section>
 </div><div id="deep" hidden><button class="deep-plain" id="back-brief" hidden>← 종합 분석으로 돌아가기</button></div><div id="records" class="panel" hidden></div><div id="social" hidden></div><div id="files" hidden><section class="panel"><h2>처리한 파일 ${num(r.files.length)}개</h2><div class="actions status-list">${[["",r.files.length] as const,...statuses].map(([status,n]) => `<button data-status="${esc(status)}" aria-pressed="${!status}">${esc(status || "전체")} · ${num(n)}개</button>`).join("")}</div></section><details class="panel"><summary>기록별 통계 · ${num(keys.length)}종</summary><div class="stats">${keys.map((k) => `<div>${esc(label(k))}<b>${num(r.groups[k].count)}건</b></div>`).join("")}</div><p>계정 정보와 설정은 내보내기의 기록 항목 단위로 집계합니다. DM 방향은 프로필 이름 또는 여러 대화에 유일하게 공통된 참여자로 추정합니다.</p></details>
 <section class="panel"><h2>파일 유형과 용량</h2><p>압축 해제 기준 · 총 ${num(r.files.length)}개 · ${size(r.files.reduce((s, f) => s + f.size, 0))}</p><div class="stats">${[...types].map(([k, v]) => `<div>${esc(k)}<b>${num(v.count)}개</b><small>${size(v.bytes)}</small></div>`).join("")}</div></section>
 <section class="panel" id="file-results"><div class="row"><h2>파일 처리 결과</h2><button id="reset-files">필터 초기화</button></div><div class="filters"><label>파일 경로 검색 <input type="search" id="search" placeholder="경로 검색"></label><label>파일 유형 <select aria-label="파일 유형" id="type"><option value="">모든 유형</option>${opts([...types.keys()], (k) => k)}</select></label><label>처리 상태 <select id="state" aria-label="처리 상태"><option value="">모든 처리 상태</option>${opts([...new Set(r.files.map((f) => f.status))], (k) => k)}</select></label></div><div class="tablewrap"><table><thead><tr><th>경로</th><th>유형</th><th>용량</th><th>처리 결과</th><th>기록</th></tr></thead><tbody id="rows"></tbody></table></div><div class="pager"><button id="prev">이전</button><span id="page" role="status"></span><button id="next">다음</button></div></section></div>`;
  const analysisTabs = app.querySelectorAll<HTMLButtonElement>("[data-to]");
  const barCharts = observeCharts(app);
  function drawComparison() {
    const {pair,rooms,omitLast,days}=current;
    el("brief-range").textContent=pair?"직전 "+pair.length+"일과 최근 "+pair.length+"일 · "+pair.start+" ~ "+pair.end:"전체 기록";
    el("brief-lead").textContent=headline(r,rooms);
    el("brief-body").innerHTML=renderBrief(r,current);
    el("changes").innerHTML="<h2>기간별 활동 변화</h2>"+
      (pair && pair.length<days?"<p>전체 기간에 맞춰 "+pair.length+"일씩 비교합니다.</p>":"")+
      (omitLast?"<p>마지막 기록일을 제외했습니다.</p>":"")+
      periodBlock(pair,rooms,true)+privateRoomTable(rooms);
  }
  function updateComparison() {
    current=snapshot(Number(el<HTMLSelectElement>("brief-days").value),el<HTMLInputElement>("omit-last").checked);
    drawComparison();
    barCharts.refresh();
  }
  el("brief-days").onchange=el("omit-last").onchange=updateComparison;
  el("save-brief").onclick=()=>{
    const file=new Blob([savedReport(r,current,briefStyle,demo)],{type:"text/html;charset=utf-8"});
    const url=URL.createObjectURL(file);
    const a=document.createElement("a");
    a.href=url;
    a.download=(demo?"예시 ":"")+"인스타그램 활동 분석"+(current.pair?" "+current.pair.end:"")+".html";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  };
  drawComparison();
  function selectAnalysis(id:string) {
    el("brief-tools").hidden=id!=="brief" && id!=="changes";
    el("save-brief").hidden=id!=="brief";
    for (const button of analysisTabs) {
      const selected = button.dataset.to===id;
      el(button.dataset.to!).hidden = !selected;
      button.setAttribute("aria-pressed", String(selected));
    }
  }
  selectAnalysis("brief");
  for (const button of analysisTabs) button.onclick = () => selectAnalysis(button.dataset.to!);
  for (const button of app.querySelectorAll<HTMLButtonElement>("[data-activity]")) {
    button.onclick = () => {
      el<HTMLSelectElement>("group").value = button.dataset.activity!;
      charts();
      selectAnalysis("timing");
      jump(el("group"));
    };
  }
  function jump(target: HTMLElement) {
    if (!(target instanceof HTMLButtonElement)) target.tabIndex = -1;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"start"});
  }
  function peakHours() {
    const key = el<HTMLSelectElement>("winner")?.value || winners[0];
    const b = r.groups[key];
    if (!b || !b.hours.some(Boolean)) { el("peak-hours").textContent = "시간을 확인할 수 있는 활동이 없습니다."; return; }
    const points: [string, number][] = [];
    for (let h = 0; h < 24; h += 4) points.push([h + "–" + (h+3) + "시", b.hours.slice(h,h+4).reduce((a,n) => a+n,0)]);
    el("peak-hours").innerHTML = graph(esc(label(key)) + " · 건", points) + `<p>한국 시간 · 날짜 확인 ${num(b.count-b.missing)}건</p>`;
  }
  peakHours();
  if (el("winner")) el("winner").onchange = () => { peakHours(); barCharts.refresh(); };
  const viewer = recordViewer(el("records"), source, r.files, r.social.conversations);
  const social = socialPanel(r.social, viewer.photo, () => switchView("dm",false));
  const details=detailsPanel(el("deep"),r,([id,row],trigger)=>openRecord(r.files[id].path,trigger,row),
    path=>{
      const index=r.social.conversations.findIndex(c=>c.path===path);
      if (index>=0) social.openRoom(index);
    });
  if (mediaTopic && playables.length) {
    const messages=app.querySelectorAll<HTMLElement>("[data-av]");
    const progress=(done:number)=>{
      for (const el of messages) {
        el.hidden=false;
        el.textContent="영상 화면과 소리 분석 중 · "+done+" / "+playables.length+"개";
      }
    };
    progress(0);
    void sampleMedia(playables,viewer.read,sampling.signal,progress).then(items=>{
      if (sampling.signal.aborted) return;
      mediaTopic.notes=mediaTopic.notes.filter(n=>n!==pending);
      addSamples(mediaTopic,items);
      details.refreshMedia();
      updateSampleSummary(el("brief-body"),r);
      const missed=items.filter(e=>(e.file.type==="영상" && !e.picture)||(e.soundExpected && !e.sound)).length;
      for (const el of messages) {
        el.dataset.finished="true";
        el.textContent="영상·음성 "+items.length+"개 중 "+(items.length-missed)+"개 측정 완료"+(missed?" · 일부 측정 불가 "+missed+"개":"");
      }
    }).catch(()=>{
      if (sampling.signal.aborted) return;
      mediaTopic.notes=mediaTopic.notes.filter(n=>n!==pending);
      mediaTopic.notes.push("브라우저에서 화면이나 소리 측정을 완료하지 못했습니다.");
      for (const el of messages) el.textContent="영상·음성 추가 측정을 완료하지 못했습니다.";
      details.refreshMedia();
      updateSampleSummary(el("brief-body"),r);
    });
  }
  function showDeep(page:string,file?:number) {
    switchView("deep",false);
    details.show(page,file);
  }
  let briefTrigger:HTMLButtonElement|undefined;
  el("brief-body").onclick=event=>{
    const target=(event.target as HTMLElement).closest("button");
    if (!target) return;
    if (target.dataset.scroll) jump(el(target.dataset.scroll));
    if (target.hasAttribute("data-compare")) {
      selectAnalysis("changes");
      jump(el("brief-days"));
    }
    if (target.dataset.insight) {
      briefTrigger=target;
      switchView("deep",false);
      el("back-brief").hidden=false;
      if (target.dataset.insight==="audit") details.show("audit");
      else details.topic(target.dataset.insight);
      el("back-brief").focus({preventScroll:true});
    }
  };
  el("back-brief").onclick=()=>{
    switchView("analysis");
    selectAnalysis("brief");
    if (briefTrigger?.isConnected) jump(briefTrigger);
  };
  el("changes").onclick=event=>{
    const button=(event.target as HTMLElement).closest<HTMLButtonElement>("[data-change-room]");
    if (button) social.openRoom(Number(button.dataset.changeRoom));
  };
  el("show-topics").onclick=el("more-topics").onclick=()=>showDeep("topic");
  el("check-scope").onclick=()=>showDeep("audit");
  mountTrend(ranked);
  const menus = app.querySelectorAll<HTMLButtonElement>("[data-view]");
  const recent = el("recent");
  r.social.conversations.slice(0,5).forEach((room,index)=>{
    const button = document.createElement("button");
    const title = room.title || room.members.join(", ") || "이름 없는 대화";
    button.innerHTML = `<span aria-hidden="true">${esc(Array.from(title)[0])}</span><strong>${esc(title)}</strong><small>${num(room.messages.length)}건</small>${glyph("chevron-right")}`;
    button.onclick = () => social.openRoom(index);
    recent.append(button);
  });
  if (!recent.children.length) recent.textContent = "대화 기록이 없습니다.";
  const back = document.createElement("button");
  back.className = "back-link";
  back.hidden = true;
  el("records").prepend(back);
  let active = "overview";
  function switchView(view:string, activate=true) {
    active = view;
    if (view!=="deep" && view!=="records") el("back-brief").hidden=true;
    for (const item of menus) {
      item.setAttribute("aria-pressed", String(item.dataset.view === view));
    }
    for (const key of ["overview","analysis","deep","social","records","files"]) {
      el(key).hidden = key !== (view==="dm"?"social":view);
    }
    const title = sections.find(s=>s[0]===view)![1];
    const heading = el("page-name");
    if (heading.textContent !== title) {
      const name = document.createElement("span");
      name.textContent = title;
      heading.replaceChildren(name);
    }
    if (activate && (view==="dm"||view==="social")) social.show(view==="dm"?"dm":"account");
    if (view==="deep" && activate) details.start();
    if (view === "records") { if (activate) viewer.start(); }
    else {
      for (const media of app.querySelectorAll<HTMLMediaElement>("#records video, #records audio")) media.pause();
      back.hidden = true;
      back.onclick = null;
    }
    app.scrollTop = 0;
    window.scrollTo(0,0);
    heading.focus({preventScroll:true});
  }
  for (const menu of menus) menu.onclick = () => {
    const view=menu.dataset.view!;
    switchView(view,active!==view);
  };
  for (const link of app.querySelectorAll<HTMLButtonElement>("[data-route]")) {
    link.onclick=()=>{
      const route=link.dataset.route!;
      const target=route==="rooms"?"dm-rank":route;
      switchView(route==="rooms" || route==="dm" ? "dm":"analysis");
      if (target==="dm-rank") jump(el(target));
      else if (target!=="dm") selectAnalysis(target==="analysis"?"ranking":target);
    };
  }
  function openRecord(path: string, trigger: HTMLElement, record?:number) {
    const origin = active;
    const position = app.scrollTop || window.scrollY;
    switchView("records",false);
    back.textContent = origin === "files" ? "← 파일 목록으로" : origin==="deep" ? "← 심층 분석으로" : "← 대화로 돌아가기";
    back.hidden = false;
    back.onclick = () => {
      switchView(origin,false);
      app.scrollTop = position;
      window.scrollTo(0, position);
      trigger.focus({preventScroll:true});
    };
    jump(back);
    viewer.open(path,record);
  }
  app.addEventListener("open-attachment", attachment);
  const stopTracking = trackSelection(app);
  function attachment(event: Event) {
    openRecord((event as CustomEvent<string>).detail, event.target as HTMLElement);
  }
  dispose = () => {
    stopTracking();
    barCharts.close();
    sampling.abort();
    app.removeEventListener("open-attachment", attachment);
    social.close();
    viewer.close();
  };
  el("again").onclick = openImporter;
  el("leave").onclick = () => {
    dispose?.();
    dispose = undefined;
    openImporter();
    el("choose").focus();
  };
  function charts() {
    const b = r.groups[el<HTMLSelectElement>("group").value] || all;
    el("period").textContent =
      "한국 시간 · " +
      stamp(b.first) +
      " ~ " +
      stamp(b.last) +
      " · 총 " +
      num(b.count) +
      "건 · 날짜 없음 " +
      num(b.missing) +
      "건";
    const c = concentration(b);
    el("pattern").innerHTML = c ? `<h3>활동일 기준 분포</h3><p>기록이 있는 ${num(c.days)}일의 하루 중앙값은 ${num(c.median)}건입니다. 가장 많았던 ${num(c.topDays)}일(기록일의 상위 10%, 올림)에 ${num(c.topCount)}건이 몰렸습니다. 날짜를 확인한 ${num(c.dated)}건의 ${(100 * c.topCount / c.dated).toFixed(1)}%입니다.</p>` : "<p>날짜 정보가 없어 기록일별 집중도를 계산할 수 없습니다.</p>";
    if (!Number.isFinite(b.first)) {
      el("period").textContent = `한국 시간 · 총 ${num(b.count)}건 · 날짜 확인 불가`;
      el("charts").replaceChildren();
      barCharts.refresh();
      return;
    }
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
    for (const button of app.querySelectorAll<HTMLButtonElement>("[data-status]")) {
      button.setAttribute("aria-pressed", String(button.dataset.status === val("state")));
    }
    const pages = Math.ceil(filtered.length / 40);
    el("rows").innerHTML = filtered
      .slice(page * 40, page * 40 + 40)
      .map(
        (f) =>
          `<tr><td><button data-open-path="${esc(f.path)}">${esc(f.path)}</button></td><td>${esc(f.type)}</td><td>${size(f.size)}</td><td>${esc(f.status)}${f.detail?" · "+esc(f.detail.format):""}</td><td>${fieldFiles.has(f.path)?`<button data-field-file="${fieldFiles.get(f.path)}">${num(f.count)}건 · 필드</button>`:f.type==="기록"?num(f.count)+"건":"—"}</td></tr>`,
      )
      .join("");
    if (!filtered.length) el("rows").innerHTML = '<tr><td colspan="5">조건에 맞는 파일이 없습니다.</td></tr>';
    el("page").textContent =
      num(filtered.length) + "개" + (pages ? ` · ${page+1} / ${pages}` : "");
    el<HTMLButtonElement>("prev").disabled = page === 0;
    el<HTMLButtonElement>("next").disabled = page + 1 >= pages;
  }
  for (const id of ["search", "type", "state"])
    el(id).oninput = () => {
      page = 0;
      table();
    };
  for (const button of app.querySelectorAll<HTMLButtonElement>("[data-status]")) {
    button.onclick = () => { el<HTMLSelectElement>("state").value = button.dataset.status || ""; page = 0; table(); el("search").focus(); };
  }
  el("reset-files").onclick = () => {
    for (const id of ["search","type","state"]) el<HTMLInputElement>(id).value = "";
    page = 0;
    table();
    el("search").focus();
  };
  el("rows").onclick = event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-open-path]");
    if (button) openRecord(button.dataset.openPath!, button);
    const field=(event.target as HTMLElement).closest<HTMLButtonElement>("[data-field-file]");
    if (field) showDeep("field",Number(field.dataset.fieldFile));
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
  switchView(destination==="account"?"social":destination);
}
openImporter();
