import { personPanel } from "./personPanel";
import { accountPanel } from "./accountPanel";
import { showTranscript, type PhotoLookup } from "./transcript";
import { messageDirection } from "./dmStats";
import { dmPanel } from "./dmPanel";
import { glyph } from "./glyph";
import type { Social } from "./model";

const localTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const stamp = (t: number) => Number.isFinite(t) ? localTime.format(t) : "시각 미상";

export function socialPanel(s: Social, photo: PhotoLookup, onRoom:()=>void) {
  const root = document.getElementById("social")!;
  root.innerHTML = `<nav class="subnav" aria-label="계정 및 DM 탐색"><button data-section="person" aria-pressed="true">사람 찾기</button><button data-section="account" aria-pressed="false">계정별 교류</button></nav><section id="person-summary" class="panel"></section><section id="account-rank" class="panel"></section><details class="panel" id="follow-list"><summary>팔로워와 팔로잉</summary>
    <p>내보내기 당시 목록 · 시각은 한국 시간</p>
    <div class="filters"><label>관계 <select id="rel"><option value="followers">나를 팔로우한 계정</option><option value="following">내가 팔로우한 계정</option><option value="both">맞팔로우</option></select></label><label>계정 검색 <input type="search" id="handle"></label></div>
    <div id="accounts"></div></details>
    <section class="panel" id="dm-history" aria-label="DM 대화">
      <aside class="inbox">
        <div class="inbox-top"><h2>대화 <small id="room-count"></small></h2><button id="to-rank">DM 순위 ↓</button></div>
        <input type="search" id="member" placeholder="대화방 또는 참여자 검색" aria-label="대화방 또는 참여자 검색">
        <nav id="threads" aria-label="대화 목록"></nav>
      </aside>
      <div class="conversation">
        <div class="room-heading">
          <button id="back-to-list" aria-label="대화 목록으로 돌아가기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>
          <div><h3 id="room-name" tabindex="-1"></h3><p id="members"></p></div>
        </div>
        <div class="room-search">
          <input type="search" id="body" placeholder="메시지·발신자 검색" aria-label="메시지 또는 발신자 검색">
          <label class="room-date" title="날짜 선택 (한국 시간)">
            <span aria-hidden="true">${glyph("calendar-days")}<span id="day-label">날짜 선택</span></span>
            <input type="date" id="dmday" aria-label="날짜 (한국 시간)">
          </label>
        </div>
        <div class="chat-tools">
          ${glyph("search-x")}
          <span class="chat-status" role="status"></span>
          <button id="clear-chat" hidden>검색 초기화</button>
          <button id="oldest">처음 ${glyph("arrow-up")}</button>
          <button id="latest">최신 ${glyph("arrow-down")}</button>
        </div>
        <div id="messages"></div>
      </div>
    </section>
    <section id="dm-rank" class="panel"></section>`;
  const groups = { person: ["person-summary"], account: ["account-rank","follow-list"], dm: ["dm-rank","dm-history"] };
  let lastAccount: "person"|"account" = "account";
  function activate(section: keyof typeof groups) {
    if (section!=="dm") lastAccount=section;
    root.querySelector<HTMLElement>(".subnav")!.hidden = section === "dm";
    for (const [key, ids] of Object.entries(groups)) {
      for (const id of ids) document.getElementById(id)!.hidden = key !== section;
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-section]")) {
      button.setAttribute("aria-pressed", String(button.dataset.section === section));
    }
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-section]")) {
    button.onclick = () => {
      activate(button.dataset.section as keyof typeof groups);
      if (button.dataset.section === "dm" && current < 0 && chats.length && !mobile.matches) choose(0);
    };
  }
  activate("account");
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
        button.onclick = () => { page += step; show(); box.tabIndex = -1; box.focus({preventScroll:true}); box.scrollIntoView(); };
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
  const owners = new Set(s.ownerNames);
  const history = root.querySelector<HTMLElement>("#dm-history")!;
  const list = root.querySelector<HTMLElement>("#threads")!;
  const rank = root.querySelector<HTMLElement>("#dm-rank")!;
  const toRank = root.querySelector<HTMLButtonElement>("#to-rank")!;
  toRank.onclick = () => {
    rank.tabIndex = -1;
    rank.focus({preventScroll:true});
    rank.scrollIntoView();
  };
  const heading = root.querySelector<HTMLElement>("#room-name")!;
  const tools = history.querySelector<HTMLElement>(".chat-tools")!;
  const status = tools.querySelector<HTMLElement>(".chat-status")!;
  const dayLabel = history.querySelector<HTMLElement>("#day-label")!;
  const reset = tools.querySelector<HTMLButtonElement>("#clear-chat")!;
  const mobile = matchMedia("(max-width: 760px)");
  const title = (i: number) => chats[i].title || chats[i].members.join(", ") || "대화방";
  let current = -1;
  let release: (() => void) | undefined;
  function messages() {
    const c = chats[current];
    if (!c) return;
    const q = input("body").value.trim().toLowerCase(), day = input("dmday").value;
    const matches = c.messages.filter(m => (!day || stamp(m.time).startsWith(day)) && (!q || m.body.toLowerCase().includes(q) || m.sender.toLowerCase().includes(q)));
    dayLabel.textContent = day ? day.replaceAll("-", ".") : "날짜 선택";
    dayLabel.parentElement!.classList.toggle("selected", !!day);
    reset.hidden = !q && !day;
    tools.classList.toggle("empty", !matches.length);
    status.textContent = matches.length
      ? `${reset.hidden ? "메시지" : "검색 결과"} ${matches.length.toLocaleString("ko-KR")}건`
      : reset.hidden ? "메시지가 없습니다." : "조건에 맞는 메시지가 없습니다.";
    release?.();
    release = showTranscript(root.querySelector("#messages")!, matches, owners, photo);
  }
  function choose(index: number) {
    history.classList.add("room-open");
    if (current !== index) {
      buttons[current]?.removeAttribute("aria-current");
      current = index;
      buttons[index].setAttribute("aria-current", "true");
      heading.textContent = title(index);
      root.querySelector("#members")!.textContent = "참여자 · " + (chats[index].members.join(", ") || "정보 없음");
      input("body").value = input("dmday").value = "";
      messages();
      // Only room changes animate. Filtering a transcript keeps it stationary.
      history.querySelector(".chat-stream")?.classList.add("room-enter");
    }
    if (mobile.matches) {
      history.scrollIntoView({block:"nearest"});
      heading.focus({preventScroll:true});
    }
  }
  const buttons = chats.map((c, i) => {
    const button = document.createElement("button");
    button.className = "thread";
    button.innerHTML = '<span aria-hidden="true"></span><strong></strong><time></time><small></small><em></em>';
    const name = title(i);
    button.querySelector("span")!.textContent = Array.from(name.trim())[0] || "•";
    button.querySelector("strong")!.textContent = name;
    const last = c.messages[0];
    if (last && Number.isFinite(last.time)) {
      const date = stamp(last.time);
      button.querySelector("time")!.textContent = date.slice(2,10).replaceAll("-", ".");
      button.querySelector("time")!.title = date + " (한국 시간)";
    }
    const prefix = last && messageDirection(last.sender, owners) === "sent" ? "나: " : "";
    button.querySelector("small")!.textContent = last ? prefix + last.body.slice(0,120) : "메시지 없음";
    button.querySelector("em")!.textContent = c.messages.length.toLocaleString("ko-KR") + "건";
    button.onclick = () => choose(i);
    return button;
  });
  const empty = document.createElement("p");
  empty.textContent = chats.length ? "일치하는 대화방이 없습니다." : "읽을 수 있는 DM 대화 JSON이 없습니다.";
  list.append(...buttons, empty);
  function threads() {
    const q = input("member").value.trim().toLowerCase();
    let count = 0;
    chats.forEach((c,i) => {
      buttons[i].hidden = !!q && ![c.title,...c.members].some(v => v.toLowerCase().includes(q));
      if (!buttons[i].hidden) count++;
    });
    empty.hidden = count > 0;
    root.querySelector("#room-count")!.textContent = count.toLocaleString("ko-KR");
    list.scrollTop = 0;
  }
  reset.onclick = () => {
    input("body").value = input("dmday").value = "";
    messages();
    if (matchMedia("(pointer: fine)").matches) input("body").focus({preventScroll:true});
    else heading.focus({preventScroll:true});
  };
  for (const button of root.querySelectorAll<HTMLButtonElement>("#oldest,#latest")) {
    button.onclick = () => {
      const stream = root.querySelector<HTMLElement>(".chat-stream");
      if (stream) stream.scrollTop = button.id === "oldest" ? 0 : stream.scrollHeight;
    };
  }
  input("member").oninput = threads;
  const dayInput = input("dmday");
  // Keep the calendar label on pointer focus, but expose native date segments for typing.
  dayInput.onkeydown = event => {
    if (event.key !== "Escape") dayInput.classList.add("editing");
  };
  dayInput.onblur = () => dayInput.classList.remove("editing");
  input("body").oninput = dayInput.oninput = messages;
  threads();
  root.querySelector<HTMLButtonElement>("#back-to-list")!.onclick = () => {
    history.classList.remove("room-open");
    buttons[current].focus({preventScroll:true});
    buttons[current].scrollIntoView({block:"nearest"});
  };
  function wideLayout() {
    if (!mobile.matches && chats.length && (current >= 0 || !history.hidden)) choose(Math.max(0, current));
  }
  mobile.addEventListener("change", wideLayout);
  function openRoom(index:number) {
    onRoom();
    activate("dm");
    input("member").value = input("body").value = input("dmday").value = "";
    threads();
    if (index === current) messages();
    choose(index);
    buttons[index].scrollIntoView({block:"nearest"});
    history.scrollIntoView({block:"nearest"});
    heading.focus({preventScroll:true});
  }
  const selectPerson = personPanel(document.getElementById("person-summary")!, s, openRoom);
  accountPanel(document.getElementById("account-rank")!, s, handle => { activate("person"); selectPerson(handle); });
  dmPanel(document.getElementById("dm-rank")!, s, openRoom);
  return {
    openRoom,
    show(section:"dm"|"account") {
      activate(section==="account"?lastAccount:section);
      if(section==="dm" && current<0 && chats.length && !mobile.matches) choose(0);
    },
    close() { mobile.removeEventListener("change", wideLayout); release?.(); }
  };
}
