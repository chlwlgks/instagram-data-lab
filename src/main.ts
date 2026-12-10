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
let worker: Worker | undefined,
  epoch = 0;
function home() {
  epoch++;
  worker?.terminate();
  worker = undefined;
  app.innerHTML = `<section class="intro"><div><div class="eyebrow">데이터 분석 실습</div><h1>내 인스타그램<br>활동 살펴보기</h1><p>내보내기 ZIP이나 예시 데이터로 활동 패턴을 살펴보세요.</p></div><div class="art" aria-hidden="true">${[3, 5, 4, 7, 6, 9, 7].map(height => `<div class="column${height === 9 ? " peak" : ""}">${Array.from({ length: 9 }, (_, row) => `<i class="${9 - row <= height ? "filled" : ""}"></i>`).join("")}</div>`).join("")}</div></section>
 <section class="setup"><div class="step"><h2>어떤 활동을 분석할 수 있나요?</h2>
 <ul class="analysis-list"><li><strong>활동 빈도와 시간대</strong>게시물 작성, 좋아요, 검색 등 자주 한 활동과 월별·요일별·시간대별 분포</li><li><strong>계정별 교류</strong>팔로워·팔로잉 관계와 계정별 좋아요·댓글</li><li><strong>DM 대화</strong>대화방별 메시지 수와 주고받은 대화 기록</li></ul>
 <details><summary>순위로 비교할 수 있는 활동 ${Object.keys(activities).length}종</summary><p>${Object.values(activities).map(esc).join(" · ")}</p></details></div><div class="step"><h2>분석 시작</h2><div class="buttons"><button class="primary" id="choose">내 ZIP 선택 <b aria-hidden="true">↑</b></button><button id="demo">예시 데이터로 체험</button></div><input id="file" type="file" accept=".zip,application/zip" hidden></div></section><p class="privacy">파일 분석은 이 브라우저에서 진행되며 개인 기록은 서버로 전송되지 않습니다.</p><p role="alert" id="error"></p>`;
  const choose = el<HTMLButtonElement>("choose"),
    demo = el<HTMLButtonElement>("demo"),
    file = el<HTMLInputElement>("file");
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
function periodPanel(r: Report) {
  const comparison = comparePeriods(r.groups);
  if (!comparison) return '<section class="panel"><h2>최근 활동은 어떻게 달라졌을까?</h2><p>날짜가 있는 순위 대상 활동의 첫날부터 마지막 날까지 이틀 이상이어야 두 기간을 비교할 수 있습니다.</p></section>';
  const { length, start, priorEnd, middle, end, rows } = comparison;
  const prior = rows.reduce((sum, v) => sum + v.prior, 0);
  const recent = rows.reduce((sum, v) => sum + v.recent, 0);
  const signed = (v: number) => (v > 0 ? "+" : "") + num(v);
  const leading = rows.filter(v => v.change !== 0 && Math.sign(v.change) === Math.sign(recent - prior));
  const leaders = leading.filter(v => v.change === leading[0]?.change);
  return `<section class="panel"><h2>최근 활동은 어떻게 달라졌을까?</h2><p>직전 ${length}일(${start} ~ ${priorEnd}) ${num(prior)}건 → 최근 ${length}일(${middle} ~ ${end}) ${num(recent)}건</p><h3>전체 ${signed(recent - prior)}건${leaders.length ? " · " + (recent > prior ? "증가" : "감소") + " 폭이 가장 큰 활동은 " + leaders.map(v => esc(label(v.key))).join(", ") : ""}</h3><div class="tablewrap"><table><thead><tr><th>활동</th><th>ZIP의 첫 기록일</th><th>직전 ${length}일</th><th>최근 ${length}일</th><th>증감(건)</th></tr></thead><tbody>${rows.map(v => `<tr><td>${esc(label(v.key))}</td><td>${v.first}</td><td>${num(v.prior)}</td><td>${num(v.recent)}</td><td>${signed(v.change)}</td></tr>`).join("")}</tbody></table></div><p>순위 대상 활동의 마지막 기록일을 기준으로 계산합니다. 0건은 ZIP에서 발견된 기록이 없다는 뜻입니다. 활동마다 내보내기에 포함된 기간이 다를 수 있습니다.</p></section>`;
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
  const types = new Map<string, { count: number; bytes: number }>();
  for (const f of r.files) {
    const v = types.get(f.type) || { count: 0, bytes: 0 };
    v.count++;
    v.bytes += f.size;
    types.set(f.type, v);
  }
  app.innerHTML = `<div class="resulthead"><div><small>${demo ? "예시 데이터" : "내 ZIP"} · 분석 결과</small><h1>나의 활동 리포트</h1></div><button id="again">처음으로</button></div>
 <section class="verdict"><small>활동 순위 · ${winners.length > 1 ? "공동 " : ""}1위</small><h2>${winners.length ? winners.map((k) => esc(label(k))).join(" · ") : "순위를 낼 활동이 없습니다"}</h2><b>${num(peak)}건</b></section>
 <section class="panel"><h2>활동 순위</h2><ol class="ranks">${order.map((k) => `<li><span>${order.findIndex((v) => r.groups[v].count === r.groups[k].count) + 1}위</span> ${esc(label(k))}<b>${num(r.groups[k].count)}건</b></li>`).join("") || "<li>순위에 포함할 활동이 없습니다.</li>"}</ol><p>내보내기에 포함된 기록 기준입니다. 받은 DM, 광고 노출, 로그인, 팔로워 목록 등은 아래 기록별 통계에서 확인하세요.</p></section>
 <div id="social"></div>
 ${periodPanel(r)}
 <section class="panel"><div class="row"><h2>활동 시간 분석</h2><label>기록 선택 <select id="group"><option value="">전체 기록(계정 정보 포함)</option>${opts(keys)}</select></label></div><p id="period"></p><div id="pattern"></div><div id="charts"></div></section>
 <details class="panel"><summary>기록별 통계 · ${num(keys.length)}종</summary><div class="stats">${keys.map((k) => `<div>${esc(label(k))}<b>${num(r.groups[k].count)}건</b></div>`).join("")}</div><p>계정 정보와 설정은 내보내기의 기록 항목 단위로 집계합니다. DM 방향은 프로필 이름 또는 여러 대화에 유일하게 공통된 참여자로 추정합니다.</p></details>
 <section class="panel"><h2>파일 유형과 용량</h2><p>압축 해제 기준 · 총 ${num(r.files.length)}개 · ${size(r.files.reduce((s, f) => s + f.size, 0))}</p><div class="stats">${[...types].map(([k, v]) => `<div>${esc(k)}<b>${num(v.count)}개</b><small>${size(v.bytes)}</small></div>`).join("")}</div></section>
 <section class="panel"><h2>파일 처리 결과</h2><div class="filters"><input type="search" id="search" placeholder="경로 검색" aria-label="파일 경로 검색"><select aria-label="파일 유형" id="type"><option value="">모든 유형</option>${opts([...types.keys()], (k) => k)}</select><select id="state" aria-label="처리 상태"><option value="">모든 처리 상태</option>${opts([...new Set(r.files.map((f) => f.status))], (k) => k)}</select></div><div class="tablewrap"><table><thead><tr><th>경로</th><th>유형</th><th>용량</th><th>처리 결과</th><th>기록</th></tr></thead><tbody id="rows"></tbody></table></div><div class="pager"><button id="prev">이전</button><span id="page"></span><button id="next">다음</button></div></section>`;
  socialPanel(r.social);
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
    const c = concentration(b);
    el("pattern").innerHTML = c ? `<h3>기록이 얼마나 자주, 얼마나 몰렸을까?</h3><p>기록이 있는 ${num(c.days)}일의 하루 중앙값은 ${num(c.median)}건입니다. 가장 많았던 ${num(c.topDays)}일(기록일의 상위 10%, 올림)에 ${num(c.topCount)}건이 몰렸습니다. 날짜를 확인한 ${num(c.dated)}건의 ${(100 * c.topCount / c.dated).toFixed(1)}%입니다.</p>` : "<p>날짜 정보가 없어 기록일별 집중도를 계산할 수 없습니다.</p>";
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
