import { icon } from "./icons";
import { recordViewer } from "./recordViewer";
import { socialPanel } from "./social";
import "./style.css";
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
function home() {
  epoch++;
  worker?.terminate();
  worker = undefined;
  app.innerHTML = `<div class="landing"><section class="intro">
    <h1>나의 인스타그램<br><em>활동 리포트</em></h1>
    <p>언제 가장 활발했는지, 누구와 자주 교류했는지<br class="wide"> 내 인스타그램 기록에서 살펴보세요.</p>
    <div class="actions"><button class="primary" id="choose">${icon("upload")}내 ZIP 열기</button><button id="demo">예시 리포트 보기 ${icon("arrow")}</button></div>
    <input id="file" type="file" accept=".zip,application/zip" hidden>
    <p class="privacy">${icon("lock")}파일은 이 브라우저에서만 처리됩니다.</p>
    <p role="alert" id="error"></p>
    <details class="guide"><summary>어떤 ZIP 파일을 열어야 하나요?</summary>
      <p>인스타그램 계정 센터에서 내 정보를 기기로 내보낼 때 JSON 형식을 선택하세요. HTML은 일부 기록만 분석할 수 있어요. 내려받은 ZIP 한 개를 압축 해제 없이 선택하세요.</p>
    </details>
  </section>
  <aside class="preview"><div class="preview-head"><strong>예시 리포트</strong><small>가상 데이터</small></div><div id="sample-bars" role="status">예시를 읽는 중…</div></aside></div>
  <section class="features"><h2>리포트에서 볼 수 있는 것</h2><dl>
    <div><dt>${icon("chart")}내 활동</dt><dd>가장 많이 한 활동과 월별·요일별·시간대별 패턴</dd></div>
    <div><dt>${icon("people")}계정별 교류</dt><dd>팔로우 관계와 상대에게 남긴 좋아요·댓글</dd></div>
    <div><dt>${icon("chat")}DM 대화</dt><dd>대화방별 메시지 수와 메시지·반응·첨부 내역</dd></div>
    <div><dt>${icon("list")}활동 내역</dt><dd>검색어·저장 게시물·방문 링크와 파일별 상세 기록</dd></div>
  </dl><details><summary>순위에 포함되는 활동 ${Object.keys(activities).length}종</summary><p>${Object.values(activities).map(esc).join(" · ")}</p></details></section>`;
  window.scrollTo(0,0);
  void previewExample(epoch);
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
function sampleChart(report: Report, order: string[]) {
  const top = order.slice(0,4);
  const colors = ["#ff88b8","#ffc79f","#baabff","#8bddcf"];
  const max = report.groups[top[0]]?.count || 1;
  const rings = top.map((key,i) => {
    const circle = `cx="100" cy="100" r="${89-i*18}" pathLength="100"`;
    return `<circle ${circle} stroke="#ffffff18"/><circle ${circle} stroke="${colors[i]}" stroke-dasharray="${92*report.groups[key].count/max} 100"/>`;
  });
  return `<h2>가장 많이 한 활동</h2><div class="sample-chart">
    <svg viewBox="0 0 200 200" aria-hidden="true" fill="none" stroke-width="13" stroke-linecap="round"><g transform="rotate(-90 100 100)">${rings.join("")}</g>
    <path fill="#fff" d="M100 81Q102 98 119 100Q102 102 100 119Q98 102 81 100Q98 98 100 81"/></svg>
    <ol>${top.map((key,i)=>`<li><i style="background:${colors[i]}"></i>${esc(label(key))}<b>${num(report.groups[key].count)}건</b></li>`).join("")}</ol></div>`;
}
let sampleMarkup = "";
function rankBars(r: Report, order: string[]) {
  const max = r.groups[order[0]]?.count || 1;
  return `<ol class="rank-bars">${order.map(k => {
    const count = r.groups[k].count;
    return `<li><span>${esc(label(k))}</span><b>${num(count)}건</b><i aria-hidden="true"><u style="width:${100 * count / max}%"></u></i></li>`;
  }).join("")}</ol>`;
}
async function previewExample(id: number) {
  const box = el("sample-bars");
  if (sampleMarkup) { box.innerHTML = sampleMarkup; return; }
  try {
    const res = await fetch(import.meta.env.BASE_URL + "example.zip");
    if (!res.ok) throw Error();
    const blob = await res.blob();
    if (id !== epoch) return;
    const reader = new Worker(new URL("./worker.ts", import.meta.url), {type:"module"});
    worker = reader;
    const fail = () => { reader.terminate(); if (id === epoch) box.textContent = "미리보기를 불러올 수 없습니다."; };
    reader.onerror = fail;
    reader.onmessage = ({data}) => {
      if (data.error) { fail(); return; }
      if (!data.report || id !== epoch) return;
      const report: Report = data.report, order = ranking(report.groups);
      sampleMarkup = sampleChart(report, order);
      box.innerHTML = sampleMarkup;
      reader.terminate();
      worker = undefined;
    };
    reader.postMessage(blob);
  } catch { if (id === epoch) box.textContent = "미리보기를 불러올 수 없습니다."; }
}
async function run(file: File | null, demo: boolean) {
  worker?.terminate();
  const id = ++epoch;
  app.innerHTML = `<div class="loading-screen"><section class="loading" aria-labelledby="loading-title">
    <svg class="loading-chart" viewBox="0 0 120 80" aria-hidden="true">
      <circle cx="60" cy="40" r="40" fill="#fff2f6"/>
      <g fill="currentColor">
        <rect x="37" y="40" width="12" height="20" rx="5" fill="#ee98b7"/>
        <rect x="54" y="19" width="12" height="41" rx="5"/>
        <rect x="71" y="30" width="12" height="30" rx="5" fill="#db578c"/>
        <path d="M99 5q1 9 9 10-8 1-9 10-1-9-9-10 8-1 9-10M16 47q1 6 7 7-6 1-7 7-1-6-7-7 6-1 7-7"/>
      </g>
    </svg>
    <h1 id="loading-title">활동 리포트를 만들고 있어요</h1>
    <p>${file ? "내 ZIP 파일 · " + size(file.size) : "예시 ZIP 파일"}</p>
    <div class="loading-info">
      <span role="status" id="status">파일 목록 확인 중…</span>
      <strong id="percent" aria-hidden="true"></strong>
    </div>
    <progress id="progress" aria-label="ZIP 파일 처리 진행률"></progress>
    <div class="loading-footer">
      <small><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>
      </svg>이 브라우저에서만 처리돼요.</small>
      <button id="cancel">취소</button>
    </div>
  </section></div>`;
  el("cancel").focus({preventScroll:true});
  window.scrollTo(0,0);
  el("cancel").onclick = () => { home(); el("choose").focus(); };
  function fail(message: string) {
    if (id !== epoch) return;
    home();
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
        result(data.report, demo, source);
        return;
      }
      const p = el<HTMLProgressElement>("progress");
      const { done, total } = data;
      if (!total) return;
      p.max = total;
      p.value = done;
      el("percent").textContent = Math.floor(100 * done / total) + "%";
      el("status").textContent = done === total
        ? "리포트 정리 중…"
        : `파일 ${num(done)} / ${num(total)}개 처리`;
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
function periodPanel(r: Report) {
  const comparison = comparePeriods(r.groups);
  if (!comparison) return '<section class="panel" id="changes"><h2>기간별 활동 변화</h2><p>날짜가 있는 순위 대상 활동의 첫날부터 마지막 날까지 이틀 이상이어야 두 기간을 비교할 수 있습니다.</p></section>';
  const { length, start, priorEnd, middle, end, rows } = comparison;
  const prior = rows.reduce((sum, v) => sum + v.prior, 0);
  const recent = rows.reduce((sum, v) => sum + v.recent, 0);
  const signed = (v: number) => (v > 0 ? "+" : "") + num(v);
  const leading = rows.filter(v => v.change !== 0 && Math.sign(v.change) === Math.sign(recent - prior));
  const leaders = leading.filter(v => v.change === leading[0]?.change);
  return `<section class="panel" id="changes"><h2>기간별 활동 변화</h2><p>직전 ${length}일(${start} ~ ${priorEnd}) ${num(prior)}건 → 최근 ${length}일(${middle} ~ ${end}) ${num(recent)}건</p><h3>전체 ${signed(recent - prior)}건${leaders.length ? " · " + (recent > prior ? "증가" : "감소") + " 폭이 가장 큰 활동은 " + leaders.map(v => esc(label(v.key))).join(", ") : ""}</h3><div class="tablewrap"><table><thead><tr><th>활동</th><th>ZIP의 첫 기록일</th><th>직전 ${length}일</th><th>최근 ${length}일</th><th>증감(건)</th></tr></thead><tbody>${rows.map(v => `<tr><td>${esc(label(v.key))}</td><td>${v.first}</td><td>${num(v.prior)}</td><td>${num(v.recent)}</td><td>${signed(v.change)}</td></tr>`).join("")}</tbody></table></div><p>순위 대상 활동의 마지막 기록일을 기준으로 계산합니다. 0건은 ZIP에서 발견된 기록이 없다는 뜻입니다. 활동마다 내보내기에 포함된 기간이 다를 수 있습니다.</p></section>`;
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
  app.innerHTML = `<div class="resulthead"><h1 tabindex="-1">활동 리포트</h1><small><b>${demo ? "예시 데이터" : "내 ZIP"}</b> ${Number.isFinite(all.first) ? stamp(all.first) + " – " + stamp(all.last) + " (한국 시간)" : "날짜 확인 불가"}</small><button id="again">처음으로</button></div>
 <nav class="views" aria-label="리포트 메뉴"><button type="button" data-view="overview" aria-pressed="true">${icon("chart")}내 활동</button><button type="button" data-view="social" aria-pressed="false">${icon("people")}계정 · DM</button><button type="button" data-view="records" aria-pressed="false">${icon("list")}활동 내역</button><button type="button" data-view="files" aria-pressed="false">${icon("folder")}파일 내역</button></nav>
 <div id="overview">
 <nav class="shortcuts" aria-label="내 활동 바로가기"><button data-to="ranking">전체 순위 ↓</button><button data-to="changes">기간 비교 ↓</button><button data-to="timing">시간 분석 ↓</button></nav>
 <section class="verdict"><small>${winners.length ? "활동 순위 · " + (winners.length > 1 ? "공동 " : "") + "1위" : "활동 순위"}</small><h2>${winners.length ? winners.map((k) => esc(label(k))).join(" · ") : "순위를 낼 활동이 없습니다"} ${peak ? `<em>${winners.length > 1 ? "각 " : ""}${num(peak)}건</em>` : ""}</h2></section>
 <div class="highlights"><section class="panel"><h2>상위 활동</h2>${order.length ? rankBars(r,order.slice(0,5)) : "<p>순위에 포함할 활동이 없습니다.</p>"}<p>순위 대상 활동 중 건수 기준</p></section>
 <section class="panel"><h2>활동 시간대</h2>${winners.length > 1 ? `<label>공동 1위 활동 <select id="winner">${opts(winners)}</select></label>` : ""}<div id="peak-hours"></div></section></div>
 <section class="panel" id="ranking"><h2>활동 순위</h2><ol class="ranks">${order.map((k) => `<li><span>${order.findIndex((v) => r.groups[v].count === r.groups[k].count) + 1}위</span> ${esc(label(k))}<b>${num(r.groups[k].count)}건</b></li>`).join("") || "<li>순위에 포함할 활동이 없습니다.</li>"}</ol><p>내보내기에 포함된 기록 기준입니다. 받은 DM, 광고 노출, 로그인, 팔로워 목록 등은 파일 내역의 기록별 통계에서 확인할 수 있습니다.</p></section>

 ${periodPanel(r)}
 <section class="panel" id="timing"><div class="row"><h2>활동 시간 분석</h2><label>기록 선택 <select id="group"><option value="">전체 기록(계정 정보 포함)</option>${opts(keys)}</select></label></div><p id="period"></p><div id="pattern"></div><div id="charts"></div></section>
 </div><div id="records" class="panel" hidden></div><div id="social" hidden></div><div id="files" hidden><section class="panel"><h2>처리한 파일 ${num(r.files.length)}개</h2><div class="actions status-list">${[["",r.files.length] as const,...statuses].map(([status,n]) => `<button data-status="${esc(status)}" aria-pressed="${!status}">${esc(status || "전체")} · ${num(n)}개</button>`).join("")}</div></section><details class="panel"><summary>기록별 통계 · ${num(keys.length)}종</summary><div class="stats">${keys.map((k) => `<div>${esc(label(k))}<b>${num(r.groups[k].count)}건</b></div>`).join("")}</div><p>계정 정보와 설정은 내보내기의 기록 항목 단위로 집계합니다. DM 방향은 프로필 이름 또는 여러 대화에 유일하게 공통된 참여자로 추정합니다.</p></details>
 <section class="panel"><h2>파일 유형과 용량</h2><p>압축 해제 기준 · 총 ${num(r.files.length)}개 · ${size(r.files.reduce((s, f) => s + f.size, 0))}</p><div class="stats">${[...types].map(([k, v]) => `<div>${esc(k)}<b>${num(v.count)}개</b><small>${size(v.bytes)}</small></div>`).join("")}</div></section>
 <section class="panel" id="file-results"><div class="row"><h2>파일 처리 결과</h2><button id="reset-files">필터 초기화</button></div><div class="filters"><label>파일 경로 검색 <input type="search" id="search" placeholder="경로 검색"></label><label>파일 유형 <select aria-label="파일 유형" id="type"><option value="">모든 유형</option>${opts([...types.keys()], (k) => k)}</select></label><label>처리 상태 <select id="state" aria-label="처리 상태"><option value="">모든 처리 상태</option>${opts([...new Set(r.files.map((f) => f.status))], (k) => k)}</select></label></div><div class="tablewrap"><table><thead><tr><th>경로</th><th>유형</th><th>용량</th><th>처리 결과</th><th>기록</th></tr></thead><tbody id="rows"></tbody></table></div><div class="pager"><button id="prev">이전</button><span id="page" role="status"></span><button id="next">다음</button></div></section></div>`;
  for (const button of app.querySelectorAll<HTMLButtonElement>("[data-to]")) {
    button.onclick = () => jump(el(button.dataset.to!));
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
  if (el("winner")) el("winner").onchange = peakHours;
  const viewer = recordViewer(el("records"), source, r.files, r.social.conversations);
  const closeSocial = socialPanel(r.social, viewer.photo);
  const menus = app.querySelectorAll<HTMLButtonElement>("[data-view]");
  const nav = app.querySelector<HTMLElement>(".views")!;
  const back = document.createElement("button");
  back.className = "back-link";
  back.hidden = true;
  el("records").prepend(back);
  function switchView(view: string) {
    for (const item of menus) {
      const selected = item.dataset.view === view;
      item.setAttribute("aria-pressed", String(selected));
      el(item.dataset.view!).hidden = !selected;
    }
    if (view !== "records") {
      for (const media of app.querySelectorAll<HTMLMediaElement>("#records video, #records audio")) media.pause();
      back.hidden = true;
      back.onclick = null;
    }
    const heading = nav.previousElementSibling!;
    if (heading.getBoundingClientRect().bottom < 0) window.scrollBy(0, heading.getBoundingClientRect().bottom);
  }
  for (const menu of menus) {
    menu.onclick = () => {
      switchView(menu.dataset.view!);
      if (menu.dataset.view === "records") viewer.start();
    };
  }
  function openRecord(path: string, trigger: HTMLElement) {
    const origin = el("files").hidden ? "social" : "files";
    const position = window.scrollY;
    switchView("records");
    back.textContent = origin === "files" ? "← 파일 목록으로" : "← 대화로 돌아가기";
    back.hidden = false;
    back.onclick = () => {
      switchView(origin);
      window.scrollTo(0, position);
      trigger.focus({preventScroll:true});
    };
    jump(back);
    viewer.open(path);
  }
  app.addEventListener("open-attachment", attachment);
  function attachment(event: Event) {
    openRecord((event as CustomEvent<string>).detail, event.target as HTMLElement);
  }
  el("again").onclick = () => {
    app.removeEventListener("open-attachment", attachment);
    closeSocial();
    viewer.close();
    home();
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
  }
  el("group").onchange = charts;
  charts();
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
          `<tr><td><button data-open-path="${esc(f.path)}">${esc(f.path)}</button></td><td>${esc(f.type)}</td><td>${size(f.size)}</td><td>${esc(f.status)}</td><td>${num(f.count)}건</td></tr>`,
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
  app.querySelector<HTMLElement>("h1")!.focus({preventScroll:true});
  window.scrollTo(0, 0);
}
home();
