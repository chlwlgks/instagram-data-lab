import { accountStats, kinds, type Kind } from "./interactions";
import type { Social } from "./model";
export function accountPanel(root: HTMLElement, social: Social, selectPerson:(account:string)=>void) {
  root.innerHTML = `<h2>계정별 좋아요·댓글</h2>
  <p data-summary></p><p data-mutual></p><div class="filters">
  <label>활동 <select data-metric><option value="all">좋아요 + 댓글</option><option value="likes">모든 좋아요</option><option value="comments">내가 쓴 댓글</option></select></label>
  <label>팔로우 관계 <select data-rel><option value="">전체 계정</option><option>맞팔로우</option><option>나만 팔로우</option><option>상대만 팔로우</option><option>양쪽 목록에 없음</option></select></label>
  <label>계정 검색 <input data-search type="search"></label></div>
  <p data-lead aria-live="polite"></p><div class="tablewrap"><table><thead><tr><th>계정</th><th>팔로우 관계</th><th>선택 활동</th><th>스토리 좋아요</th><th>게시물 좋아요</th><th>댓글 좋아요</th><th>릴스 댓글</th><th>게시물 댓글</th></tr></thead><tbody></tbody></table></div>
  <div class="pager"><button data-prev>이전</button><span data-page role="status"></span><button data-next>다음</button></div>
  <p data-note></p>`;
  const find = <T extends HTMLElement>(selector:string) => root.querySelector<T>(selector)!;
  const metric = find<HTMLSelectElement>("[data-metric]"), rel = find<HTMLSelectElement>("[data-rel]"), search = find<HTMLInputElement>("[data-search]");
  const prev = find<HTMLButtonElement>("[data-prev]"), next = find<HTMLButtonElement>("[data-next]");
  for (const [k,v] of Object.entries(kinds)) metric.add(new Option(v,k));
  const {rows, missingLikes, missingComments} = accountStats(social);
  type Row = typeof rows[number];
  const complete = Boolean(social.followers && social.following);
  const relation = (r: Row) => r.follower && r.following ? "맞팔로우" : !complete ? "목록 일부 미확인" : r.following ? "나만 팔로우" : r.follower ? "상대만 팔로우" : "양쪽 목록에 없음";
  rel.disabled = !complete;
  const total = (r: Row) => r.likes+r.comments;
  const score = (r: Row) => metric.value === "all" ? total(r) : metric.value === "likes" ? r.likes : metric.value === "comments" ? r.comments : r.counts[metric.value as Kind];
  const likes = rows.reduce((n,r) => n+r.likes,0), comments = rows.reduce((n,r) => n+r.comments,0);
  find("[data-summary]").textContent = `상대가 확인된 좋아요 ${likes.toLocaleString()}건 · 작성 댓글 ${comments.toLocaleString()}건 · 활동 상대 ${rows.filter(r => total(r)).length}개 계정` + (complete ? ` · 맞팔 ${rows.filter(r=>r.following && r.follower).length}개 계정` : "");
  if (complete && likes + comments) {
    const mutual = rows.filter(r => r.following && r.follower);
    const interactions = mutual.reduce((n,r) => n + total(r), 0);
    find("[data-mutual]").textContent = `내보내기 당시 맞팔인 계정 중 ${mutual.filter(r => total(r)).length}개에 좋아요나 댓글을 남겼습니다. 이 계정들이 상대 확인 활동 ${likes + comments}건 중 ${interactions}건(${(100*interactions/(likes+comments)).toFixed(1)}%)을 차지합니다.`;
  }
  find("[data-note]").textContent = `JSON 내보내기에 담긴 내가 남긴 활동 기준입니다. 팔로우 관계는 내보내기 당시 목록을 사용합니다. 댓글은 댓글을 단 콘텐츠의 소유자 기준입니다. 상대 미확인 좋아요 ${missingLikes}건과 댓글 ${missingComments}건은 계정별 집계에서 제외했습니다.`;
  let page = 0;
  function render() {
    const q = search.value.trim().replace(/^@/,"").toLowerCase();
    const matches = rows.filter(r=>(!rel.value || relation(r)===rel.value) && r.account.includes(q)).sort((a,b)=>score(b)-score(a) || a.account.localeCompare(b.account));
    const sum = matches.reduce((n,r)=>n+score(r),0);
    const first = matches[0], ties = first ? matches.filter(r=>score(r)===score(first)).length : 0;
    find("[data-lead]").textContent = sum ? `${ties>1?"공동 ":""}1위 @${first.account}${ties>1?` 외 ${ties-1}개 계정`:""} · ${score(first)}건 (선택 범위 ${sum}건 중 ${(100*score(first)/sum).toFixed(1)}%)` : matches.length ? "선택한 계정에 해당 활동 기록이 없습니다." : "조건에 맞는 계정이 없습니다.";
    const body = find("tbody"); body.replaceChildren();
    for (const r of matches.slice(page*10,page*10+10)) {
      const tr = document.createElement("tr");
      const button=document.createElement("button");
      button.textContent="@"+r.account;
      button.onclick=()=>selectPerson(r.account);
      tr.insertCell().append(button);
      for (const v of [relation(r),score(r),...Object.values(r.counts)]) tr.insertCell().textContent=String(v);
      body.append(tr);
    }
    prev.disabled = page === 0; next.disabled = (page+1)*10 >= matches.length;
    find("[data-page]").textContent = matches.length ? `${matches.length}개 계정 · ${page+1} / ${Math.ceil(matches.length/10)}` : "일치하는 계정이 없습니다.";
  }
  metric.onchange = rel.onchange = search.oninput = () => { page=0; render(); };
  function move(step: number) {
    page += step;
    render();
    const table = root.querySelector<HTMLElement>(".tablewrap")!;
    table.focus({preventScroll:true});
    table.scrollIntoView();
  }
  prev.onclick = () => move(-1);
  next.onclick = () => move(1);
  render();
}
