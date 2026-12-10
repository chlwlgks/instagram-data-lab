import type { Social } from "./model";
import { dmStats, dayLabel } from "./dmStats";
type Metric = "total" | "active" | "mutual" | "longest";
const metrics: Record<Metric,string> = {total:"메시지 수", active:"대화한 날", mutual:"서로 보낸 날", longest:"최장 연속 기록일"};
const n = (v: number) => v.toLocaleString("ko-KR");

export function dmPanel(root: HTMLElement, social: Social, open: (index:number)=>void) {
  root.innerHTML = `<h2>누구와 DM을 가장 많이 했을까?</h2>
    <div class="filters"><label>대화 유형 <select data-kind><option value="direct">1:1 대화</option><option value="group">단체 대화</option><option value="unknown">구분 미확인</option></select></label>
    <label>기간 <select data-period><option value="0">전체 기간</option><option value="30">최근 30일</option><option value="90">최근 90일</option></select></label>
    <label>순위 기준 <select data-sort></select></label></div>
    <p data-scope></p><div class="dm-leader" data-leader aria-live="polite"></div>
    <div class="tablewrap"><table><thead><tr><th>대화 상대·방</th><th>순위</th><th>전체 메시지</th><th>내가 보냄</th><th>상대가 보냄</th><th>방향 미확인</th><th>대화한 날</th><th>서로 보낸 날</th><th>최장 연속</th><th>마지막 기록일</th></tr></thead><tbody></tbody></table></div>
    <div class="pager"><button data-prev>이전</button><span data-page></span><button data-next>다음</button></div>
    <p>메시지는 첨부·공유·통화 기록도 한 건으로 셉니다. 서로 보낸 날은 한국 시간으로 나와 상대가 각각 한 건 이상 보낸 날입니다. 순위는 대화방 단위이며 같은 표시 이름의 방도 따로 계산합니다.</p>`;
  const get = <T extends HTMLElement>(q:string) => root.querySelector<T>(q)!;
  const kind = get<HTMLSelectElement>("[data-kind]"), period = get<HTMLSelectElement>("[data-period]"), sort = get<HTMLSelectElement>("[data-sort]");
  for (const [key, title] of Object.entries(metrics)) sort.add(new Option(title,key));
  const prev = get<HTMLButtonElement>("[data-prev]"), next = get<HTMLButtonElement>("[data-next]");
  let stats = dmStats(social), page = 0;
  if (!stats.rows.some(r => r.kind === "direct") && stats.rows.length) kind.value = stats.rows[0].kind;
  function render() {
    const metric = sort.value as Metric;
    const rows = stats.rows.filter(r => r.kind === kind.value)
      .sort((a,b) => b[metric]-a[metric] || b.total-a.total || a.name.localeCompare(b.name,"ko"));
    const total = rows.reduce((v,r) => v+r.total,0);
    const span = period.value !== "0" && Number.isFinite(stats.end) ? dayLabel(stats.start) + " ~ " + dayLabel(stats.end) : "전체 기간";
    get("[data-scope]").textContent = `${span} · 대화방 ${n(rows.length)}개 · 메시지 ${n(total)}건`;
    const first = rows[0], ties = rows.filter(v => first && v[metric] === first[metric]).length;
    const lead = get("[data-leader]");
    if (first && first[metric] > 0) {
      const unit = metric === "total" ? "건" : "일";
      const title = document.createElement("strong");
      title.textContent = (ties > 1 ? "공동 " : "") + "1위 · " + first.name + (ties > 1 ? ` 외 ${ties-1}개 방` : "") + ` · ${n(first[metric])}${unit}`;
      const detail = document.createElement("p");
      detail.textContent = `${first.name} 대화방은 선택한 유형 메시지의 ${(100*first.total/total).toFixed(1)}%를 차지합니다. 기록이 있는 ${n(first.active)}일 중 서로 메시지를 보낸 날은 ${n(first.mutual)}일입니다.`;
      lead.replaceChildren(title, detail);
    } else lead.textContent = rows.length ? "선택한 기준에 해당하는 기록이 없습니다." : "이 기간과 유형에 해당하는 대화가 없습니다.";
    const tbody = get("tbody");
    tbody.replaceChildren();
    for (const r of rows.slice(page*10,page*10+10)) {
      const tr = document.createElement("tr");
      const button = document.createElement("button");
      button.textContent = r.name;
      button.title = "대화 기록 열기";
      button.onclick = () => open(r.index);
      tr.insertCell().append(button);
      const rank = rows.findIndex(v=>v[metric]===r[metric])+1;
      const values = [r[metric] ? rank+"위" : "—", n(r.total), n(r.sent), n(r.received), n(r.unknown),
        ...(["active","mutual","longest"] as const).map(k => n(r[k])+"일"), r.last === undefined ? "—" : dayLabel(r.last)];
      for (const value of values) tr.insertCell().textContent = value;
      tbody.append(tr);
    }
    prev.disabled = page === 0;
    next.disabled = (page+1)*10 >= rows.length;
    get("[data-page]").textContent = `${rows.length ? page+1 : 0} / ${Math.ceil(rows.length/10)}`;
  }
  period.onchange = () => { stats = dmStats(social,Number(period.value)); page=0; render(); };
  sort.onchange = kind.onchange = () => { page=0; render(); };
  prev.onclick = () => { page--; render(); };
  next.onclick = () => { page++; render(); };
  render();
}
