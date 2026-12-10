import "./style.css";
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
const size = (n: number) =>
  n < 1024
    ? n + " B"
    : n < 1048576
      ? (n / 1024).toFixed(1) + " KiB"
      : (n / 1048576).toFixed(1) + " MiB";
const opts = (keys: string[], names: (k: string) => string = label) =>
  keys
    .map((k) => '<option value="' + esc(k) + '">' + esc(names(k)) + "</option>")
    .join("");
const stamp = (n: number) =>
  Number.isFinite(n)
    ? new Date(n + 32400000).toISOString().slice(0, 10).replaceAll("-", ". ")
    : "—";
let prediction = "",
  worker: Worker | undefined,
  epoch = 0;
function home() {
  epoch++;
  worker?.terminate();
  worker = undefined;
  prediction = "";
  app.innerHTML = `<section class="intro"><div><div class="eyebrow"><span class="dot"></span> 데이터 분석 실습</div><h1>내가 가장 많이<br>한 활동은<span class="accent">?</span></h1><p>내 인스타그램 기록으로 예상과 실제를 비교해 보세요.</p></div><div class="art" aria-hidden="true"><div class="artgrid"></div><div class="artbars">${[31, 52, 40, 74, 60, 91, 70].map((h, i) => '<i style="height:' + h + "%;--bar:" + ["#b9ca95", "#cfdfad", "#d4eb8b", "#b8cb99", "#d6ed90", "#ff926f", "#d4e7aa"][i] + '"></i>').join("")}</div></div></section>
 <section class="setup"><div class="step"><small>가설 세우기</small><h2><label for="guess">어떤 활동이 1위일까요?</label></h2><select id="guess"><option value="">내 예상 선택</option>${opts(Object.keys(activities))}</select></div><div class="step"><small>데이터 분석</small><h2>기록을 열어 확인하세요</h2><div class="buttons"><button class="primary" id="choose" disabled>내 ZIP 선택 <b>↑</b></button><button id="demo" disabled>예시 데이터로 체험</button></div><input id="file" type="file" accept=".zip,application/zip" hidden></div></section><p class="privacy"><span>◉</span> 파일 분석은 이 브라우저에서 진행되며 개인 기록은 서버로 전송되지 않습니다.</p><p role="alert" id="error"></p>`;
  const choose = el<HTMLButtonElement>("choose"),
    demo = el<HTMLButtonElement>("demo"),
    file = el<HTMLInputElement>("file");
  el<HTMLSelectElement>("guess").onchange = (e) => {
    prediction = (e.target as HTMLSelectElement).value;
    choose.disabled = demo.disabled = !prediction;
  };
  choose.onclick = () => file.click();
  file.onchange = () => {
    if (file.files?.[0]) void run(file.files[0], false);
  };
  demo.onclick = () => void run(null, true);
}
async function run(file: File | null, demo: boolean) {
  const id = ++epoch;
  app.innerHTML =
    '<section class="loading"><small>데이터 분석</small><h1>기록을 읽는 중…</h1><progress id="progress"></progress><p role="status" id="status">파일 목록을 확인하고 있습니다.</p><button id="cancel">취소</button></section>';
  el("cancel").onclick = home;
  function fail(message: string) {
    if (id !== epoch) return;
    home();
    el("error").textContent = message;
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
        result(data.report, demo);
        return;
      }
      const p = el<HTMLProgressElement>("progress");
      p.max = data.total || 1;
      p.value = data.done;
      el("status").textContent =
        num(data.total) + "개 중 " + num(data.done) + "개 처리";
    };
    worker.postMessage(source);
  } catch {
    fail("데이터를 열 수 없습니다. 파일을 다시 선택해 주세요.");
  }
}
function graph(title: string, points: [string, number][]) {
  const max = Math.max(1, ...points.map((p) => p[1]));
  return `<div class="chart"><h3>${title}</h3><div class="bars" tabindex="0">${points.map(([k, v]) => `<div class="bar" title="${esc(k)} · ${num(v)}건"><strong>${num(v)}</strong><i style="height:${(80 * v) / max}px"></i><small>${esc(k)}</small></div>`).join("") || "<p>날짜가 있는 기록이 없습니다.</p>"}</div></div>`;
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
function result(r: Report, demo: boolean) {
  const order = ranking(r.groups),
    keys = Object.keys(r.groups).sort((a, b) =>
      label(a).localeCompare(label(b), "ko"),
    ),
    all = bin();
  Object.values(r.groups).forEach((b) => merge(all, b));
  const peak = r.groups[order[0]]?.count || 0,
    winners = order.filter((k) => r.groups[k].count === peak);
  const guess = r.groups[prediction]?.count || 0,
    rank = order.filter((k) => r.groups[k].count > guess).length + 1;
  const types = new Map<string, { count: number; bytes: number }>();
  for (const f of r.files) {
    const v = types.get(f.type) || { count: 0, bytes: 0 };
    v.count++;
    v.bytes += f.size;
    types.set(f.type, v);
  }
  app.innerHTML = `<div class="resulthead"><div><small>${demo ? "예시 데이터" : "내 ZIP"} · 분석 결과</small><h1>나의 활동 리포트</h1></div><button id="again">처음으로</button></div>
 <section class="verdict"><small>실제 ${winners.length > 1 ? "공동 " : ""}1위</small><h2>${winners.length ? winners.map((k) => esc(label(k))).join(" · ") : "순위를 낼 활동이 없습니다"}</h2><b>${num(peak)}건</b><p>내 예상 · ${esc(label(prediction))} &nbsp; ${guess ? rank + "위 · " + num(guess) + "건" : "0건"}</p></section>
 <section class="panel"><h2>활동 순위</h2><ol class="ranks">${order.map((k) => `<li><span>${order.findIndex((v) => r.groups[v].count === r.groups[k].count) + 1}위</span> ${esc(label(k))}<b>${num(r.groups[k].count)}건</b></li>`).join("") || "<li>순위에 포함할 활동이 없습니다.</li>"}</ol><p>내보내기에 포함된 기록 기준입니다. 받은 DM, 광고 노출, 로그인, 팔로워 목록 등은 아래 기록별 통계에서 확인하세요.</p></section>
 <section class="panel"><div class="row"><h2>활동 시간 분석</h2><label>기록 선택 <select id="group"><option value="">전체 기록</option>${opts(keys)}</select></label></div><p id="period"></p><div id="charts"></div></section>
 <details class="panel"><summary>기록별 통계 · ${num(keys.length)}종</summary><div class="stats">${keys.map((k) => `<div>${esc(label(k))}<b>${num(r.groups[k].count)}건</b></div>`).join("")}</div><p>계정 정보와 설정은 내보내기의 기록 항목 단위로 집계합니다. DM 방향은 프로필 이름 또는 여러 대화에 유일하게 공통된 참여자로 추정합니다.</p></details>
 <section class="panel"><h2>파일 유형과 용량</h2><p>압축 해제 기준 · 총 ${num(r.files.length)}개 · ${size(r.files.reduce((s, f) => s + f.size, 0))}</p><div class="stats">${[...types].map(([k, v]) => `<div>${esc(k)}<b>${num(v.count)}개</b><small>${size(v.bytes)}</small></div>`).join("")}</div></section>
 <section class="panel"><h2>파일 처리 결과</h2><div class="filters"><input type="search" id="search" placeholder="경로 검색" aria-label="파일 경로 검색"><select aria-label="파일 유형" id="type"><option value="">모든 유형</option>${opts([...types.keys()], (k) => k)}</select><select id="state" aria-label="처리 상태"><option value="">모든 처리 상태</option>${opts([...new Set(r.files.map((f) => f.status))], (k) => k)}</select></div><div class="tablewrap"><table><thead><tr><th>경로</th><th>유형</th><th>용량</th><th>처리 결과</th><th>기록</th></tr></thead><tbody id="rows"></tbody></table></div><div class="pager"><button id="prev">이전</button><span id="page"></span><button id="next">다음</button></div></section>`;
  el("again").onclick = home;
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
    const filtered = r.files.filter(
      (f) =>
        f.path.toLowerCase().includes(val("search").toLowerCase()) &&
        (!val("type") || f.type === val("type")) &&
        (!val("state") || f.status === val("state")),
    );
    const pages = Math.ceil(filtered.length / 40);
    el("rows").innerHTML = filtered
      .slice(page * 40, page * 40 + 40)
      .map(
        (f) =>
          `<tr><td>${esc(f.path)}</td><td>${f.type}</td><td>${size(f.size)}</td><td>${f.status}</td><td>${num(f.count)}</td></tr>`,
      )
      .join("");
    el("page").textContent =
      num(filtered.length) + "개 · " + (pages ? page + 1 : 0) + " / " + pages;
    el<HTMLButtonElement>("prev").disabled = page === 0;
    el<HTMLButtonElement>("next").disabled = page + 1 >= pages;
  }
  for (const id of ["search", "type", "state"])
    el(id).oninput = () => {
      page = 0;
      table();
    };
  el("prev").onclick = () => {
    page--;
    table();
  };
  el("next").onclick = () => {
    page++;
    table();
  };
  table();
  window.scrollTo(0, 0);
}
home();
