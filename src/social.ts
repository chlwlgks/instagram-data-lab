import { personPanel } from "./personPanel";
import { accountPanel } from "./accountPanel";
import { dmPanel } from "./dmPanel";
import type { Social } from "./model";

const localTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const stamp = (t: number) => Number.isFinite(t) ? localTime.format(t) : "시각 미상";

export function socialPanel(s: Social) {
  const root = document.getElementById("social")!;
  root.innerHTML = `<section id="person-summary" class="panel"></section><section id="account-rank" class="panel"></section><section id="dm-rank" class="panel"></section><details class="panel"><summary>팔로워와 팔로잉</summary>
    <p>내보내기 당시 목록 · 시각은 한국 시간</p>
    <div class="filters"><label>관계 <select id="rel"><option value="followers">나를 팔로우한 계정</option><option value="following">내가 팔로우한 계정</option><option value="both">맞팔로우</option></select></label><label>계정 검색 <input type="search" id="handle"></label></div>
    <div id="accounts"></div></details>
    <details class="panel" id="dm-history"><summary>DM 대화 찾아보기</summary>
    <div class="filters"><label>대화방·참여자 검색 <input type="search" id="member"></label><label>대화방 <select id="thread"></select></label></div>
    <p id="members"></p><div class="filters"><label>메시지·발신자 검색 <input type="search" id="body"></label><label>날짜(한국 시간) <input type="date" id="dmday"></label></div><div id="messages"></div></details>`;
  const input = (id: string) => root.querySelector<HTMLInputElement>("#" + id)!;
  const select = (id: string) => root.querySelector<HTMLSelectElement>("#" + id)!;
  function listing<T>(id: string, rows: T[], empty: string, render: (row: T) => HTMLElement) {
    const box = root.querySelector<HTMLElement>("#" + id)!;
    let page = 0;
    function show() {
      const status = document.createElement("p");
      status.textContent = rows.length ? `총 ${rows.length.toLocaleString()}건 · ${page + 1} / ${Math.ceil(rows.length / 40)}쪽` : empty;
      box.replaceChildren(status, ...rows.slice(page * 40, page * 40 + 40).map(render));
      if (rows.length <= 40) return;
      for (const step of [-1, 1]) {
        const button = document.createElement("button");
        button.textContent = step < 0 ? "이전" : "다음";
        button.disabled = page + step < 0 || (page + step) * 40 >= rows.length;
        button.onclick = () => { page += step; show(); };
        box.append(button);
      }
    }
    show();
  }
  function row(heading: string, detail: string) {
    const item = document.createElement("article");
    const title = document.createElement("strong");
    const content = document.createElement("div");
    title.textContent = heading;
    content.textContent = detail;
    item.append(title, content);
    return item;
  }
  const followers = new Map(s.followers?.map(f => [f.name.toLowerCase(), f]));
  const following = new Map(s.following?.map(f => [f.name.toLowerCase(), f]));
  function accounts() {
    const kind = select("rel").value;
    const map = kind === "following" ? following : followers;
    const available = kind === "both" ? s.followers && s.following : kind === "following" ? s.following : s.followers;
    const q = input("handle").value.trim().replace(/^@/, "").toLowerCase();
    const matches = [...map].filter(([k]) => k.includes(q) && (kind !== "both" || following.has(k)))
      .sort((a,b) => (b[1].time || 0) - (a[1].time || 0));
    listing("accounts", matches, available ? "일치하는 계정이 없습니다." : "이 항목에 필요한 JSON 목록이 없습니다.", ([k,f]) => {
      const times = [];
      if (followers.has(k)) times.push("나를 팔로우 · " + stamp(followers.get(k)!.time));
      if (following.has(k)) times.push("내가 팔로우 · " + stamp(following.get(k)!.time));
      return row("@" + f.name, times.join("\n"));
    });
  }
  select("rel").onchange = input("handle").oninput = accounts;
  accounts();
  const chats = s.conversations;
  for (const c of chats) c.messages.sort((a,b) => (b.time || 0) - (a.time || 0));
  chats.sort((a,b) => (b.messages[0]?.time || 0) - (a.messages[0]?.time || 0));
  function messages() {
    const c = chats[select("thread").selectedIndex < 0 ? -1 : Number(select("thread").value)];
    root.querySelector("#members")!.textContent = c ? "참여자 · " + (c.members.join(", ") || "정보 없음") : "";
    const q = input("body").value.trim().toLowerCase(), day = input("dmday").value;
    const matches = c?.messages.filter(m => (!day || stamp(m.time).startsWith(day)) && (!q || m.body.toLowerCase().includes(q) || m.sender.toLowerCase().includes(q))) || [];
    listing("messages", matches, chats.length ? "조건에 맞는 메시지가 없습니다." : "읽을 수 있는 DM 대화 JSON이 없습니다.", m => row((m.sender || "발신자 미상") + " · " + stamp(m.time), m.body));
  }
  function threads() {
    const q = input("member").value.trim().toLowerCase();
    const dropdown = select("thread");
    dropdown.replaceChildren();
    chats.forEach((c,i) => {
      if ([c.title,...c.members].some(v => v.toLowerCase().includes(q)) || !q)
        dropdown.add(new Option((c.title || c.members.join(", ") || "대화방") + ` (${c.messages.length}건)`, String(i)));
    });
    messages();
  }
  input("member").oninput = threads;
  select("thread").onchange = input("body").oninput = input("dmday").oninput = messages;
  threads();
  function openRoom(index:number) {
    input("member").value = input("body").value = input("dmday").value = "";
    threads();
    select("thread").value = String(index);
    messages();
    const history = root.querySelector<HTMLDetailsElement>("#dm-history")!;
    history.open = true;
    history.scrollIntoView({ block: "start" });
    select("thread").focus({ preventScroll: true });
  }
  const selectPerson = personPanel(document.getElementById("person-summary")!, s, openRoom);
  accountPanel(document.getElementById("account-rank")!, s, selectPerson);
  dmPanel(document.getElementById("dm-rank")!, s, openRoom);
}
